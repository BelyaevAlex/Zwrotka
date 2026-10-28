import { Icon, type IconName } from "@bottlemap/ui-app";
import { NavLink, useNavigate } from "react-router-dom";
import { useMe, usePoints } from "../api/queries";
import { formatPln, formatPoints, initials } from "../lib/format";
import { activeVouchers, useVouchers } from "../lib/vouchers";
import { ZwrotkaLogo } from "./ZwrotkaLogo";

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Other paths that keep this item highlighted (e.g. store details under Mapa). */
  match?: readonly string[];
}

/** Main sections, shared by the desktop sidebar and the phone tab bar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: "/mapa", label: "Mapa", icon: "map", match: ["/store/", "/report/", "/filtry", "/search"] },
  { to: "/portfel", label: "Portfel", icon: "wallet" },
  { to: "/bony", label: "Bony", icon: "ticket" },
  { to: "/history", label: "Zgłoszenia", icon: "flag" },
  { to: "/account", label: "Konto", icon: "user", match: ["/rewards"] },
];

export function navItemFor(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find(
    (n) =>
      pathname === n.to || pathname.startsWith(`${n.to}/`) || n.match?.some((m) => pathname.startsWith(m)),
  );
}

/** Desktop navigation (Figma "Laptop · …"): sections, voucher photo CTA, recovered total, profile. */
export function Sidebar({ pathname }: { pathname: string }) {
  const navigate = useNavigate();
  const me = useMe();
  const points = usePoints();
  const vouchers = useVouchers();
  const active = navItemFor(pathname);
  const voucherCount = activeVouchers(vouchers).length;
  const recovered = points.data?.stats.depositRecoveredPln;
  const year = new Date().getFullYear();

  return (
    <aside className="sidebar" aria-label="Nawigacja">
      <NavLink to="/" className="sidebar__logo" aria-label="Zwrotka, strona główna">
        <ZwrotkaLogo size={32} />
      </NavLink>
      <nav className="sidebar__nav">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={() => `sidebar__item${active?.to === item.to ? " is-active" : ""}`}
            aria-current={active?.to === item.to ? "page" : undefined}
          >
            <Icon name={item.icon} size={20} />
            <span>{item.label}</span>
            {item.to === "/bony" && voucherCount > 0 ? (
              <span key={voucherCount} className="sidebar__count">
                {voucherCount}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar__bottom">
        <button type="button" className="sidebar__cta" onClick={() => navigate("/bony/nowy")}>
          <Icon name="camera" size={20} />
          Zrób zdjęcie bonu
        </button>
        <div className="sidebar__summary">
          <span className="sidebar__summary-label">Odzyskane w {year}</span>
          <strong>
            {recovered != null ? formatPln(recovered).replace(/\s?zł$/, "") : "—"}
            <small> zł</small>
          </strong>
          {points.data ? (
            <span className="sidebar__summary-meta">
              {formatPoints(points.data.balance)} · {points.data.level.name} poziom
            </span>
          ) : null}
        </div>
        <NavLink to="/account" className="sidebar__user">
          <span className="sidebar__avatar" aria-hidden="true">
            {initials(me.data?.displayName)}
          </span>
          <span>
            <strong>{me.data?.displayName ?? "Gość"}</strong>
            <small>{me.data?.district ?? "Ustaw dzielnicę w koncie"}</small>
          </span>
        </NavLink>
      </div>
    </aside>
  );
}
