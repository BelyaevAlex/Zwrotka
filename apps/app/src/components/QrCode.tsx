import qrcode from "qrcode-generator";
import { useMemo } from "react";

/** One SVG path covering every dark module of the QR matrix for `value`. */
export function qrPath(value: string): { size: number; d: string } {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const size = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    }
  }
  return { size, d };
}

/** QR code for the till scanner: always black on white with the 4-module quiet zone. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, d } = useMemo(() => qrPath(value), [value]);
  const box = size + 8;
  return (
    <svg
      className="qr-code"
      viewBox={`-4 -4 ${box} ${box}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect x={-4} y={-4} width={box} height={box} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
