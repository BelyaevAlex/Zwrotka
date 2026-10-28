import "./controls.css";

export interface AvatarProps {
  initials: string;
  size?: number;
}

export function Avatar({ initials, size = 44 }: AvatarProps) {
  return (
    <span
      className="bm-avatar"
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  );
}
