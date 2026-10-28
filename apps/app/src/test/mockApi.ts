import { vi } from "vitest";

export type Handler = (req: Request) => unknown | Response | Promise<unknown | Response>;

export interface RecordedRequest {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
  credentials: RequestCredentials;
}

/**
 * Stubs global fetch with a tiny router keyed by "METHOD /path". Handlers return a JSON body or a
 * Response. `/v1/auth/device` is answered by default. Unmatched requests get 404.
 */
export function mockApi(routes: Record<string, Handler>) {
  const calls: RecordedRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url);
    const text = req.method === "GET" || req.method === "HEAD" ? "" : await req.clone().text();
    calls.push({
      method: req.method,
      path: url.pathname,
      headers: req.headers,
      body: text ? JSON.parse(text) : undefined,
      credentials: req.credentials,
    });
    const key = `${req.method} ${url.pathname}`;
    const handler =
      routes[key] ?? (key === "POST /v1/auth/device" ? () => ({ token: "tok", userId: "u1" }) : undefined);
    if (!handler) return json({ code: "NOT_FOUND", title: "Not found" }, 404);
    const out = await handler(req);
    if (out instanceof Response) return out;
    if (out === undefined) return new Response(null, { status: 204 });
    return json(out);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}
