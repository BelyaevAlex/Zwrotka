import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";
import { SectionHeading } from "./SectionHeading";

export type FeatureRowProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  /** Product shot, panel or any visual shown next to the text. */
  visual: ReactNode;
  /** Put the visual on the left. Use on every other row. */
  reverse?: boolean;
};

/** Text on one side, a visual panel on the other. Stacks on small screens. */
export function FeatureRow({ title, description, visual, reverse, className, ...rest }: FeatureRowProps) {
  return (
    <section className={cx("bm-feature", reverse && "bm-feature--reverse", className)} {...rest}>
      <div className="bm-feature__text">
        <SectionHeading title={title} description={description} as="h3" />
      </div>
      <div className="bm-feature__visual">{visual}</div>
    </section>
  );
}
