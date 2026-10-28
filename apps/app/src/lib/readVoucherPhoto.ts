/**
 * Reading a bon off its photo, entirely on the device: the barcode becomes the voucher's code and
 * the printed text gives the amount, the deadline and the shop. No model and no API token — the
 * barcode is decoded by the browser (or a WASM decoder) and the text by Tesseract, then parsed by
 * the deterministic rules in `@bottlemap/domain` (spec: vouchers, design V2).
 *
 * Everything here is lazily imported: a user who never photographs a bon downloads none of it.
 */
import {
  chainKey,
  deriveVoucher,
  normaliseVoucherCode,
  parseVoucherText,
  type Symbology,
} from "@bottlemap/domain";
import { CHAINS } from "./vouchers";

/** Stages the reading goes through, so the screen can name the wait. */
export type ReadingStage = "preparing" | "code" | "text" | "done";

export interface PhotoReading {
  /** The voucher's code: decoded from the barcode, or read from the number printed under it. */
  code: string | null;
  /** Where the code came from, so the screen can say how sure it is. */
  codeSource: "barcode" | "text" | null;
  symbology: Symbology;
  /** PLN, e.g. 12.5. */
  amount: number | null;
  /** `YYYY-MM-DD`, inclusive. */
  validUntil: string | null;
  /** Shop name as the library spells it ("Lidl"), when the receipt names one. */
  chain: string | null;
  containerCount: number | null;
  /** True when the text could not be read at all (OCR unavailable or too slow). */
  textUnavailable: boolean;
}

const EMPTY: PhotoReading = {
  code: null,
  codeSource: null,
  symbology: "UNKNOWN",
  amount: null,
  validUntil: null,
  chain: null,
  containerCount: null,
  textUnavailable: true,
};

/** `BarcodeDetector` format → the symbology the encoders understand. */
const NATIVE_SYMBOLOGY: Record<string, Symbology> = {
  code_128: "CODE128",
  itf: "ITF",
  ean_13: "EAN13",
  ean_8: "EAN8",
  upc_a: "UPCA",
  upc_e: "UPCA",
  code_39: "CODE39",
  codabar: "CODABAR",
  qr_code: "QR",
  data_matrix: "DATA_MATRIX",
  pdf417: "PDF417",
  aztec: "AZTEC",
};

/** zxing-wasm format name → symbology. */
const ZXING_SYMBOLOGY: Record<string, Symbology> = {
  Code128: "CODE128",
  ITFormat: "ITF",
  ITF: "ITF",
  EAN13: "EAN13",
  EAN8: "EAN8",
  UPCA: "UPCA",
  UPCE: "UPCA",
  Code39: "CODE39",
  Codabar: "CODABAR",
  QRCode: "QR",
  DataMatrix: "DATA_MATRIX",
  PDF417: "PDF417",
  Aztec: "AZTEC",
};

const FORMATS = Object.keys(NATIVE_SYMBOLOGY);

interface Detected {
  rawValue: string;
  format: string;
}
interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Detected[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

/** The platform decoder: instant and free, but only Chromium ships it today. */
export async function decodeNative(
  source: ImageBitmapSource,
): Promise<{ code: string; symbology: Symbology } | null> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const found = await new Detector({ formats: FORMATS }).detect(source);
    const hit = found.find((b) => b.rawValue?.trim());
    return hit ? { code: hit.rawValue.trim(), symbology: NATIVE_SYMBOLOGY[hit.format] ?? "UNKNOWN" } : null;
  } catch {
    return null;
  }
}

/** Safari and Firefox have no decoder, so a WASM one is loaded on demand. */
export async function decodeWasm(blob: Blob): Promise<{ code: string; symbology: Symbology } | null> {
  try {
    const [{ readBarcodes, prepareZXingModule }, wasm] = await Promise.all([
      import("zxing-wasm/reader"),
      import("zxing-wasm/reader/zxing_reader.wasm?url"),
    ]);
    // Serve the WASM from our own origin: no CDN, and it keeps working offline.
    prepareZXingModule({ overrides: { locateFile: () => wasm.default }, fireImmediately: false });
    const results = await readBarcodes(blob, { tryHarder: true, maxNumberOfSymbols: 4 });
    const hit = results.find((r) => r.text?.trim());
    return hit ? { code: hit.text.trim(), symbology: ZXING_SYMBOLOGY[hit.format] ?? "UNKNOWN" } : null;
  } catch {
    return null;
  }
}

/** Otsu: the threshold that best splits a receipt's ink from its paper, found from the histogram. */
function otsu(histogram: Uint32Array, total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i]!;
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let bestVariance = -1;
  for (let t = 0; t < 256; t++) {
    weightB += histogram[t]!;
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += t * histogram[t]!;
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const variance = weightB * weightF * (meanB - meanF) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = t;
    }
  }
  return best;
}

/**
 * A photo of thermal paper needs help before either engine can read it: small print has to be
 * scaled up, and the ink separated from the paper. Bars want a hard black-and-white copy
 * (`threshold`), text wants the greys kept but stretched.
 */
