/**
 * Scanning the camera stream for a bon's barcode with the phone's own decoder
 * (`BarcodeDetector` where available, WASM otherwise). Frames stay on the device; the frame that
 * carried a stable code is handed back so the amount and the deadline can be read from it too.
 */
import { normaliseVoucherCode, type Symbology } from "@bottlemap/domain";
import { decodeNative, decodeWasm } from "./readVoucherPhoto";

export interface LiveHit {
  code: string;
  symbology: Symbology;
  /** The exact frame the code was read from, for the amount and the deadline. */
  frame: Blob;
}

/** Roughly three looks per second: fast enough to feel instant, light enough for a phone. */
export const SCAN_INTERVAL_MS = 350;
/**
 * Same code must be seen this many times in a row before we trust the frame. A single hit on a
 * moving phone is often a blurry one: the bars decode, the printed amount does not.
 */
const STABLE_HITS = 2;
/** Full-res grab for OCR; bars survive a mild downscale for the WASM fallback only. */
const WASM_FRAME_WIDTH = 1280;

const toBlob = (canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality));

/** Current video frame as a canvas; optionally capped for the WASM decoder. */
function grab(video: HTMLVideoElement, maxWidth?: number): HTMLCanvasElement | null {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const scale = maxWidth ? Math.min(1, maxWidth / width) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Looks at one frame. Prefers the platform decoder on the live `<video>` — that is the phone's
 * barcode scanner. Safari/Firefox fall back to a WASM read of a grabbed frame.
 */
export async function scanFrame(video: HTMLVideoElement): Promise<LiveHit | null> {
  if (video.readyState < 2) return null;

  const native = await decodeNative(video).catch(() => null);
  if (native) {
    const canvas = grab(video);
    const frame = canvas ? await toBlob(canvas) : null;
    if (!frame) return null;
    return {
      code: normaliseVoucherCode(native.code),
      symbology: native.symbology,
      frame,
    };
  }

  const canvas = grab(video, WASM_FRAME_WIDTH);
  if (!canvas) return null;
  const frame = await toBlob(canvas);
  if (!frame) return null;
  const wasm = await decodeWasm(frame).catch(() => null);
  if (!wasm) return null;
  return {
    code: normaliseVoucherCode(wasm.code),
    symbology: wasm.symbology,
    frame,
  };
}

/**
 * Keeps scanning `video` until the same code is seen `STABLE_HITS` times in a row, then stops and
 * calls `onHit` once. The returned function cancels the loop (also call it when the screen unmounts).
 */
export function startLiveScan(
  video: () => HTMLVideoElement | null,
  onHit: (hit: LiveHit) => void,
  intervalMs = SCAN_INTERVAL_MS,
): () => void {
  let stopped = false;
  let busy = false;
  let lastCode: string | null = null;
  let streak = 0;

  const timer = setInterval(() => {
    const el = video();
    if (stopped || busy || !el) return;
    busy = true;
    void scanFrame(el)
      .then((hit) => {
        if (stopped || !hit) {
          if (!hit) {
            lastCode = null;
            streak = 0;
          }
          return;
        }
        if (hit.code === lastCode) streak += 1;
        else {
          lastCode = hit.code;
          streak = 1;
        }
        if (streak >= STABLE_HITS) {
          stopped = true;
          clearInterval(timer);
          onHit(hit);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  }, intervalMs);

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
