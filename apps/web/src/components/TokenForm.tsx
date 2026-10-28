import { Button, Card } from "@bottlemap/ui";
import { useState, type FormEvent } from "react";

export type TokenFormProps = { onSubmit: (token: string) => void };

/** Paste-in form for a developer bearer token (no device-session sign-in on the web). */
export function TokenForm({ onSubmit }: TokenFormProps) {
  const [value, setValue] = useState("");
  const token = value.trim().replace(/^Bearer\s+/i, "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (token) onSubmit(token);
  };

  return (
    <Card variant="solid" padding="lg">
      <form className="web-form" onSubmit={submit}>
        <label htmlFor="dev-token">Token dewelopera</label>
        <textarea
          id="dev-token"
          rows={3}
          spellCheck={false}
          autoComplete="off"
          placeholder="eyJhbGciOi…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="web-muted">
          Token otrzymasz od zespołu BottleMap razem z kontem dewelopera. Przechowujemy go tylko w tej karcie
          przeglądarki (sessionStorage) i wysyłamy wyłącznie do API BottleMap.
        </p>
        <div>
          <Button type="submit" disabled={!token}>
            Zaloguj tokenem
          </Button>
        </div>
      </form>
    </Card>
  );
}
