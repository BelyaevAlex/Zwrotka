import { encodeBarcode, type RenderableSymbology, type Symbology } from "@bottlemap/domain";
import { useMemo } from "react";

/** Module height, in module widths. A till scanner needs the bars noticeably taller than wide. */
const HEIGHT_MODULES = 32;
/** Quiet zone in modules; 10 is the Code 128 minimum. */
const QUIET = 10;

export interface BarcodePath {
  /** Width of the symbol in modules, without the quiet zone. */
  modules: number;
  /** One SVG path covering every bar. */
  d: string;
  /** The symbology actually encoded; a value its own symbology cannot carry becomes Code 128. */
  symbology: RenderableSymbology;
}

/**
 * Encodes `value` and turns the module pattern into one SVG path. Returns null when no 1D
 * symbology can carry the value (a 2D payload, or characters outside Code 128).
 */
export function barcodePath(value: string, symbology: Symbology = "ITF"): BarcodePath | null {
  const encoded = encodeBarcode(value, symbology);
  if (!encoded) return null;
  const { bits } = encoded;
  let d = "";
  for (let i = 0; i < bits.length;) {
    if (bits[i] === "0") {
      i++;
      continue;
    }
    let run = 0;
    while (bits[i + run] === "1") run++;
    d += `M${i} 0h${run}v${HEIGHT_MODULES}h-${run}z`;
    i += run;
  }
  return { modules: bits.length, d, symbology: encoded.symbology };
}

/**
 * The code a cashier scans off the screen. A barcode, not a QR: a shop till reads 1D codes, so a
 * QR would have to be typed in by hand (design frames 06/08 draw a QR; this is the correction).
 *
 * Always black on white with a quiet zone, whatever the app theme — a scanner needs the contrast
 * and most tills will not read an inverted code.
 */
export function Barcode({
  value,
  label,
  symbology = "ITF",
}: {
  value: string;
  label: string;
  symbology?: Symbology;
}) {
  const path = useMemo(() => barcodePath(value, symbology), [value, symbology]);
  if (!path) {
    return (
      <p className="barcode__unsupported" role="status">
        Tego kodu nie da się narysować jako kod kreskowy — pokaż przy kasie papierowy bon.
      </p>
    );
  }
  const width = path.modules + 2 * QUIET;
  return (
    <svg
      className="barcode"
      viewBox={`${-QUIET} 0 ${width} ${HEIGHT_MODULES}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      data-symbology={path.symbology}
    >
      <rect x={-QUIET} y={0} width={width} height={HEIGHT_MODULES} fill="#fff" />
      <path d={path.d} fill="#000" />
    </svg>
  );
}
