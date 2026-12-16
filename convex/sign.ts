const bytes = new TextEncoder();
async function key() {
  const secret = process.env.LOOP_SECRET;
  if (!secret || secret.length < 32) throw Error("Configure LOOP_SECRET");
  return crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function sign(scope: string, data: unknown) {
  const ts = Date.now(),
    payload = JSON.stringify(data);
  const raw = await crypto.subtle.sign(
    "HMAC",
    await key(),
    bytes.encode([scope, ts, payload].join(".")),
  );
  return {
    ts,
    payload,
    mac: Array.from(new Uint8Array(raw), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join(""),
  };
}
export async function verify(scope: string, input: unknown) {
  const { ts, payload, mac } = input as Awaited<ReturnType<typeof sign>>;
  if (
    !Number.isSafeInteger(ts) ||
    Math.abs(ts - Date.now()) > 300000 ||
    typeof payload !== "string" ||
    typeof mac !== "string" ||
    !/^[0-9a-f]{64}$/.test(mac)
  )
    throw Error("Invalid envelope");
  const ok = await crypto.subtle.verify(
    "HMAC",
    await key(),
    Uint8Array.from(mac.match(/../g)!, (b) => parseInt(b, 16)),
    bytes.encode([scope, ts, payload].join(".")),
  );
  if (!ok) throw Error("Invalid signature");
  return JSON.parse(payload);
}
