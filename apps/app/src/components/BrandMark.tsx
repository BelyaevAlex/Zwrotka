import { chainLetter } from "../lib/chains";

/**
 * Store chain mark: the chain's initial on a soft tile (no logo artwork), or the chain name
 * inline. Store-chain logos are deliberately not used (docs/compliance/brand-usage-checklist.md).
 */
export function BrandMark({
  chain,
  tile,
  size = 44,
}: {
  chain?: string | null;
  tile?: boolean;
  size?: number;
}) {
  if (tile) {
    return (
      <span className="chain-tile" aria-hidden="true" style={{ width: size, height: size }}>
        {chainLetter(chain)}
      </span>
    );
  }
  return (
    <span className="chain-inline">
      <span className="chain-tile chain-tile--sm" aria-hidden="true">
        {chainLetter(chain)}
      </span>
      {chain ?? "Automat"}
    </span>
  );
}
