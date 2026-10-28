import { Button, Card } from "@bottlemap/ui";
import { useState } from "react";

export type SecretNoticeProps = { title: string; secret: string; onDismiss: () => void };

/** Shows a secret exactly once (API key or webhook signing secret). */
export function SecretNotice({ title, secret, onDismiss }: SecretNoticeProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card variant="gradient" padding="md" role="status" className="web-secret">
      <b>{title}</b>
      <p>Skopiuj go teraz — nie pokażemy go ponownie.</p>
      <code data-testid="secret">{secret}</code>
      <div className="web-row">
        <Button size="sm" variant="white" onClick={copy}>
          {copied ? "Skopiowano" : "Kopiuj"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Zapisałem, ukryj
        </Button>
      </div>
    </Card>
  );
}
