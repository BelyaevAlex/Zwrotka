import { MachineStatusSchema, type MachineStatus, type StatusFeed } from "@bottlemap/contracts";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { config } from "../config";
import { useDocumentVisible } from "../hooks/useDocumentVisible";
import { session } from "./session.default";
import { indexFeed } from "../lib/statusFeed";
import { queryKeys } from "./queries";
import { statusFeedQuery } from "./statusFeed";

export type LiveState = "connecting" | "live" | "offline" | "polling";

/** URL of the per-machine SSE stream. */
export function machineEventsUrl(machineId: string): string {
  return `${config.apiUrl}/v1/machines/${encodeURIComponent(machineId)}/events`;
}

/** Parses a `status` event; returns null for malformed frames or other machines. */
export function parseStatusEvent(raw: string | null | undefined, machineId: string): MachineStatus | null {
  if (!raw) return null;
  try {
    const parsed = MachineStatusSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.machineId === machineId ? parsed.data : null;
  } catch {
    return null;
  }
}

/** SSE errors in a row after which the stream is given up in favour of the status feed. */
export const SSE_MAX_ERRORS = 3;

/**
 * Merges a machine's entry from the status feed into its cached status (no request). Returns
 * whether anything changed. Exported for tests.
 */
export function syncStatusFromFeed(
  qc: QueryClient,
  machineId: string,
  feed: StatusFeed | undefined,
): boolean {
  const entry = indexFeed(feed).get(machineId);
  if (!entry || !feed) return false;
  const key = queryKeys.machineStatus(machineId);
  const prev = qc.getQueryData<MachineStatus>(key);
  if (
    prev &&
    prev.status === entry.status &&
    Math.round(prev.confidence * 100) === entry.confidencePct &&
    prev.queue === entry.queue &&
    prev.confirmedAt === entry.confirmedAt
  ) {
    return false;
  }
  qc.setQueryData<MachineStatus>(key, {
    ...(prev ?? { machineId, sources: [] }),
    machineId,
    status: entry.status,
    confidence: entry.confidencePct / 100,
    queue: entry.queue,
    ...(entry.confirmedAt ? { confirmedAt: entry.confirmedAt } : {}),
    computedAt: feed.generatedAt,
  } as MachineStatus);
  return true;
}

/**
 * Keeps one machine's status fresh from the status feed the map already polls (~45 s), so the
 * details view costs no extra requests when SSE is unavailable (change: no per-machine polling).
 */
function followFeed(qc: QueryClient, machineId: string): () => void {
  syncStatusFromFeed(qc, machineId, qc.getQueryData<StatusFeed>(statusFeedQuery.queryKey));
  return qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.query.queryKey[0] !== statusFeedQuery.queryKey[0]) return;
    if (syncStatusFromFeed(qc, machineId, e.query.state.data as StatusFeed | undefined)) {
      void qc.invalidateQueries({ queryKey: queryKeys.prediction(machineId) });
    }
  });
}

/**
 * Subscribes to `/v1/machines/{id}/events` with the native `EventSource` (cookie session,
 * `withCredentials`) while the details screen is visible. Each `status` event replaces the cached
 * machine status (spec machine-status "Live updates"). EventSource cannot send an Authorization
 * header, so in bearer mode — and after repeated stream errors — the status follows the polled
 * status feed instead of reconnecting or polling the machine every few seconds.
 */
export function useMachineEvents(machineId: string | undefined): LiveState {
  const qc = useQueryClient();
  const visible = useDocumentVisible();
  const [state, setState] = useState<LiveState>("connecting");

  useEffect(() => {
    if (!machineId || !visible) return;
    if (config.sessionMode === "bearer" || typeof EventSource === "undefined") {
      setState("polling");
      return followFeed(qc, machineId);
    }

    let es: EventSource | null = null;
    let cancelled = false;
    let errors = 0;
    let stopFollowing: (() => void) | null = null;
    /** Gives up on SSE: no browser auto-reconnect loop, the feed keeps the status fresh. */
    const fallBack = () => {
      es?.close();
      es = null;
      setState("polling");
      stopFollowing ??= followFeed(qc, machineId);
    };
    const apply = (e: MessageEvent<string>) => {
      const status = parseStatusEvent(e.data, machineId);
      if (!status) return;
      qc.setQueryData<MachineStatus>(queryKeys.machineStatus(machineId), status);
      // Prediction depends on the status (FULL → pEmptied); refresh it in the background.
      void qc.invalidateQueries({ queryKey: queryKeys.prediction(machineId) });
    };

    setState("connecting");
    void session
      .ensure()
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        es = new EventSource(machineEventsUrl(machineId), { withCredentials: true });
        es.addEventListener("open", () => {
          errors = 0;
          setState("live");
        });
        es.addEventListener("status", apply as EventListener);
        es.addEventListener("error", () => {
          errors += 1;
          if (es?.readyState === EventSource.CLOSED || errors >= SSE_MAX_ERRORS) fallBack();
          else setState("connecting");
        });
      });

    return () => {
      cancelled = true;
      es?.close();
      stopFollowing?.();
    };
  }, [machineId, visible, qc]);

  return state;
}
