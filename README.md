# Ruta360: El Cejas territory app

A free, open-source HTML app for the El Cejas San Joaquin County sales team. It works on iPhone, Android, iPad, Mac and PC, and you can install it to the home screen.

- **Map**: OpenStreetMap with a red heat layer showing where visits or re-ups are needed most. A gold **$** marks the top 20 spenders and an **eye** marks stores that need a check (tap one to see the task). A **green check** means the store was serviced and is confirmed. Six colored regions (North, Central and South Stockton, Lodi & North County, Manteca & South County, Tracy & West) each have a summary and a one-tap "Route this region" button.
- **Route**: a **Next Best Stop** card that recalculates after every visit, including your teammates' visits. Routes are optimized for the shortest drive (nearest-neighbor plus 2-opt). Google Maps links are split into legs of 10 stops, and you can copy the route, the addresses, or a CSV for Google My Maps.
- **15-day check-ins**: when a store is serviced it turns green. After 15 days (you can change this) it comes back with the task *"see how everything is going, ask if they need more product, and remind them to reach out to us with any issues."*
- **$$$ money-flow target**: each store shows how many more cases it needs to reach the High-tier pace (10+ cases every 13 weeks) and what that works out to per visit.
- **Offline backup map**: all of California (cities, highways, main roads) plus every street in the three counties, saved on each phone. It switches on by itself when signal drops, or tap the Offline map button.
- **Team chat** on the Team tab, live for everyone signed in (no extra database setup).
- **QuickBooks Desktop export** (Team tab, or "Analyze for QuickBooks" on Sales $): workers enter cases per product on each order; at month end the app checks everything (missing prices, orders without products, duplicate exports) and builds `Customers.csv` and `Items.csv` (first time, Excel Advanced Import), `Invoices-YYYY-MM.iif` (File > Utilities > Import > IIF Files) and an organized **Excel monthly report** for the bosses and the accountant. Prices are set once in Team > Prices (or pasted as a list) and sync to everyone.
- **Priority**, **Sales $** and **Team** tabs, plus a data-quality report. The app is in English and Spanish.

Data comes from the *El Cejas Sales Team Field Guides* for San Joaquin (268 locations), Stanislaus (184) and Sacramento (107) counties: Donaghy order report, 2026 weeks 1–47, 559 locations in all. Nothing was invented. Addresses that can't be found on the map are flagged so someone can place the pin by hand.

## 1. Put it online (free)

**Step-by-step guide with every click: see `GITHUB_SETUP.md`.**

> ⚠️ **Your sales numbers are inside `data/stores.js`.** GitHub Pages on a free account only works with **public** repositories, which means anyone could read that data. Choose one of these:
> - **Recommended:** a **private** GitHub repo deployed with **Cloudflare Pages** or **Netlify**. Both are free, work with private repos, and deploy every time you push.
> - GitHub Pages with a private repo (needs GitHub Pro or Team).
> - A public GitHub Pages repo, only if you're OK with the store numbers being public.

**Cloudflare Pages (private repo):**
1. Create a private repo on GitHub and upload every file in this folder (drag and drop works on github.com).
2. In Cloudflare, go to **Workers & Pages → Create → Pages → Connect to Git** and pick the repo.
3. Leave the build command empty and set the output directory to `/`. Then deploy. You get a link like `https://ruta360.pages.dev`.

**GitHub Pages:** add `.github/workflows/deploy.yml` and set **Settings → Pages → Source → GitHub Actions**. The workflow pre-locates every store and builds the offline map (see GITHUB_SETUP.md).

The first time the app opens, it looks up every address on OpenStreetMap at 1 per second (about 5 minutes for 268 stores). The results are saved, and with team sync turned on they're shared, so this only happens once for the whole team.

## 2. Turn on live team sync (free, about 5 minutes)

Without sync, each device keeps its own data. With sync, visits, notes, pins and prices update live on every phone.

1. Create a free project at **supabase.com**. Supabase is open source (Postgres).
2. Go to **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**.
3. Go to **Authentication → Sign In / Providers**, turn **off** "Allow new users to sign up", and keep Email turned on.
4. Go to **Authentication → Users → Invite user** and invite each rep's email.
5. Go to **Authentication → Email Templates → Magic Link** and add `{{ .Token }}` to the message. That way reps can type a 6-digit code, which works best in the installed iPhone app.
6. Go to **Authentication → URL Configuration** and set the Site URL to your app link.
7. Go to **Project Settings → API**, copy the **Project URL** and the **anon public** key into `config.js`, and push. (You can also paste them into the app under **Team → Team sync**.)

Each rep opens the app, goes to **Team**, enters their email, and types in the code. The pill at the top shows **Live** and how many teammates are online.

## 3. Install on phones
- **iPhone/iPad:** open the link in Safari, tap **Share → Add to Home Screen**.
- **Android:** open it in Chrome, tap **⋮ → Install app**.
- **Mac/PC:** in Chrome or Edge, click the install icon in the address bar.

## Updating the sales data
Re-run the scripts in `/src` on a new guide PDF (`parse2.py`, then `build_data.py`), which rebuilds `data/stores.js`. Store IDs come from name + address, so visit history carries over.

## Open-source stack
Leaflet 1.9.4 · leaflet.heat · protomaps-leaflet + PMTiles offline map (OpenStreetMap data) · OpenStreetMap tiles online fallback · Esri satellite · Nominatim + Photon geocoding · supabase-js 2 · vanilla HTML/CSS/JS with no build step. MIT license.

---
**Español (resumen):** Sube la carpeta a un repo **privado** de GitHub y publícalo gratis con Cloudflare Pages o Netlify. Para sincronizar en vivo, crea un proyecto gratis en Supabase, pega `supabase/schema.sql` en el SQL Editor, invita a cada vendedor y copia la URL y la clave *anon* en `config.js`. En iPhone: Safari → Compartir → Agregar a inicio.

## Sound effects
The app's sounds are real, professionally designed UI sounds from **SND** (https://snd.dev/), a free UI sound library by Dentsu's Customer Experience Creative Center, made with human sound designers. SND's sounds are free for commercial and non-commercial use; copyright stays with the credited designers.

| App sound | SND kit | Sound | Designer |
|---|---|---|---|
| Teammate chat (`sounds/chat.mp3`) | SND01 "sine" | notification | Yasuhiro Tsuchiya |
| Jesse's messages (`chat-boss.mp3`) | SND02 "piano" | notification | Ayako Taniguchi |
| Genesis's messages (`chat-bossb.mp3`) | SND03 "industrial" | notification | INDUSTRIAL JP |
| Juan's messages (`chat-dev.mp3`) | SND03 "industrial" | transition_up | INDUSTRIAL JP |
| Completed visit (`complete.mp3`) | SND02 "piano" | celebration | Ayako Taniguchi |
| Teammate completed a visit (`team-complete.mp3`) | SND01 "sine" | celebration | Yasuhiro Tsuchiya |
| Boss alerts (`alert.mp3`) | SND02 "piano" | caution | Ayako Taniguchi |

The clips were cut from SND's audio sprites (snd-lib v1.2.4 on npm), faded and volume-matched. If a file is missing, the app falls back to a built-in Web Audio sound. To swap a sound, replace the MP3 with the same name.
