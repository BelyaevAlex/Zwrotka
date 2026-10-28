import type { ReactNode } from "react";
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

/** Floating bottom tab bar (Mapa / Nagrody / Historia / Konto) with the round search button. */
export function TabBar<K extends string>({ items, active, onSelect, onSearch, renderTab }: TabBarProps<K>) {
  return (
    <nav className="bm-tabbar" aria-label="Nawigacja główna">
      <div className="bm-tabbar__tabs">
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
