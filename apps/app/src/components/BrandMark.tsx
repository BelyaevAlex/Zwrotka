import { Icon } from "@bottlemap/ui-app";
import { chainLetter, chainMark, hasChain } from "../lib/chains";

export interface BrandMarkProps {
  chain?: string | null;
  chainKey?: string | null;
  tile?: boolean;
  size?: number;
}

/**
 * Store chain mark (Zwrotka panels): the chain's initial on a soft tile, a bottle when the chain
 * is unknown, or the chain name inline. No store logos are used
 * (docs/compliance/brand-usage-checklist.md).
 */
export function BrandMark({ chain, chainKey, tile, size = 44 }: BrandMarkProps) {
  const { label } = chainMark(chain, chainKey);
  const mark = hasChain(chain) ? chainLetter(label) : <Icon name="bottle" size={Math.round(size * 0.45)} />;
  if (tile) {
    return (
      <span
        className="chain-tile"
        role="img"
        aria-label={label}
        title={label}
        style={{ width: size, height: size }}
      >
        {mark}
      </span>
    );
  }
  return (
    <span className="chain-inline">
      <span className="chain-tile chain-tile--sm" aria-hidden="true">
        {mark}
      </span>
      {label}
    </span>
  );
}
