import type { SVGProps } from "react";

type Shape =
  | { d: string }
  | { cx: number; cy: number; r: number }
  | { ex: number; ey: number; rx: number; ry: number }
  | { x: number; y: number; w: number; h: number; rx?: number };

/** Outline icon set (24×24, 2px stroke). Drawn inline so no icon font or sprite is needed. */
const ICONS = {
  map: [
    {
      d: "M14.1 5.55a2 2 0 0 0 1.8 0l3.65-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.55 2.27a2 2 0 0 1-1.8 0l-4.2-2.1a2 2 0 0 0-1.8 0l-3.65 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9L8.1 3.45a2 2 0 0 1 1.8 0z",
    },
    { d: "M15 5.76v15M9 3.24v15" },
  ],
  gift: [
    { x: 3, y: 8, w: 18, h: 4, rx: 1 },
    { d: "M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" },
    { d: "M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" },
  ],
  clock: [{ cx: 12, cy: 12, r: 10 }, { d: "M12 6v6l4 2" }],
  user: [{ d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }, { cx: 12, cy: 7, r: 4 }],
  search: [{ cx: 11, cy: 11, r: 8 }, { d: "m21 21-4.3-4.3" }],
  navigate: [{ d: "M3 11 22 2l-9 19-2-8-8-2z" }],
  check: [{ d: "M20 6 9 17l-5-5" }],
  alert: [
    { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" },
    { d: "M12 9v4M12 17h.01" },
  ],
  full: [{ ex: 12, ey: 5, rx: 9, ry: 3 }, { d: "M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0" }],
  users: [
    { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" },
    { cx: 9, cy: 7, r: 4 },
    { d: "M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  ],
  camera: [
    { d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" },
    { cx: 12, cy: 13, r: 3 },
  ],
  close: [{ d: "M18 6 6 18M6 6l12 12" }],
  chevronRight: [{ d: "m9 18 6-6-6-6" }],
  chevronLeft: [{ d: "m15 18-6-6 6-6" }],
  locate: [{ cx: 12, cy: 12, r: 7 }, { cx: 12, cy: 12, r: 3 }, { d: "M2 12h3M19 12h3M12 2v3M12 19v3" }],
  menu: [{ d: "M4 6h16M4 12h16M4 18h16" }],
  star: [{ d: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" }],
  share: [{ d: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" }],
  bell: [{ d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" }],
  pin: [{ d: "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" }, { cx: 12, cy: 10, r: 3 }],
  help: [{ cx: 12, cy: 12, r: 10 }, { d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01" }],
  coffee: [
    {
      d: "M10 2v2M14 2v2M6 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",
    },
  ],
  flag: [
    {
      d: "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.33 2q2 0 3.07-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.53",
    },
  ],
  ticket: [
    {
      d: "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2",
    },
  ],
  bottle: [
    {
      d: "M8 2h8M9 2v2.8a4 4 0 0 1-.67 2.2l-.66 1A4 4 0 0 0 7 10.2V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.8a4 4 0 0 0-.67-2.2l-.66-1A4 4 0 0 1 15 4.8V2",
    },
  ],
  can: [{ x: 7, y: 3, w: 10, h: 18, rx: 2 }, { d: "M7 7h10M7 17h10" }],
  glass: [{ d: "M8 22h8M12 15v7M12 15a6 6 0 0 0 6-6c0-2-1-7-1-7H7S6 7 6 9a6 6 0 0 0 6 6Z" }],
  shield: [
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
    },
  ],
  filter: [{ d: "M22 3H2l8 9.46V19l4 2v-8.54L22 3z" }],
  wifiOff: [
    {
      d: "M12 20h.01M8.5 16.43a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76",
    },
    { d: "m2 2 20 20" },
  ],
  refresh: [{ d: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" }],
  plusSquare: [{ x: 3, y: 3, w: 18, h: 18, rx: 2 }, { d: "M12 8v8M8 12h8" }],
  zap: [{ d: "M13 2 3 14h9l-1 8 10-12h-9l1-8z" }],
  wallet: [
    {
      d: "M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1",
    },
    { d: "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" },
  ],
  qr: [
    { x: 3, y: 3, w: 6, h: 6, rx: 1 },
    { x: 15, y: 3, w: 6, h: 6, rx: 1 },
    { x: 3, y: 15, w: 6, h: 6, rx: 1 },
    { d: "M15 15h2v2h-2zM19 19h2v2h-2zM15 19h.01M21 15h.01M12 3v3M12 12h.01M3 12h3M12 9v3h3M18 12h3" },
  ],
  trash: [{ d: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
  receipt: [
    { d: "M5 2v20l2.5-2 2.5 2 2-2 2 2 2.5-2L19 22V2l-2.5 2L14 2l-2 2-2-2-2.5 2z" },
    { d: "M9 8h6M9 12h6M9 16h3" },
  ],
  barcode: [{ d: "M3 5v14M6.5 5v14M10 5v14M13.5 5v10M17 5v14M21 5v14" }],
  scan: [
    { d: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" },
    { d: "M3 12h18" },
  ],
  edit: [{ d: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  /** Accessible name; when omitted the icon is decorative (aria-hidden). */
  title?: string;
}

export function Icon({ name, size = 20, strokeWidth = 2, title, fill = "none", ...rest }: IconProps) {
  const shapes: Shape[] = ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
      data-icon={name}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {shapes.map((s, i) => {
        if ("d" in s) return <path key={i} d={s.d} />;
        if ("cx" in s) return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} />;
        if ("ex" in s) return <ellipse key={i} cx={s.ex} cy={s.ey} rx={s.rx} ry={s.ry} />;
        return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx ?? 0} />;
      })}
    </svg>
  );
}
