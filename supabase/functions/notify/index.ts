// Ruta360 push notifier (Supabase Edge Function, Deno).
// Called by a Database Webhook on INSERT/UPDATE of public.ruta_store_meta.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const ADMINS = (Deno.env.get("ADMIN_EMAILS") ||
  "jesse@cejasmicheladas.com,genesis@cejasmicheladas.com,eztv209@gmail.com")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

type Msg = { title: string; body: string; url: string; tag?: string };
type Lang = "en" | "es";

const T = {
  en: {
    chat: (n: string) => `Team chat · ${n}`,
    unsure: (r: string, s: string) => `${r}: owner not sure at ${s}`,
    unsureB: "Open Admin to call or go in person.",
    low: (n: number, r: string, s: string) => `${n}★ visit from ${r} at ${s}`,
    mistake: (r: string) => `${r} reported a mistake`,
    gps: (r: string, s: string) => `Location not verified: ${r} at ${s}`,
    gpsB: "Approve or reject it in Admin.",
  },
  es: {
    chat: (n: string) => `Chat del equipo · ${n}`,
    unsure: (r: string, s: string) => `${r}: dueño no seguro en ${s}`,
    unsureB: "Abre Admin para llamar o ir en persona.",
    low: (n: number, r: string, s: string) => `Visita de ${n}★ de ${r} en ${s}`,
    mistake: (r: string) => `${r} reportó un error`,
    gps: (r: string, s: string) => `Ubicación sin verificar: ${r} en ${s}`,
    gpsB: "Apruébala o recházala en Admin.",
  },
};

Deno.serve(async (req) => {
  try {
    const p = await req.json();
    const rec = p.record || {};
    const old = p.old_record || {};
    const id: string = rec.store_id || "";
    const d = rec.data || {};
    const od = old.data || {};

    if (p.table !== "ruta_store_meta") return new Response("skip");
    if (id.startsWith("push:") || id.startsWith("presence:")) return new Response("skip");
    if (d.deleted) return new Response("skip");

    const subs = await db
      .from("ruta_store_meta")
      .select("store_id,data")
      .like("store_id", "push:%");

    // deno-lint-ignore no-explicit-any
    const all: any[] = (subs.data || [])
      .map((r) => ({ key: r.store_id, ...(r.data as Record<string, unknown>) }))
      // deno-lint-ignore no-explicit-any
      .filter((x: any) => x.push && x.sub);

    // deno-lint-ignore no-explicit-any
    const isAdmin = (x: any) => ADMINS.includes(String(x.email || "").toLowerCase());
    // deno-lint-ignore no-explicit-any
    const jobs: { to: any[]; msg: (l: Lang) => Msg }[] = [];
    const isNew = p.type === "INSERT" || !old.store_id;

    // team chat: everyone except the sender
    if (id.startsWith("chat:") && isNew && d.chat && d.body) {
      jobs.push({
        to: all.filter((x) => x.id !== d.rep_id),
        msg: (l) => ({
          title: T[l].chat(d.rep || "?"),
          body: String(d.body).slice(0, 140),
          url: "./#team",
          tag: "chat",
        }),
      });
    }

    // visits: bosses + dev only
    if (id.startsWith("order:")) {
      const admins = all.filter((x) => isAdmin(x) && x.id !== d.rep_id);
      const s = d.sn || "";
      const r = d.rep || "?";
      const mk = d.mistake || {};
      const oldMk = od.mistake || {};

      if (mk.status === "pending" && oldMk.status !== "pending") {
        jobs.push({
          to: all.filter((x) => isAdmin(x) && x.id !== mk.id),
          msg: (l) => ({
            title: T[l].mistake(mk.by || r),
            body: `${s}: "${String(mk.reason || "").slice(0, 120)}"`,
            url: "./#admin",
            tag: "mk-" + id,
          }),
        });
      }

      // one alert per visit: not sure > low rating > location not verified
      if (d.kind === "unsure" && isNew) {
        jobs.push({
          to: admins,
          msg: (l) => ({
            title: T[l].unsure(r, s),
            body: d.reasons && d.reasons.length ? d.reasons.join(", ") : T[l].unsureB,
            url: "./#admin",
            tag: "unsure-" + id,
          }),
        });
      } else if (d.rating && d.rating <= 3 && !od.rating) {
        jobs.push({
          to: admins,
          msg: (l) => ({
            title: T[l].low(d.rating, r, s),
            body: d.fb ? `"${String(d.fb).slice(0, 120)}"` : s,
            url: "./#admin",
            tag: "fb-" + id,
          }),
        });
      } else if (d.gps && d.gps.ok === false && !od.gps) {
        jobs.push({
          to: admins,
          msg: (l) => ({
            title: T[l].gps(r, s),
            body: T[l].gpsB,
            url: "./#admin",
            tag: "gps-" + id,
          }),
        });
      }
    }

    let sent = 0;
    for (const j of jobs) {
      for (const x of j.to) {
        const lang: Lang = x.lang === "es" ? "es" : "en";
        if (Deno.env.get("PUSH_DRY_RUN")) {
          console.log("DRY", x.name, JSON.stringify(j.msg(lang)));
          sent++;
          continue;
        }
        try {
          await webpush.sendNotification(x.sub, JSON.stringify(j.msg(lang)), { TTL: 3600 });
          sent++;
        } catch (e) {
          // deno-lint-ignore no-explicit-any
          const err = e as any;
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await db.from("ruta_store_meta").delete().eq("store_id", x.key);
          } else {
            console.warn("push failed", err?.statusCode, err?.body);
          }
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent }), {
      headers: { "content-type": "application/json" },
    });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