async function prepare(bitmap: ImageBitmap, threshold: boolean): Promise<Blob | null> {
  // 2000 px on the long edge: enough for 1 mm print, still fast to process on a phone.
  const target = threshold ? 1600 : 2000;
  const scale = Math.min(3, Math.max(1, target / Math.max(bitmap.width, bitmap.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = !threshold;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const grey = Math.round((data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000);
    data[i] = data[i + 1] = data[i + 2] = grey;
    histogram[grey]!++;
  }
  const cut = otsu(histogram, data.length / 4);
  if (threshold) {
    for (let i = 0; i < data.length; i += 4) {
      const v = data[i]! <= cut ? 0 : 255;
      data[i] = data[i + 1] = data[i + 2] = v;
    }
  } else {
    // Stretch around the same cut: ink gets darker, paper gets whiter, strokes stay whole.
    const low = Math.max(0, cut - 48);
    const high = Math.min(255, cut + 72);
    const span = Math.max(1, high - low);
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.round(((data[i]! - low) / span) * 255)));
      data[i] = data[i + 1] = data[i + 2] = v;
    }
  }
  ctx.putImageData(image, 0, 0);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

/** Tesseract takes seconds on a phone; beyond this the user is better served by typing. */
const OCR_TIMEOUT_MS = 20_000;

/** Reads the printed text. Returns null when the OCR engine is unavailable or too slow. */
async function readText(blob: Blob, signal?: AbortSignal): Promise<string | null> {
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("pol");
    // A receipt is a single column of varying sizes (PSM 4); the page-layout default (3) splits
    // it into blocks and loses whole lines.
    await worker.setParameters({ tessedit_pageseg_mode: "4" as never, preserve_interword_spaces: "1" });
    try {
      const run = worker.recognize(blob).then((r) => r.data.text);
      const timeout = new Promise<null>((resolve) => {
        const t = setTimeout(() => resolve(null), OCR_TIMEOUT_MS);
        signal?.addEventListener("abort", () => {
          clearTimeout(t);
          resolve(null);
        });
      });
      return await Promise.race([run, timeout]);
    } finally {
      void worker.terminate();
    }
  } catch {
    return null;
  }
}

/** The shop, from the chain names the library knows; "Inna" is never guessed. */
export function chainFromText(text: string): string | null {
  const key = (name: string) => chainKey(name);
  const words = text.toLowerCase();
  for (const name of CHAINS) {
    if (name === "Inna") continue;
    const k = key(name);
    if (!k) continue;
    if (words.includes(k) || words.includes(name.toLowerCase())) return name;
  }
  return null;
}

/** `YYYY-MM-DD` in Europe/Warsaw for a deadline the parser returned as an instant. */
const localDate = (at: Date): string => at.toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });

/**
 * Everything the app can learn from one photo. The barcode is tried first (it is exact); the text
 * only fills in what the barcode does not carry.
 */
export async function readVoucherPhoto(
  file: Blob,
  options: {
    known?: { code: string; symbology: Symbology } | null;
    signal?: AbortSignal;
    onStage?: (stage: ReadingStage) => void;
  } = {},
): Promise<PhotoReading> {
  const { known, signal, onStage } = options;
  onStage?.("preparing");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return EMPTY;
  }

  // Bars read best from a hard black-and-white copy; thin printed text needs the greys kept.
  const [forBars, forText] = await Promise.all([
    prepare(bitmap, true).catch(() => null),
    prepare(bitmap, false).catch(() => null),
  ]);
  onStage?.("code");
  const [barcode, text] = await Promise.all([
    (async () =>
      known ??
      (await decodeNative(bitmap)) ??
      (forBars ? await decodeNative(await createImageBitmap(forBars)).catch(() => null) : null) ??
      (await decodeWasm(file)) ??
      (forBars ? await decodeWasm(forBars) : null))(),
    (async () => {
      onStage?.("text");
      return readText(forText ?? file, signal);
    })(),
  ]);
  bitmap.close();

  const code = barcode ? normaliseVoucherCode(barcode.code) : null;
  // The same deterministic parser the API uses: GS1 fields from the code, Polish wording from
  // the receipt ("kwota", "ważny do", "szt."), and nothing invented when neither says.
  const facts = deriveVoucher({
    code: code ?? "",
    symbology: barcode?.symbology ?? "UNKNOWN",
    scannedAt: new Date(),
    text,
  });

  // No barcode? The number printed under it says the same thing, and shops label it in a dozen
  // ways ("nr bonu", "kod kuponu"…), so the text parser is allowed to supply the code.
  const printed = !code && text ? parseVoucherText(text, new Date()).code : undefined;
  const finalCode = code ?? printed ?? null;

  onStage?.("done");
  return {
    code: finalCode,
    codeSource: code ? "barcode" : printed ? "text" : null,
    symbology: barcode?.symbology ?? (finalCode && /^[0-9]+$/.test(finalCode) ? "ITF" : "UNKNOWN"),
    amount: facts.amountGrosze != null ? facts.amountGrosze / 100 : null,
    // An estimate is not a date off the bon, so it is not offered as one.
    validUntil: facts.expiresAt && facts.expiresAtSource !== "estimated" ? localDate(facts.expiresAt) : null,
    chain: text ? chainFromText(text) : null,
    containerCount: facts.containerCount,
    textUnavailable: text === null,
  };
}
