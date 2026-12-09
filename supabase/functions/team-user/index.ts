// MONCLLÉRA "team-user" function: lets an Owner create a staff/owner login directly from the Back Office.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = /^https:\/\/(eclat-olive\.vercel\.app|maison-eclat-roan\.vercel\.app|maison-eclat-[a-z0-9-]+-o-studio-s-projects\.vercel\.app|eclat-[a-z0-9-]+-kazounlara27-9757\.vercel\.app)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const corsFor = (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.test(origin) ? origin : "https://eclat-olive.vercel.app",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
};
const json = (req: Request, b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsFor(req), "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsFor(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json(req, { error: "Sign in required" }, 401);
    const { data: { user }, error: uErr } = await db.auth.getUser(auth.slice(7));
    if (uErr || !user?.email) return json(req, { error: "Invalid session" }, 401);

    const { data: me } = await db.from("admins").select("role").eq("email", user.email.toLowerCase()).maybeSingle();
    if (!me || me.role === "staff") return json(req, { error: "Only owners can create team accounts" }, 403);

    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = body.role === "owner" ? "owner" : "staff";
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(req, { error: "Enter a valid email" }, 400);

    let created = false;
    if (password) {
      if (password.length < 8) return json(req, { error: "Password must be at least 8 characters" }, 400);
      const { error: cErr } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (cErr) {
        if (!/already|registered|exists/i.test(cErr.message || "")) return json(req, { error: cErr.message }, 400);
      } else {
        created = true;
      }
    }

    const { error: aErr } = await db.from("admins").upsert({ email, role });
    if (aErr) return json(req, { error: aErr.message }, 400);
    return json(req, { ok: true, email, role, created });
  } catch (e) {
    return json(req, { error: String(e) }, 500);
  }
});
