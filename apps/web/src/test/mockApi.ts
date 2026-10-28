import { vi } from "vitest";

export type MockRoute = {
  method: string;
  path: RegExp;
  respond: (req: Request) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
};

export type MockCall = { method: string; path: string; auth: string | null; body: unknown };

/** Stubs global fetch with a tiny router; returns the list of recorded calls. */
export function mockApi(routes: MockRoute[]): MockCall[] {
  const calls: MockCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      const text = req.method === "GET" || req.method === "DELETE" ? "" : await req.text();
      calls.push({
        method: req.method,
        path: url.pathname,
        auth: req.headers.get("Authorization"),
        body: text ? JSON.parse(text) : undefined,
      });
      const route = routes.find((r) => r.method === req.method && r.path.test(url.pathname));
      if (!route) return new Response(null, { status: 404 });
      const { status, body } = await route.respond(req);
      return body === undefined
        ? new Response(null, { status })
        : new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": status >= 400 ? "application/problem+json" : "application/json" },
          });
    }),
  );
  return calls;
}
