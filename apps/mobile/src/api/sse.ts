import { MachineStatusSchema, type MachineStatus } from "@bottlemap/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import EventSource from "react-native-sse";
import { config } from "../config";
import { getToken } from "./client";
import { queryKeys } from "./queries";

export type LiveState = "connecting" | "live" | "offline";

/**
 * Subscribes to `/v1/machines/{id}/events` while the details screen is mounted and the app
 * is in the foreground. Each `status` event replaces the cached machine status, so the screen
 * updates within seconds without a manual refresh (spec machine-status "Live updates").
 */
export function useMachineEvents(machineId: string | undefined): LiveState {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveState>("connecting");
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!machineId || !active) return;
    let es: EventSource<"status"> | null = null;
    let cancelled = false;

    const apply = (raw: string | null) => {
      if (!raw) return;
      try {
        const parsed = MachineStatusSchema.safeParse(JSON.parse(raw));
        if (parsed.success && parsed.data.machineId === machineId) {
          qc.setQueryData<MachineStatus>(queryKeys.machineStatus(machineId), parsed.data);
          // Prediction depends on the status (FULL → pEmptied), refresh it in the background.
          void qc.invalidateQueries({ queryKey: queryKeys.prediction(machineId) });
        }
      } catch {
        // Ignore malformed frames; the next event or poll will correct the state.
      }
    };

    setState("connecting");
    void getToken().then((token) => {
      if (cancelled) return;
      es = new EventSource<"status">(`${config.apiUrl}/v1/machines/${encodeURIComponent(machineId)}/events`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
        pollingInterval: 5000,
      });
      es.addEventListener("open", () => setState("live"));
      es.addEventListener("status", (e) => apply(e.data));
      es.addEventListener("message", (e) => apply(e.data));
      es.addEventListener("error", () => setState("offline"));
    });

    return () => {
      cancelled = true;
      es?.removeAllEventListeners();
      es?.close();
    };
  }, [machineId, active, qc]);

  return state;
}
