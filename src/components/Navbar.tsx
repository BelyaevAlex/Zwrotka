import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";
import { IconChevronDown } from "./icons";

export type NavLink = {
  label: string;
  href: string;
  icon?: ReactNode;
  /** Shows a chevron, for links that open a menu. */
  hasMenu?: boolean;
  active?: boolean;
};

export type NavbarProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  /** Logo element, e.g. `<img>` or an inline SVG plus the product name. */
  brand: ReactNode;
  brandHref?: string;
  links?: NavLink[];
  /** Right side: sign-in button, icon buttons… */
  actions?: ReactNode;
  /** Stick to the top with a blurred background. */
  sticky?: boolean;
};

/** Three-part header: brand on the left, centred links, actions on the right. */
export function Navbar({ brand, brandHref = "/", links = [], actions, sticky, className, ...rest }: NavbarProps) {
  return (
    <header className={cx("bm-nav", sticky && "bm-nav--sticky", className)} {...rest}>
      <a className="bm-nav__brand" href={brandHref}>
        {brand}
      </a>
      <nav aria-label="Main">
        <ul className="bm-nav__links">
          {links.map((link) => (
            <li key={link.href + link.label}>
              <a className="bm-nav__link" href={link.href} aria-current={link.active ? "page" : undefined}>
                {link.icon}
                {link.label}
                {link.hasMenu && <IconChevronDown size={16} />}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="bm-nav__actions">{actions}</div>
    </header>
  );
}
