import { cx, toneClass, type Tone } from "./cx";
import { Icon, type IconName } from "./Icon";
import "./controls.css";

export interface IconTileProps {
  icon: IconName;
  tone?: Tone;
  size?: number;
  round?: boolean;
  solid?: boolean;
}

export function IconTile({ icon, tone = "accent", size = 32, round, solid }: IconTileProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "bm-icontile",
        toneClass(tone),
        round && "bm-icontile--round",
        solid && "bm-icontile--solid",
      )}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={Math.round(size * 0.55)} />
    </span>
  );
}
