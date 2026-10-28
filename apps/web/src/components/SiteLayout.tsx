import { Button, IconArrowUpRight, IconCompass, IconServer, Navbar } from "@bottlemap/ui";
import type { MouseEvent } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Brand } from "./Brand";

/**
 * Footer disclaimer. Placeholder wording: the final text (and whether the partnership
 * with Żabka may be mentioned publicly) depends on the partnership agreement —
 * see docs/compliance/brand-usage-checklist.md.
 */
export const FOOTER_DISCLAIMER =
  "Żabka i Żappka są znakami towarowymi ich właścicieli. Nazw użyto wyłącznie w celu wskazania, gdzie " +
  "znajdują się butelkomaty. Statusy i prognozy mają charakter orientacyjny.";

export function SiteLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // The UI kit renders plain <a> tags; route internal links through the SPA router.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const anchor = (e.target as HTMLElement).closest("a");
    const href = anchor?.getAttribute("href");
    if (!anchor || !href || !href.startsWith("/") || anchor.target) return;
    e.preventDefault();
    navigate(href);
  };

  return (
    <div className="bm-root web-shell" onClick={onClick}>
      <Navbar
        sticky
        brand={<Brand />}
        links={[
          { label: "Jak to działa", href: "/#jak-dziala", icon: <IconCompass />, active: pathname === "/" },
          {
            label: "Dla deweloperów",
            href: "/developers",
            icon: <IconServer />,
            active: pathname.startsWith("/developers"),
          },
        ]}
        actions={
          <Button size="sm" href="/developers/keys" rightIcon={<IconArrowUpRight size={16} />}>
            Klucze API
          </Button>
        }
      />
      <main className="web-container">
        <Outlet />
      </main>
      <footer className="web-footer">
        <div className="web-container web-footer-inner">
          <nav className="web-footer-links" aria-label="Stopka">
            <Link to="/">BottleMap</Link>
            <Link to="/developers">Deweloperzy</Link>
            <Link to="/developers/docs">Dokumentacja API</Link>
          </nav>
          <p className="web-disclaimer">{FOOTER_DISCLAIMER}</p>
          <p className="web-muted">© {new Date().getFullYear()} BottleMap</p>
        </div>
      </footer>
    </div>
  );
}
