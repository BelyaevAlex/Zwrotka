import { Icon } from "@bottlemap/ui-app";
import { chainLetter, chainMark, chainTileStyle, hasChain } from "../lib/chains";

export interface BrandMarkProps {
  chain?: string | null;
  chainKey?: string | null;
  tile?: boolean;
  size?: number;
}

/** Tiles at least this big show the chain's name; smaller ones show its initial. */
const NAME_MIN_SIZE = 40;

/**
 * Store chain mark: the chain's name (or initial on small tiles) in our own type on a tile in the
 * chain's colour, a bottle when the chain is unknown. No store logo artwork is used
 * (docs/compliance/brand-usage-checklist.md, change store-chain-branding).
 */
export function BrandMark({ chain, chainKey, tile, size = 44 }: BrandMarkProps) {
  const m = chainMark(chain, chainKey);
  const colours = chainTileStyle(chain, chainKey);
  const known = hasChain(chain) || m.known;
  const bottle = <Icon name="bottle" size={Math.round(size * 0.45)} />;
  if (tile) {
    const showName = m.known && size >= NAME_MIN_SIZE;
    return (
      <span
        className="chain-tile"
        role="img"
        aria-label={m.label}
        title={m.label}
        style={{
          width: size,
          height: size,
          ...colours,
          ...(showName
            ? {
                fontSize: m.short.length > 7 ? Math.round(size * 0.2) : Math.round(size * 0.27),
                lineHeight: 1.05,
                padding: 2,
                textAlign: "center",
                overflow: "hidden",
                wordBreak: "break-word",
              }
            : {}),
        }}
      >
        {!known ? bottle : showName ? m.short : chainLetter(m.label)}
      </span>
    );
  }
  return (
    <span className="chain-inline">
      <span className="chain-tile chain-tile--sm" aria-hidden="true" style={colours}>
        {known ? chainLetter(m.label) : bottle}
      </span>
      {m.label}
    </span>
  );
}
