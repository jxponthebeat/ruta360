// Ruta360 push notifier: a Supabase Edge Function (Deno).
// A Database Webhook calls this on every INSERT/UPDATE of public.ruta_store_meta.
// It sends Web Push alerts to subscribed phones for: team chat (everyone), and for the bosses + dev:
// owner "not sure" visits, visit ratings of 3 stars or less, mistake reports and visits that failed the GPS check.
//
// Secrets (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com),
// ADMIN_EMAILS (comma separated). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com", Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);
const ADMINS = (Deno.env.get("ADMIN_EMAILS") || "jesse@cejasmicheladas.com,genesis@cejasmicheladas.com,eztv209@gmail.com")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

type Msg = { title: string; body: string; url: string; tag?: string };
const T = {
  en: {
    chat: (n: string) => `Team chat · ${n}`,
    unsure: (r: string, s: string) => `${r}: owner not sure at ${s}`, unsureB: "Open Admin to call or go in person.",
    low: (n: number, r: string, s: string) => `${n}★ visit from ${r} at ${s}`,
    mistake: (r: string) => `${r} reported a mistake`,
    gps: (r: string, s: string) => `Location not verified: ${r} at ${s}`, gpsB: "Approve or reject it in Admin.",
  },
  es: {
    chat: (n: string) => `Chat del equipo · ${n}`,
    unsure: (r: string, s: string) => `${r}: dueño no seguro en ${s}`, unsureB: "Abre Admin para llamar o ir en persona.",
    low: (n: number, r: string, s: string) => `Visita de ${n}★ de ${r} en ${s}`,
    mistake: (r: string) => `${r} reportó un error`,
    gps: (r: string, s: string) => `Ubicación sin verificar: ${r} en ${s}`, gpsB: "Apruébala o recházala en Admin.",
  },
};

Deno.serve(async (req) => {
  try {
    const p = await req.json();
    const rec = p.record || {}, old = p.old_record || {};
    const id: string = rec.store_id || "", d = rec.data || {}, od = old.data || {};
    if (p.table !== "ruta_store_meta" || id.startsWith("push:") || id.startsWith("presence:") || d.deleted) return new Response("skip");

    const subs = await db.from("ruta_store_meta").select("store_id,data").like("store_id", "push:%");
    const all = (subs.data || []).map((r) => ({ key: r.store_id as string, ...(r.data as Record<string, unknown>) })).filter((x: any) => x.push && x.sub);
    const isAdmin = (x: any) => ADMINS.includes(String(x.email || "").toLowerCase());
    const jobs: { to: any[]; msg: (lang: "en" | "es") => Msg }[] = [];
    const isNew = p.type === "INSERT" || !old.store_id;

    if (id.startsWith("chat:") && isNew && d.chat && d.body) {
      jobs.push({ to: all.filter((x: any) => x.id !== d.rep_id), msg: (l) => ({ title: T[l].chat(d.rep || "?"), body: String(d.body).slice(0, 140), url: "./#team", tag: "chat" }) });
    }
    if (id.startsWith("order:")) {
      const admins = all.filter((x: any) => isAdmin(x) && x.id !== d.rep_id), s = d.sn || "", r = d.rep || "?";
      if (d.mistake?.status === "pending" && od.mistake?.status !== "pending") jobs.push({ to: all.filter((x: any) => isAdmin(x) && x.id !== d.mistake.id), msg: (l) => ({ title: T[l].mistake(d.mistake.by || r), body: `${s}: “${String(d.mistake.reason || "").slice(0, 120)}”`, url: "./#admin", tag: "mk-" + id }) });
      // one alert per visit: not sure > low rating > location not verified
      if (d.kind === "unsure" && isNew) jobs.push({ to: admins, msg: (l) => ({ title: T[l].unsure(r, s), body: d.reasons?.length ? d.reasons.join(", ") : T[l].unsureB, url: "./#admin", tag: "unsure-" + id }) });
      else if (d.rating && d.rating <= 3 && !od.rating) jobs.push({ to: admins, msg: (l) => ({ title: T[l].low(d.rating, r, s), body: d.fb ? `“${String(d.fb).slice(0, 120)}”` : s, url: "./#admin", tag: "fb-" + id }) });
      else if (d.gps && d.gps.ok === false && !od.gps) jobs.push({ to: admins, msg: (l) => ({ title: T[l].gps(r, s), body: T[l].gpsB, url: "./#admin", tag: "gps-" + id }) });
    }

    let sent = 0;
    for (const j of jobs) for (const x of j.to as any[]) {
      const lang = x.lang === "es" ? "es" : "en";
      if (Deno.env.get("PUSH_DRY_RUN")) { console.log("DRY", x.name, JSON.stringify(j.msg(lang))); sent++; continue; }
      try { await webpush.sendNotification(x.sub, JSON.stringify(j.msg(lang)), { TTL: 3600 }); sent++; }
      catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("ruta_store_meta").delete().eq("store_id", x.key); else console.warn("push", e?.statusCode, e?.body); }
    }
    return new Response(JSON.stringify({ ok: true, sent }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
