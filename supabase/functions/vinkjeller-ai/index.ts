// Tar imot spørsmål fra Vinkjelleren, sjekker at brukeren har tilgang, og spør Claude.
// API-nøkkelen ligger som hemmelighet i Supabase og sendes aldri til nettleseren.
const ORIGIN = "https://carlanskjong.github.io";
const MODEL = "claude-sonnet-5-6";
const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const svar = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return svar(405, { code: "bad_request" });
  const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!auth.startsWith("Bearer ") || !apikey) return svar(401, { code: "session_expired" });

  let b: any;
  try { b = await req.json(); } catch { return svar(400, { code: "bad_request" }); }
  const ping = b?.ping === true, prompt = b?.prompt, images = b?.images ?? [];
  if (!ping) {
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 60000 || !Array.isArray(images) || images.length > 8)
      return svar(400, { code: "bad_request" });
    for (const i of images)
      if (!["image/jpeg", "image/png", "image/webp"].includes(i?.type) || typeof i?.data !== "string" || i.data.length > 3_000_000)
        return svar(400, { code: "image_rejected" });
  }
  const key = Deno.env.get("VINKJELLER_CLAUDE_KEY");

  // Databasen avgjør om brukeren har tilgang, og teller spørsmålet.
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/vinkjeller_ai", {
    method: "POST",
    headers: { Authorization: auth, apikey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_tell: !ping && !!key }),
  });
  if (r.status === 401) return svar(401, { code: "session_expired" });
  if (!r.ok) return svar(403, { code: "not_granted" });
  const igjen = await r.json();
  if (ping) return svar(200, { klar: !!key, igjen });
  if (!key) return svar(503, { code: "sampling_disabled" });
  if (igjen < 0) return svar(429, { code: "rate_limited" });

  try {
    const a = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 6000,
        output_config: { effort: "low" },
        messages: [{
          role: "user",
          content: [
            ...images.map((i: any) => ({ type: "image", source: { type: "base64", media_type: i.type, data: i.data } })),
            { type: "text", text: prompt },
          ],
        }],
      }),
      signal: AbortSignal.timeout(90000),
    });
    const j = await a.json();
    if (!a.ok) {
      console.error("Claude", a.status, j?.error?.type, j?.error?.message);
      const saldo = /credit balance/i.test(j?.error?.message ?? "");
      return svar(502, { code: a.status === 401 || a.status === 403 ? "bad_key" : saldo ? "no_credit" : a.status === 429 || a.status === 529 ? "busy" : "failed" });
    }
    const text = (j.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
    if (!text) { console.error("Tomt svar", j.stop_reason); return svar(502, { code: "failed" }); }
    return svar(200, { text });
  } catch (e) {
    console.error("Claude", String(e));
    return svar(502, { code: "failed" });
  }
});
