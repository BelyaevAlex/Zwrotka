import type { MachineStatus } from "@bottlemap/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { STATUS_KEYS } from "./store";

type Listener = (status: MachineStatus) => void;

/**
 * Fan-out of `status:live:*` pub/sub messages to SSE connections (design D10). One subscriber
 * connection per process; channels are subscribed while at least one client listens.
 */
export class LiveHub {
  private sub: Redis | undefined;
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(private readonly redis: Redis) {}

  private connection(): Redis {
    if (!this.sub) {
      this.sub = this.redis.duplicate();
      this.sub.on("message", (channel: string, message: string) => {
        const set = this.listeners.get(channel);
        if (!set) return;
        const status = JSON.parse(message) as MachineStatus;
        for (const fn of set) fn(status);
      });
    }
    return this.sub;
  }

  /** Subscribes `fn` to the given machines; resolves to an unsubscribe function. */
  async subscribe(machineIds: string[], fn: Listener): Promise<() => Promise<void>> {
    const sub = this.connection();
    const channels = [...new Set(machineIds)].map(STATUS_KEYS.live);
    const fresh: string[] = [];
    for (const ch of channels) {
      let set = this.listeners.get(ch);
      if (!set) {
        set = new Set();
        this.listeners.set(ch, set);
        fresh.push(ch);
      }
      set.add(fn);
    }
    if (fresh.length > 0) await sub.subscribe(...fresh);
    return async () => {
      const idle: string[] = [];
      for (const ch of channels) {
        const set = this.listeners.get(ch);
        set?.delete(fn);
        if (set && set.size === 0) {
          this.listeners.delete(ch);
          idle.push(ch);
        }
      }
      if (idle.length > 0) await sub.unsubscribe(...idle).catch(() => {});
    };
  }

  get channelCount(): number {
    return this.listeners.size;
  }

  close(): void {
    this.sub?.disconnect();
    this.sub = undefined;
    this.listeners.clear();
  }
}

export const HEARTBEAT_MS = 25_000;

/**
 * Opens a `text/event-stream` response: sends the current statuses, then every change of the given
 * machines as `event: status`, with a comment heartbeat so proxies keep the connection open.
 */
export async function streamStatuses(
  request: FastifyRequest,
  reply: FastifyReply,
  hub: LiveHub,
  machineIds: string[],
  initial: MachineStatus[],
  shape: (s: MachineStatus) => MachineStatus,
): Promise<void> {
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    ...(reply.getHeaders() as Record<string, string>),
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  const send = (s: MachineStatus) =>
    raw.write(`event: status\nid: ${s.machineId}:${s.computedAt}\ndata: ${JSON.stringify(shape(s))}\n\n`);
  raw.write("retry: 3000\n\n");
  for (const s of initial) send(s);
  const unsubscribe = await hub.subscribe(machineIds, send);
  const ping = setInterval(() => raw.write(": ping\n\n"), HEARTBEAT_MS);
  ping.unref();
  request.raw.once("close", () => {
    clearInterval(ping);
    void unsubscribe();
  });
}
