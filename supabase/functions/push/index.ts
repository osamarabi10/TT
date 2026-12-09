// MONCLLÉRA "push" function: sends a phone notification to every admin device when an online order arrives.
// Called by a database trigger (header x-eclat-secret) and by the admin page ("send test alert").
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const ALLOWED_ORIGINS = /^https:\/\/(eclat-olive\.vercel\.app|maison-eclat-roan\.vercel\.app|maison-eclat-[a-z0-9-]+-o-studio-s-projects\.vercel\.app|eclat-[a-z0-9-]+-kazounlara27-9757\.vercel\.app)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const corsFor = (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.test(origin) ? origin : "https://eclat-olive.vercel.app",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-eclat-secret",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
};
const json = (req: Request, b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsFor(req), "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// The signing keys are created once, on first use, and kept in a table nobody else can read.
async function keys() {
  const read = async () => (await db.from("push_keys").select("*").eq("id", 1).maybeSingle()).data;
  let k = await read();
  if (!k) { await db.from("push_keys").insert({ id: 1 }); k = await read(); }
  if (!k!.vapid_public) {
    const v = webpush.generateVAPIDKeys();
    await db.from("push_keys").update({ vapid_public: v.publicKey, vapid_private: v.privateKey }).eq("id", 1).is("vapid_public", null);
    k = await read();
  }
  return k!;
}

async function send(sub: { endpoint: string; p256dh: string; auth: string }, payload: string) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      { TTL: 3600, urgency: "high" },
    );
    return "sent";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) {
      await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      return "gone";
    }
    return "failed";
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsFor(req) });
  try {
    const k = await keys();
    if (req.method === "GET") return json(req, { key: k.vapid_public }); // public key only
    if (req.method !== "POST") return json(req, { error: "method not allowed" }, 405);
    webpush.setVapidDetails("https://eclat-olive.vercel.app", k.vapid_public!, k.vapid_private!);
    const body = await req.json().catch(() => ({}));

    // 1) "Send test alert" from the admin page: must be a signed-in admin, goes to that one device only
    const auth = req.headers.get("authorization") ?? "";
    if (body.test && auth.startsWith("Bearer ")) {
      const { data: u } = await db.auth.getUser(auth.slice(7));
      const email = u?.user?.email;
      if (!email) return json(req, { error: "not signed in" }, 401);
      const { data: adm } = await db.from("admins").select("email").ilike("email", email).maybeSingle();
      if (!adm) return json(req, { error: "not an admin" }, 403);
      const { data: sub } = await db.from("push_subscriptions").select("*").eq("endpoint", String(body.endpoint ?? "")).maybeSingle();
      if (!sub) return json(req, { error: "this device is not registered" }, 404);
      const r = await send(sub, JSON.stringify({ title: "✅ MONCLLÉRA alerts are on", body: "You will get a notification like this for every new online order.", url: "/admin.html#orders", tag: "eclat-test" }));
      return json(req, { result: r });
    }

    // 2) new order from the database trigger: must carry the private secret
    if (req.headers.get("x-eclat-secret") !== k.hook_secret) return json(req, { error: "forbidden" }, 403);
    const money = Number(body.total);
    const text = `#${body.id ?? ""}${isFinite(money) ? " · $" + money : ""}${body.zone ? " · " + body.zone : ""}`;
    const { data: subs } = await db.from("push_subscriptions").select("*");
    const payload = JSON.stringify({ title: "🛍️ New MONCLLÉRA order", body: text, url: "/admin.html#orders", tag: "eclat-order-" + (body.id ?? Date.now()) });
    const results = await Promise.all((subs ?? []).map((s) => send(s, payload)));
    return json(req, { sent: results.filter((r) => r === "sent").length, gone: results.filter((r) => r === "gone").length, failed: results.filter((r) => r === "failed").length });
  } catch (e) {
    return json(req, { error: String(e) }, 500);
  }
});
