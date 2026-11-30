// Kelime Masters tetikleyici (Cloudflare Worker)
// Slack #wordle-raw'a yeni sonuç ya da "izinli:" mesajı düşünce GitHub'daki
// günlük kontrolü (early=1) hemen başlatır.
// Secrets: SLACK_SIGNING_SECRET, GITHUB_TOKEN
const RAW_CHANNEL = "C0CJJHLE3PW";
const DISPATCH = "https://api.github.com/repos/emresanc/wordle-boards/actions/workflows/daily.yml/dispatches";

async function validSlack(req, body, secret) {
  const ts = req.headers.get("x-slack-request-timestamp");
  const sig = req.headers.get("x-slack-signature") || "";
  if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v0:${ts}:${body}`));
  const hex = "v0=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === sig;
}

export default {
  async fetch(req, env, ctx) {
    if (req.method !== "POST") return new Response("ok");
    const body = await req.text();
    if (!(await validSlack(req, body, env.SLACK_SIGNING_SECRET))) return new Response("bad signature", { status: 401 });
    const data = JSON.parse(body);
    if (data.type === "url_verification") return new Response(data.challenge);
    if (req.headers.get("x-slack-retry-num")) return new Response("ok"); // tekrar denemeleri yok say
    const ev = data.event || {};
    const text = ev.text || (ev.attachments || []).map((a) => a.text || a.fallback || "").join(" ");
    if (data.type === "event_callback" && ev.type === "message" && ev.channel === RAW_CHANNEL && /^(WM1 |\s*izinli)/i.test(text || "")) {
      ctx.waitUntil(fetch(DISPATCH, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "kelime-masters-worker",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main", inputs: { early: "1" } }),
      }).then((r) => console.log("dispatch", r.status)));
    }
    return new Response("ok");
  },
};
