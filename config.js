/* Ruta360 team sync settings.
   Leave empty to run in local mode (data stays on each device).
   To turn on live team sync, paste your free Supabase project's URL and anon public key
   (Supabase dashboard → Project Settings → API). The anon key is meant to be public;
   your data is protected by the sign-in rules in supabase/schema.sql. */
window.RUTA_CONFIG = {
  supabaseUrl: "https://xttkdzrgjrnosiiboegk.supabase.co",
  supabaseAnonKey: "sb_publishable_9WvJFKdwowLpk6vnuYYrvg_5Jjduzc9",
  // Push notifications: public VAPID key (safe to share). The matching PRIVATE key goes only in Supabase Edge Function secrets.
  vapidPublicKey: "BMwIR8jz9CfzPAR8cuGYNvo-FsltAJauhXQD96wl8O2n7d3GoLRbTOdT_1LSdL8cMRSXA7qyW71dUA2BxA-DM1g"
};
