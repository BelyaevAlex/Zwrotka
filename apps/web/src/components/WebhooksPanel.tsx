import { Badge, Button, Card, SectionHeading } from "@bottlemap/ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { BottleMapClient } from "@bottlemap/contracts";
import {
  errorMessage,
  unwrap,
  WEBHOOK_EVENTS,
  type Webhook,
  type WebhookDelivery,
  type WebhookEvent,
} from "../lib/api";
import { SecretNotice } from "./SecretNotice";

export type WebhooksPanelProps = { client: BottleMapClient; onUnauthorized?: () => void };

const timeFmt = new Intl.DateTimeFormat("pl-PL", { dateStyle: "short", timeStyle: "medium" });

const DELIVERY_LABEL: Record<WebhookDelivery["status"], string> = {
  pending: "W kolejce",
  delivered: "Dostarczono",
  failed: "Błąd, ponowimy",
  dead: "Porzucono (DLQ)",
};

export function WebhooksPanel({ client, onUnauthorized }: WebhooksPanelProps) {
  const [hooks, setHooks] = useState<Webhook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const [secret, setSecret] = useState<{ url: string; secret: string } | null>(null);
  const [deliveries, setDeliveries] = useState<Record<string, WebhookDelivery[]>>({});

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

  useEffect(() => {
    void run(async () => {
      setHooks(unwrap(await client.GET("/v1/developer/webhooks")).items);
    });
  }, [client, run]);

  const validUrl = /^https:\/\/\S+$/.test(url.trim());

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!validUrl || events.length === 0) return;
    void run(async () => {
      const hook = unwrap(await client.POST("/v1/developer/webhooks", { body: { url: url.trim(), events } }));
      setSecret({ url: hook.url, secret: hook.secret });
      setUrl("");
      setHooks((prev) => [hook, ...(prev ?? [])]);
    });
  };

  const remove = (webhookId: string) =>
    run(async () => {
      unwrap(await client.DELETE("/v1/developer/webhooks/{webhookId}", { params: { path: { webhookId } } }));
      setHooks((prev) => prev?.filter((h) => h.id !== webhookId) ?? null);
    });

  const toggleDeliveries = (webhookId: string) => {
    if (deliveries[webhookId]) {
      setDeliveries(({ [webhookId]: _, ...rest }) => rest);
      return;
    }
    void run(async () => {
      const data = unwrap(
        await client.GET("/v1/developer/webhooks/{webhookId}/deliveries", {
          params: { path: { webhookId } },
        }),
      );
      setDeliveries((prev) => ({ ...prev, [webhookId]: data.items }));
    });
  };

  const toggleEvent = (ev: WebhookEvent, on: boolean) =>
    setEvents((prev) => (on ? [...new Set([...prev, ev])] : prev.filter((x) => x !== ev)));

  return (
    <section className="web-panel" aria-label="Webhooki">
      <SectionHeading as="h2" title="Webhooki" description="Powiadomienia o zmianie statusu i prognozy." />
      {secret && (
        <SecretNotice
          title={`Sekret podpisu dla ${secret.url}`}
          secret={secret.secret}
          onDismiss={() => setSecret(null)}
        />
      )}
      <form className="web-form" onSubmit={create}>
        <label htmlFor="hook-url">Adres HTTPS</label>
        <input
          id="hook-url"
          type="url"
          placeholder="https://example.com/bottlemap"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <fieldset className="web-checks">
          <legend>Zdarzenia</legend>
          {WEBHOOK_EVENTS.map((ev) => (
            <label key={ev}>
              <input
                type="checkbox"
                checked={events.includes(ev)}
                onChange={(e) => toggleEvent(ev, e.target.checked)}
              />
              <code>{ev}</code>
            </label>
          ))}
        </fieldset>
        <div>
          <Button type="submit" disabled={busy || !validUrl || events.length === 0}>
            Dodaj webhook
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="web-error">
          {error}
        </p>
      )}
      {hooks?.length === 0 && <p className="web-muted">Brak subskrypcji.</p>}
      {hooks && hooks.length > 0 && (
        <ul className="web-list">
          {hooks.map((h) => (
            <li key={h.id}>
              <Card variant="inset" padding="sm">
                <div className="web-list-row">
                  <span className="web-list-main">
                    <b>{h.url}</b>
                    <span>{h.events.join(", ")}</span>
                  </span>
                  <span className="web-row">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => toggleDeliveries(h.id)}
                    >
                      {deliveries[h.id] ? "Ukryj dostawy" : "Dostawy"}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(h.id)}>
                      Usuń
                    </Button>
                  </span>
                </div>
                {deliveries[h.id] && <DeliveriesTable items={deliveries[h.id] ?? []} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeliveriesTable({ items }: { items: WebhookDelivery[] }) {
  if (items.length === 0) return <p className="web-muted">Brak dostaw.</p>;
  return (
    <table className="web-table">
      <thead>
        <tr>
          <th>Czas</th>
          <th>Zdarzenie</th>
          <th>Próba</th>
          <th>Status</th>
          <th>HTTP</th>
          <th>Następna próba</th>
        </tr>
      </thead>
      <tbody>
        {items.map((d) => (
          <tr key={d.id}>
            <td>{timeFmt.format(new Date(d.createdAt))}</td>
            <td>
              <code>{d.event}</code>
            </td>
            <td>{d.attempt}</td>
            <td>
              <Badge tone={d.status === "delivered" ? "new" : d.status === "pending" ? "neutral" : "soon"}>
                {DELIVERY_LABEL[d.status]}
              </Badge>
            </td>
            <td>{d.responseStatus ?? "—"}</td>
            <td>{d.nextAttemptAt ? timeFmt.format(new Date(d.nextAttemptAt)) : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
