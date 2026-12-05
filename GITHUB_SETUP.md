# Put Ruta360 live on GitHub, step by step

Use a computer (Mac or PC). Once it's live, the app works on every phone.

**Already done for you:** your Supabase project URL and publishable key are in `config.js`, so team sync is wired up.

**What the build does for you:** every time you upload, GitHub runs an automatic step that:
- looks up all 559 store addresses in advance (US Census + OpenStreetMap), so pins show up instantly, and
- builds the **offline backup map** (OpenStreetMap data): all of California at city and highway level, plus every street in San Joaquin, Stanislaus and Sacramento. Each phone saves it so the map works with no signal.

---

## Before you start: public or private?
Free GitHub Pages only works with **public** repositories, so anyone with the link could read the store sales numbers. If that's fine, use the steps below. To keep it private, see "Private option" at the end.

## 1. Create the repository
1. Unzip **Ruta360.zip**. You'll get a folder called `ruta360`.
2. On **github.com**, click **+** (top right) → **New repository**.
3. Name it `ruta360`, choose **Public**, leave "Add a README" **unchecked**, then click **Create repository**.

## 2. Upload the files
1. Click the link **"uploading an existing file"**.
2. Open the `ruta360` folder, select **everything inside it** (Ctrl+A or Cmd+A), and drag it into the browser. Drag the contents, not the folder itself.
3. Wait until all the files are listed, then click **Commit changes**.

> The folder named `.github` starts with a dot, so Mac and Windows often hide it and it won't upload. Step 3 creates it by hand.

## 3. Add the automatic build file
1. In your repo, click **Add file → Create new file**.
2. In the name box, type exactly: `.github/workflows/deploy.yml` (GitHub creates the folders as you type the `/`).
3. On your computer, open `ruta360/.github/workflows/deploy.yml` in Notepad or TextEdit, copy everything, and paste it into the big box.
   - Can't see the `.github` folder? On a Mac, press **Cmd+Shift+.** in Finder. On Windows, File Explorer → **View → Show → Hidden items**.
4. Click **Commit changes**.

## 4. Turn on GitHub Pages
1. Go to **Settings** (top of the repo) → **Pages** (left menu).
2. Under "Build and deployment", set **Source** to **GitHub Actions**. (Not "Deploy from a branch".)
3. Click the **Actions** tab at the top. You'll see "Deploy Ruta360" running. The first run takes about **5–10 minutes** while it locates the stores and builds the offline map.
   - Nothing running? Click **Deploy Ruta360** on the left → **Run workflow** → **Run workflow**.
4. When it shows a green ✓, go back to **Settings → Pages**. Your link is at the top: **`https://YOUR-NAME.github.io/ruta360/`**

## 5. Supabase sign-in settings (2 minutes)
In Supabase, click **Authentication** in the left menu:
1. **Sign In / Providers:** keep **Email** on and turn **off** "Allow new users to sign up".
2. **Users → Invite user:** invite **your own email** and each rep's email.
3. **Email Templates → Magic Link:** add this line to the message, then click **Save**: `Your code: {{ .Token }}`
4. **URL Configuration:** set **Site URL** to your GitHub link from step 4.

## 6. Sign in and install
1. Open your link, tap **Team**, enter your email, tap **Email me a code**, and type the 6-digit code. The pill at the top turns green and says **Live**.
2. **iPhone/iPad:** open the link in **Safari** → **Share** → **Add to Home Screen**.
   **Android:** open it in **Chrome** → **⋮** → **Install app**.
   **Mac/PC:** in Chrome or Edge, click the **install icon** in the address bar.
3. Open the app once on Wi-Fi. It saves the offline map to the phone. **Team → Preferences → Offline map** tells you when it's saved.

---

## Updating later
- Edit a file on GitHub (pencil icon) → **Commit changes**. The site rebuilds by itself in a few minutes; watch the **Actions** tab.
- The offline map refreshes on the 1st of every month.
- Phones pick up a new version the next time the app is closed and reopened.

## If something looks wrong
- **404 page:** check that `index.html` is at the top level of the repo (not inside a `ruta360` subfolder), and that Pages Source is **GitHub Actions**.
- **Action failed (red ✗):** open it to see which step failed. Map and store-lookup failures don't stop the site from publishing; the app then loads the map online and looks up addresses in the browser.
- **Some stores have no pin:** Team → Data quality → Address not found → tap the store → **Place pin**.

## Private option (free)
Create the repo as **Private**, then use **Cloudflare Pages** (dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git → pick the repo, no build command, output directory `/`). Cloudflare doesn't run the GitHub build step, so in this setup the map loads online (and caches the areas you visit) and the app looks up addresses in the browser on first open.

---

**Español (rápido):** Descomprime el zip → en github.com crea el repositorio `ruta360` (Public) → "uploading an existing file" → arrastra todo lo que está *dentro* de la carpeta → Commit. Luego **Add file → Create new file**, nómbralo `.github/workflows/deploy.yml` y pega el contenido de ese archivo → Commit. En **Settings → Pages**, Source = **GitHub Actions**. Espera la ✓ verde en **Actions** (5–10 min) y abre tu enlace. En Supabase → Authentication: apaga los registros abiertos, invita a cada vendedor, agrega `Your code: {{ .Token }}` a la plantilla Magic Link y pon tu enlace en Site URL.
