export type CodeBlockProps = { code: string; label?: string };

export function CodeBlock({ code, label }: CodeBlockProps) {
  return (
    <figure className="web-code">
      {label && <figcaption>{label}</figcaption>}
      <pre>
        <code>{code}</code>
      </pre>
    </figure>
  );
}
