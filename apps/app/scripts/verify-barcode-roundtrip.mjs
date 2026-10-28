/**
 * Does the barcode we draw scan back as the same code? Encodes a set of values the way the app
 * does, rasterises them, and decodes the pictures with an independent reader (zxing-wasm) — which
 * is what a till scanner does.
 *
 * Run from apps/app:  node scripts/verify-barcode-roundtrip.mjs
 * (uses sharp from apps/api, the only place in the repo that has it)
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { barcodeSvg, encodeBarcode } from "@bottlemap/domain";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

const require = createRequire(import.meta.url);
const sharp = require("../../api/node_modules/sharp");
const wasm = readFileSync(
  new URL(
    "../../../node_modules/.pnpm/zxing-wasm@2.2.4_@types+emscripten@1.41.6/node_modules/zxing-wasm/dist/reader/zxing_reader.wasm",
    import.meta.url,
  ),
);
prepareZXingModule({ overrides: { wasmBinary: wasm }, fireImmediately: false });

/** value, symbology as a phone would report it, and what a reader should hand back. */
const CASES = [
  ["2900077788899", "ITF", "2900077788899"],
  ["29000123456789", "ITF", "29000123456789"],
  ["7701250261020778", "ITF", "7701250261020778"],
  ["4006381333931", "EAN13", "4006381333931"],
  ["96385074", "EAN8", "96385074"],
  // UPC-A is EAN-13 with a leading zero — the same bars, which a generic reader reports in the
  // 13-digit form. A till configured for UPC-A strips it again.
  ["036000291452", "UPCA", "0036000291452"],
  ["BON-7781-A", "CODE128", "BON-7781-A"],
  ["12345", "ITF", "12345"],
];

let bad = 0;
for (const [value, symbology, expected] of CASES) {
  const encoded = encodeBarcode(value, symbology);
  if (!encoded) {
    console.log(`SKIP ${value}: no 1D symbology can carry it`);
    continue;
  }
  const svg = barcodeSvg(encoded.bits, { moduleWidth: 3, barHeight: 160, text: null });
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const results = await readBarcodes(
    { data: new Uint8ClampedArray(data), width: info.width, height: info.height },
    { tryHarder: true },
  );
  const hit = results.find((r) => r.text);
  const ok = hit?.text === expected;
  if (!ok) bad++;
  console.log(
    `${ok ? "OK  " : "FAIL"} ${value} (${symbology}) → drawn as ${encoded.symbology}, read back ` +
      `${JSON.stringify(hit?.text ?? null)} as ${hit?.format ?? "nothing"}`,
  );
}

console.log(bad === 0 ? "\nEvery code scans back as itself." : `\n${bad} mismatch(es).`);
process.exit(bad === 0 ? 0 : 1);
