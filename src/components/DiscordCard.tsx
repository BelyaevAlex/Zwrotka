import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";
import { Button } from "./Button";
import { IconArrowUpRight, IconDiscord } from "./icons";

export type DiscordCardProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  title?: ReactNode;
  description?: ReactNode;
  /** Invite link, e.g. "https://dc.example.com". */
  href: string;
  /** Button text. Defaults to the link without the protocol. */
  buttonLabel?: ReactNode;
};

/** "Join our Discord" banner with an invite button. */
export function DiscordCard({ title = "Join the community", description, href, buttonLabel, className, ...rest }: DiscordCardProps) {
  return (
    <section className={cx("bm-discord", className)} {...rest}>
      <div className="bm-discord__main">
        <span className="bm-discord__icon">
          <IconDiscord size={40} />
        </span>
        <div>
          <h3 className="bm-discord__title">{title}</h3>
          {description && <p className="bm-discord__desc">{description}</p>}
        </div>
      </div>
      <Button
        variant="discord"
        size="lg"
        pill
        href={href}
        target="_blank"
        rel="noreferrer"
        leftIcon={<IconDiscord size={20} />}
        rightIcon={<IconArrowUpRight size={16} />}
      >
        {buttonLabel ?? href.replace(/^https?:\/\//, "")}
      </Button>
    </section>
  );
}
