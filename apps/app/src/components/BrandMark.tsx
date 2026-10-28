/** "żabka" as text (no logo artwork), as a small tile or inline. */
export function BrandMark({ tile }: { tile?: boolean }) {
  if (tile) {
    return (
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          width: 44,
          height: 44,
          borderRadius: 12,
          background: "var(--bm-accent-soft)",
          color: "var(--bm-accent)",
          fontWeight: 800,
          fontSize: 12,
        }}
      >
        żabka
      </span>
    );
  }
  return (
    <span aria-label="Żabka" style={{ fontWeight: 800, color: "var(--bm-text)" }}>
      żabka
    </span>
  );
}
