import { Icon } from "@bottlemap/ui-app";
import { chainMark, hasChain } from "../lib/chains";

export interface ChainMarkProps {
  chain?: string | null;
  chainKey?: string | null;
  /** 44 px tile (lists); otherwise an inline label. */
  tile?: boolean;
}

/** The store's chain as text on a chain-coloured tile, or a neutral bottle when unknown. */
export function ChainMark({ chain, chainKey, tile }: ChainMarkProps) {
  const s = chainMark(chain, chainKey);
  const known = s.known || hasChain(chain);
  if (tile) {
    return (
      <span
        role="img"
        aria-label={s.label}
        title={s.label}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          width: 44,
          height: 44,
          borderRadius: 12,
          padding: 2,
          background: s.bg,
          color: s.fg,
          fontWeight: 800,
          fontSize: s.short.length > 7 ? 9 : 12,
          lineHeight: 1.05,
          textAlign: "center",
          overflow: "hidden",
          wordBreak: "break-word",
        }}
      >
        {known ? s.short : <Icon name="bottle" size={20} />}
      </span>
    );
  }
  return (
    <span aria-label={s.label} style={{ fontWeight: 800, color: s.known ? s.bg : "var(--bm-text)" }}>
      {s.known ? s.short : s.label}
    </span>
  );
}
