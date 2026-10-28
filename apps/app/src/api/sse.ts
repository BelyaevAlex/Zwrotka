import { MachineStatusSchema, type MachineStatus } from "@bottlemap/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { config } from "../config";
import { useDocumentVisible } from "../hooks/useDocumentVisible";
import { session } from "./session.default";
import { queryKeys } from "./queries";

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

/**
 * Subscribes to `/v1/machines/{id}/events` with the native `EventSource` (cookie session,
 * `withCredentials`) while the details screen is visible. Each `status` event replaces the cached
 * machine status (spec machine-status "Live updates"). EventSource cannot send an Authorization
 * header, so in bearer mode the status query is polled instead.
 */
export function useMachineEvents(machineId: string | undefined): LiveState {
  const qc = useQueryClient();
  const visible = useDocumentVisible();
  const [state, setState] = useState<LiveState>("connecting");

  useEffect(() => {
    if (!machineId || !visible) return;
    if (config.sessionMode === "bearer" || typeof EventSource === "undefined") {
      setState("polling");
      const t = setInterval(
        () => void qc.invalidateQueries({ queryKey: queryKeys.machineStatus(machineId) }),
        20_000,
      );
      return () => clearInterval(t);
    }

    let es: EventSource | null = null;
    let cancelled = false;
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
        es.addEventListener("open", () => setState("live"));
        es.addEventListener("status", apply as EventListener);
        es.addEventListener("error", () =>
          setState(es?.readyState === EventSource.CLOSED ? "offline" : "connecting"),
        );
      });

    return () => {
      cancelled = true;
      es?.close();
    };
  }, [machineId, visible, qc]);

  return state;
}
