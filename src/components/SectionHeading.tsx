import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../utils";

export type SectionHeadingProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  align?: "left" | "center";
  /** Heading level for the title. */
  as?: "h1" | "h2" | "h3";
};

/** Minimal title + description block. */
export function SectionHeading({ title, description, align = "left", as: Tag = "h2", className, ...rest }: SectionHeadingProps) {
  return (
    <div className={cx("bm-heading", align === "center" && "bm-heading--center", className)} {...rest}>
      <Tag className="bm-heading__title">{title}</Tag>
      {description && <p className="bm-heading__desc">{description}</p>}
    </div>
  );
}
