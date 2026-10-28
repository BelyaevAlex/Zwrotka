/**
 * Webhook signature scheme documented in the developer portal.
 * Keep in sync with the webhook sender (tasks.md 12.4): HMAC-SHA256 over `${timestamp}.${rawBody}`,
 * sent as `X-BottleMap-Signature: t=<unix seconds>,v1=<hex digest>`.
 */
export const SIGNATURE_HEADER = "X-BottleMap-Signature";
export const SIGNATURE_TOLERANCE_S = 300;

export const VERIFY_NODE_EXAMPLE = `import { createHmac, timingSafeEqual } from "node:crypto";

// header: "t=1761660000,v1=5f2b…"  (${SIGNATURE_HEADER})
export function verifyBottleMapSignature(rawBody, header, secret, toleranceSec = ${SIGNATURE_TOLERANCE_S}) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2)));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;

  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest();
  const received = Buffer.from(parts.v1 ?? "", "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

// Express: use the raw body, not the parsed JSON.
app.post("/bottlemap", express.raw({ type: "application/json" }), (req, res) => {
  const ok = verifyBottleMapSignature(req.body.toString("utf8"), req.get("${SIGNATURE_HEADER}") ?? "", process.env.BM_WEBHOOK_SECRET);
  if (!ok) return res.sendStatus(401);
  const event = JSON.parse(req.body); // { id, type: "machine.status_changed", createdAt, data }
  res.sendStatus(204); // answer 2xx quickly; process asynchronously
});`;

export const VERIFY_PYTHON_EXAMPLE = `import hashlib, hmac, time

def verify(raw_body: bytes, header: str, secret: str, tolerance: int = ${SIGNATURE_TOLERANCE_S}) -> bool:
    parts = dict(p.strip().split("=", 1) for p in header.split(","))
    t = int(parts.get("t", "0"))
    if abs(time.time() - t) > tolerance:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))`;
