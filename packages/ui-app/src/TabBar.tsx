import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import "./TabBar.css";

export interface TabItem<K extends string = string> {
  key: K;
  label: string;
  icon: IconName;
}

export interface TabBarProps<K extends string> {
  items: readonly TabItem<K>[];
  active: K | null;
  onSelect: (key: K) => void;
  onSearch?: () => void;
  /** Optional custom renderer (e.g. a router link) for each tab. */
  renderTab?: (
    item: TabItem<K>,
    props: { className: string; "aria-current"?: "page"; children: ReactNode },
  ) => ReactNode;
}

/**
 * Floating "liquid glass" tab bar with the round search button. A single glass lens sits under
 * the active tab and flows to the next one (stretching while it moves) instead of each tab
 * painting its own highlight.
 */
export function TabBar<K extends string>({ items, active, onSelect, onSearch, renderTab }: TabBarProps<K>) {
  const index = items.findIndex((i) => i.key === active);
  const lens = { "--bm-tab-count": items.length, "--bm-tab-index": Math.max(index, 0) } as CSSProperties;
  return (
    <nav className="bm-tabbar" aria-label="Nawigacja główna">
      <div className="bm-tabbar__tabs" style={lens}>
        {index >= 0 ? (
          <span className="bm-tabbar__lens" aria-hidden="true">
            {/* Re-keyed on every change so the stretch animation replays while the lens slides. */}
            <span key={String(active)} className="bm-tabbar__lens-drop" />
          </span>
        ) : null}
        {items.map((item) => {
          const children = (
            <>
              <Icon name={item.icon} size={22} />
              <span>{item.label}</span>
            </>
          );
          const current = item.key === active ? ("page" as const) : undefined;
          if (renderTab) {
            return (
              <span key={item.key} style={{ display: "contents" }}>
                {renderTab(item, { className: "bm-tabbar__tab", "aria-current": current, children })}
              </span>
            );
          }
          return (
            <button
              key={item.key}
              type="button"
              className="bm-tabbar__tab"
              aria-current={current}
              onClick={() => onSelect(item.key)}
            >
              {children}
            </button>
          );
        })}
      </div>
      {onSearch ? (
        <button type="button" className="bm-tabbar__search" aria-label="Szukaj automatu" onClick={onSearch}>
          <Icon name="search" size={22} />
        </button>
      ) : null}
    </nav>
  );
}
