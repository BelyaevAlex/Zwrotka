/** Joins truthy class names. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export type Tone = "success" | "warning" | "danger" | "neutral" | "info" | "accent" | "teal";

export const toneClass = (tone: Tone) => `bm-tone-${tone}`;
