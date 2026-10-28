import { useRef, type KeyboardEvent } from "react";
import { toneClass, cx, type Tone } from "./cx";
import { Icon, type IconName } from "./Icon";
import { IconTile } from "./IconTile";
import "./RadioCard.css";

export interface RadioOption<V extends string> {
  value: V;
  title: string;
  description?: string;
  icon?: IconName;
  tone?: Tone;
}

export interface RadioCardProps {
  title: string;
  description?: string;
  icon?: IconName;
  tone?: Tone;
  checked: boolean;
  tabIndex?: number;
  onSelect: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

/** A large selectable card with `role="radio"`; use inside `RadioGroup`. */
export function RadioCard({
  title,
  description,
  icon,
  tone = "success",
  checked,
  tabIndex,
  onSelect,
  onKeyDown,
}: RadioCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      tabIndex={tabIndex}
      className={cx("bm-radiocard", toneClass(tone))}
      onClick={onSelect}
      onKeyDown={onKeyDown}
    >
      {icon ? <IconTile icon={icon} tone={tone} size={40} round /> : null}
      <span className="bm-radiocard__body">
        <span className="bm-radiocard__title">{title}</span>
        {description ? <span className="bm-radiocard__desc">{description}</span> : null}
      </span>
      <span className="bm-radiocard__dot" aria-hidden="true">
        {checked ? <Icon name="check" size={14} strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

export interface RadioGroupProps<V extends string> {
  label: string;
  options: readonly RadioOption<V>[];
  value: V;
  onChange: (value: V) => void;
}

/** `role="radiogroup"` with roving tab index and arrow-key navigation (WAI-ARIA radio pattern). */
export function RadioGroup<V extends string>({ label, options, value, onChange }: RadioGroupProps<V>) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length;
    const opt = options[next];
    if (!opt) return;
    onChange(opt.value);
    const el = ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next];
    el?.focus();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className="bm-radiogroup">
      {options.map((o, i) => (
        <RadioCard
          key={o.value}
          title={o.title}
          description={o.description}
          icon={o.icon}
          tone={o.tone}
          checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          onSelect={() => onChange(o.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowRight") {
              e.preventDefault();
              move(i, 1);
            } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
              e.preventDefault();
              move(i, -1);
            }
          }}
        />
      ))}
    </div>
  );
}
