import { Badge, Button, Card, SectionHeading } from "@bottlemap/ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { BottleMapClient } from "@bottlemap/contracts";
import { errorMessage, unwrap, type ApiKey, type ApiKeyWithSecret } from "../lib/api";
import { SecretNotice } from "./SecretNotice";

export type KeysPanelProps = { client: BottleMapClient; onUnauthorized?: () => void };

const dateFmt = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium" });

export function KeysPanel({ client, onUnauthorized }: KeysPanelProps) {
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<ApiKeyWithSecret | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (err) {
        setError(errorMessage(err));
        if ((err as { status?: number }).status === 401) onUnauthorized?.();
      } finally {
        setBusy(false);
      }
    },
    [onUnauthorized],
  );

  const refresh = useCallback(
    () =>
      run(async () => {
        const data = unwrap(await client.GET("/v1/developer/keys"));
        setKeys(data.items);
      }),
    [client, run],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    void run(async () => {
      const key = unwrap(await client.POST("/v1/developer/keys", { body: { name: trimmed } }));
      setRevealed(key);
      setName("");
      setKeys((prev) => [key, ...(prev ?? [])]);
    });
  };

  const rotate = (keyId: string) =>
    run(async () => {
      const key = unwrap(
        await client.POST("/v1/developer/keys/{keyId}/rotate", { params: { path: { keyId } } }),
      );
      setRevealed(key);
      setKeys((prev) => prev?.map((k) => (k.id === keyId ? key : k)) ?? null);
    });

  const revoke = (keyId: string) =>
    run(async () => {
      unwrap(await client.DELETE("/v1/developer/keys/{keyId}", { params: { path: { keyId } } }));
      setConfirmRevoke(null);
      const revokedAt = new Date().toISOString();
      setKeys((prev) => prev?.map((k) => (k.id === keyId ? { ...k, revokedAt } : k)) ?? null);
    });

  return (
    <section className="web-panel" aria-labelledby="keys-heading">
      <SectionHeading as="h2" id="keys-heading" title="Klucze API" />
      {revealed && (
        <SecretNotice
          title={`Sekret klucza „${revealed.name}”`}
          secret={revealed.secret}
          onDismiss={() => setRevealed(null)}
        />
      )}
      <form className="web-inline-form" onSubmit={create}>
        <label htmlFor="key-name" className="bm-sr-only">
          Nazwa klucza
        </label>
        <input
          id="key-name"
          placeholder="Nazwa klucza, np. produkcja"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={busy || !name.trim()}>
          Utwórz klucz
        </Button>
      </form>
      {error && (
        <p role="alert" className="web-error">
          {error}
        </p>
      )}
      {keys === null && !error && <p className="web-muted">Ładowanie…</p>}
      {keys?.length === 0 && <p className="web-muted">Nie masz jeszcze żadnych kluczy.</p>}
      {keys && keys.length > 0 && (
        <ul className="web-list">
          {keys.map((k) => {
            const revoked = Boolean(k.revokedAt);
            return (
              <li key={k.id}>
                <Card variant="inset" padding="sm" className="web-list-row">
                  <span className="web-list-main">
                    <b>{k.name}</b>
                    <span>
                      <code>{k.prefix}…</code> · utworzony {dateFmt.format(new Date(k.createdAt))}
                    </span>
                  </span>
                  <Badge tone={k.tier === "partner" ? "pro" : "neutral"}>{k.tier}</Badge>
                  {revoked ? (
                    <Badge tone="soon">Unieważniony</Badge>
                  ) : (
                    <span className="web-row">
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void rotate(k.id)}>
                        Rotuj
                      </Button>
                      {confirmRevoke === k.id ? (
                        <Button size="sm" variant="primary" disabled={busy} onClick={() => void revoke(k.id)}>
                          Potwierdź unieważnienie
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setConfirmRevoke(k.id)}
                        >
                          Unieważnij
                        </Button>
                      )}
                    </span>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
