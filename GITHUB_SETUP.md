# Put Ruta360 live on GitHub, step by step

Use a computer (Mac or PC). GitHub's phone site can't upload folders. Once it's live, the app works on every phone.

## Before you start: public or private?
Free GitHub Pages only publishes **public** repositories, so anyone with the link could read the store sales numbers in `data/stores.js`.
- **OK with that?** Follow Option A (simplest).
- **Want it private?** Follow Option B. It's still free and still uses GitHub.

---

## Option A: GitHub Pages (public repo, about 10 minutes)

1. **Unzip** `Ruta360.zip`. You get a folder called `ruta360`.
2. Go to **github.com** and sign in (or create a free account).
3. Click **+** (top right), then **New repository**.
   - Repository name: `ruta360`
   - Choose **Public**
   - Leave "Add a README" **unchecked**
   - Click **Create repository**
4. On the empty repo page, click the **"uploading an existing file"** link.
5. Open the `ruta360` folder on your computer, **select everything inside it** (Cmd+A on Mac, Ctrl+A on PC), and drag it into the browser window.
   - Drag the files *inside* the folder, not the folder itself, so `index.html` ends up at the top level.
   - Wait until every file shows in the list (about 30 files across css, js, data, icons, vendor, supabase and src).
6. At the bottom, type a message like `First upload` and click **Commit changes**.
7. Go to **Settings** (top of the repo), then **Pages** (left menu).
   - Under "Build and deployment", set Source to **Deploy from a branch**
   - Branch: **main**, folder: **/ (root)**, then click **Save**
8. Wait 1–2 minutes and refresh the page. A box appears: **"Your site is live at `https://YOUR-NAME.github.io/ruta360/`"**. That's your app link.
9. Open the link. The first time, the app looks up every store address on OpenStreetMap (about 5 minutes). Leave the tab open until the progress bar finishes.

## Option B: private repo + Cloudflare Pages (free, about 15 minutes)

1. Do steps 1–6 above, but choose **Private** in step 3.
2. Go to **dash.cloudflare.com** and create a free account.
3. Go to **Workers & Pages → Create → Pages → Connect to Git**, sign in with GitHub, and pick the `ruta360` repo.
4. Framework preset: **None**. Build command: *(leave empty)*. Build output directory: `/`. Then click **Save and Deploy**.
5. You get a link like `https://ruta360.pages.dev`. Every time you change a file on GitHub, the site updates automatically.

---

## Turn on live team sync (so everyone sees visits instantly)

Until you do this, each phone keeps its own data.

1. Go to **supabase.com** and create a free account, then click **New project** (any name, pick a strong database password, region: West US).
2. Open the **SQL Editor** (left menu), click **New query**, open `supabase/schema.sql` from the folder, copy everything, paste it in, and click **Run**. It should say "Success".
3. Go to **Authentication → Sign In / Providers**: keep **Email** on and turn **off** "Allow new users to sign up" so only people you invite can get in.
4. Go to **Authentication → Users → Invite user** and add each rep's email.
5. Go to **Authentication → Email Templates → Magic Link** and add this line to the message: `Your code: {{ .Token }}`. Click Save.
6. Go to **Authentication → URL Configuration** and set **Site URL** to your app link from above.
7. Go to **Project Settings → API**. Copy the **Project URL** and the **anon public** key.
8. Back on GitHub, open `config.js`, click the **pencil** icon, and paste both values between the quotes:
   ```js
   window.RUTA_CONFIG = {
     supabaseUrl: "https://abcd1234.supabase.co",
     supabaseAnonKey: "eyJhbGciOi..."
   };
   ```
   Click **Commit changes**. The site updates in about a minute.
9. Each rep opens the app, taps **Team**, enters their email, and types the 6-digit code from the email. The pill at the top turns green and says **Live**.

## Install on phones
- **iPhone/iPad:** open the link in **Safari**, tap **Share → Add to Home Screen**.
- **Android:** open it in **Chrome**, tap **⋮ → Install app** (or "Add to Home screen").
- **Mac/PC:** in Chrome or Edge, click the **install icon** at the right end of the address bar.

## Updating later
- To change any file: open it on GitHub, click the pencil, edit, then **Commit changes**.
- To replace files with a new version: in the repo, click **Add file → Upload files**, drag the new files in, and commit. Files with the same name are replaced.
- After an update, a phone may keep showing the old version until the app is closed and reopened once.

## If something looks wrong
- **404 page:** `index.html` must be at the top level of the repo, not inside a `ruta360` subfolder. If it ended up in a subfolder, your link is `…/ruta360/ruta360/`. That works too, or you can move the files up a level.
- **Map is blank:** check your internet connection. The map tiles come from OpenStreetMap.
- **Some stores have no pin:** open **Team → Data quality → Address not found**, tap a store, then tap **Place pin** and tap its spot on the map.

---

**Español (rápido):** Descomprime el zip → en github.com crea un repositorio nuevo `ruta360` → "uploading an existing file" → arrastra todo lo que está *dentro* de la carpeta → Commit → Settings → Pages → Branch **main** / **root** → Save. En 1–2 minutos aparece tu enlace `https://TU-USUARIO.github.io/ruta360/`. Para sincronizar en vivo, sigue la sección de Supabase de arriba.
