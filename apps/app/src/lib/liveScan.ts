/**
 * Scanning the camera stream for a bon's barcode, so the user does not have to press a shutter.
 * Frames are decoded on the device (the platform decoder, or the bundled WASM one) and nothing is
 * uploaded; the frame that carried the code is handed back so the text on it can be read too.
 */
import type { Symbology } from "@bottlemap/domain";
import { decodeNative, decodeWasm } from "./readVoucherPhoto";

export interface LiveHit {
  code: string;
  symbology: Symbology;
  /** The exact frame the code was read from, for the amount and the deadline. */
  frame: Blob;
}

/** Roughly three looks per second: fast enough to feel instant, light enough for a phone. */
export const SCAN_INTERVAL_MS = 350;
/** Frames are decoded at this width; bars survive the downscale, and it keeps the loop cheap. */
const FRAME_WIDTH = 1280;

/** Grabs the current video frame as a canvas, downscaled to the decoding width. */
function grab(video: HTMLVideoElement): HTMLCanvasElement | null {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const scale = Math.min(1, FRAME_WIDTH / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9));

/**
 * Looks at one frame. The platform decoder reads the video element directly; where there is none
 * (Safari, Firefox) the frame goes to the WASM decoder instead.
 */
export async function scanFrame(video: HTMLVideoElement): Promise<LiveHit | null> {
  if (video.readyState < 2) return null;
  const canvas = grab(video);
  if (!canvas) return null;

  const native = await decodeNative(canvas as unknown as ImageBitmap).catch(() => null);
  if (native) {
    const frame = await toBlob(canvas);
    return frame ? { ...native, frame } : null;
  }

  const frame = await toBlob(canvas);
  if (!frame) return null;
  const wasm = await decodeWasm(frame).catch(() => null);
  return wasm ? { ...wasm, frame } : null;
}

/**
 * Keeps scanning `video` until a code is found, then stops and calls `onHit` once. The returned
 * function cancels the loop (also call it when the screen unmounts).
 */
export function startLiveScan(
  video: () => HTMLVideoElement | null,
  onHit: (hit: LiveHit) => void,
  intervalMs = SCAN_INTERVAL_MS,
): () => void {
  let stopped = false;
  let busy = false;
  const timer = setInterval(() => {
    const el = video();
    if (stopped || busy || !el) return;
    busy = true;
    void scanFrame(el)
      .then((hit) => {
        if (hit && !stopped) {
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
