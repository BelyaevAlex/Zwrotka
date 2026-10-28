import type { ContainerType } from "@bottlemap/contracts";
import { Button, Icon, IconButton, type IconName } from "@bottlemap/ui-app";
import { chainLetter, chainTileStyle } from "../lib/chains";
import {
  EMPTY_MAP_FILTERS,
  FILTER_CHAINS,
  isDefaultFilters,
  packagingSelected,
  toggleChain,
  toggleKey,
  togglePackaging,
  useMapFilters,
  type MapFilterState,
} from "../lib/mapFilters";
import { plural } from "../lib/time";
import "../screens/map-workspace.css";

const PACKS: { type: ContainerType; label: string; icon: IconName }[] = [
  { type: "PET", label: "PET", icon: "bottle" },
  { type: "CAN", label: "Puszki", icon: "can" },
  { type: "GLASS", label: "Szkło", icon: "glass" },
];

const SWITCHES: {
  title: string;
  description: string;
  get: (s: MapFilterState) => boolean;
  toggle: (s: MapFilterState) => MapFilterState;
}[] = [
  {
    title: "Działa teraz",
    description: "Bez zgłoszeń awarii i pełnych",
    get: (s) => s.keys.includes("works_now"),
    toggle: (s) => toggleKey(s, "works_now"),
  },
  {
    title: "Otwarte teraz",
    description: "Według godzin sklepu",
    get: (s) => s.openNow,
    toggle: (s) => ({ ...s, openNow: !s.openNow }),
  },
  {
    title: "Bez kolejki",
    description: "Bez zgłoszonej kolejki",
    get: (s) => s.noQueue,
    toggle: (s) => ({ ...s, noQueue: !s.noQueue }),
  },
];

/** "Pokaż 18 automatów" */
export function showLabel(n: number): string {
  return `Pokaż ${n} ${plural(n, "automat", "automaty", "automatów")}`;
}

export interface FiltersPanelProps {
  /** Machines matching the current filters (for the submit button). */
  matching: number | null;
  onDone: () => void;
  /** Phone page: back button in the header. */
  onBack?: () => void;
}

/** Figma "panel · Filtry": chains, packaging, switches, clear and "Pokaż N automatów". */
export function FiltersPanel({ matching, onDone, onBack }: FiltersPanelProps) {
  const [filters, setFilters] = useMapFilters();
  const shown = FILTER_CHAINS.filter((c) => !filters.hiddenChains.includes(c)).length;
  return (
    <div className="fp">
      <div className="fp__head">
        <div className="fp__head-left">
          {onBack ? (
            <IconButton icon="chevronLeft" label="Wróć do mapy" flat size={40} onClick={onBack} />
          ) : null}
          <h1 className="fp__title">Filtry</h1>
        </div>
        <button
          type="button"
          className="fp__clear"
          disabled={isDefaultFilters(filters)}
          onClick={() => setFilters(EMPTY_MAP_FILTERS)}
        >
          Wyczyść
        </button>
      </div>

      <section className="fp__section" aria-labelledby="fp-chains">
        <div className="fp__section-head">
          <h2 className="fp__section-title" id="fp-chains">
            Sieci sklepów
          </h2>
          <span className="fp__section-count" aria-live="polite">
            {shown} z {FILTER_CHAINS.length}
          </span>
        </div>
        <div className="fp__chains">
          {FILTER_CHAINS.map((chain) => (
            <button
              key={chain}
              type="button"
              className="fp__chain"
              aria-pressed={!filters.hiddenChains.includes(chain)}
              onClick={() => setFilters((s) => toggleChain(s, chain))}
            >
              <span className="fp__chain-letter" aria-hidden="true" style={chainTileStyle(chain)}>
                {chainLetter(chain)}
              </span>
              {chain}
            </button>
          ))}
        </div>
      </section>

      <section className="fp__section" aria-labelledby="fp-packs">
        <div className="fp__section-head">
          <h2 className="fp__section-title" id="fp-packs">
            Rodzaj opakowania
          </h2>
        </div>
        <div className="fp__packs">
          {PACKS.map((p) => (
            <button
              key={p.type}
              type="button"
              className="fp__pack"
              aria-pressed={packagingSelected(filters, p.type)}
              onClick={() => setFilters((s) => togglePackaging(s, p.type))}
            >
              <Icon name={p.icon} size={24} />
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="fp__section" aria-labelledby="fp-only">
        <div className="fp__section-head">
          <h2 className="fp__section-title" id="fp-only">
            Pokaż tylko
          </h2>
        </div>
        <div className="fp__switches">
          {SWITCHES.map((sw) => (
            <button
              key={sw.title}
              type="button"
              role="switch"
              aria-checked={sw.get(filters)}
              className="fp__switch"
              onClick={() => setFilters((s) => sw.toggle(s))}
            >
              <span className="fp__switch-body">
                <strong>{sw.title}</strong>
                <span>{sw.description}</span>
              </span>
              <span className="fp__toggle" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      <div className="fp__spacer" />
      <div className="fp__footer">
        <Button className="fp__submit" onClick={onDone}>
          {matching == null ? "Pokaż automaty" : showLabel(matching)}
        </Button>
      </div>
    </div>
  );
}
