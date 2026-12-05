# Ruta360 v32 setup: shelf photos, GPS check-ins, push notifications

Do these once, in this order. About 15 minutes.

## 1. Upload the new version to GitHub
Upload everything from the zip like before (it includes `supabase/functions/notify/index.ts` and `supabase/upgrade-v32.sql`).

## 2. Run the database upgrade (photos + admin removals)
1. Supabase → **SQL Editor** → **New query**.
2. Open `supabase/upgrade-v32.sql`, copy all of it, paste, tap **Run**. You should see "Success".

This creates the `ruta-photos` storage bucket and lets Jesse, Genesis and Juan remove any visit.
Shelf photos and GPS check-ins work after this step. Nothing else is needed for them.

## 3. Push notifications (alerts when the app is closed)

### 3a. Create the function
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly: `notify`
3. Delete the sample code, paste everything from `supabase/functions/notify/index.ts`, tap **Deploy**.

### 3b. Add the secrets
Supabase → **Edge Functions** → **Secrets** (or Project Settings → Edge Functions) → add these four:

| Name | Value |
|---|---|
| `VAPID_PUBLIC_KEY` | the `vapidPublicKey` value in `config.js` |
| `VAPID_PRIVATE_KEY` | the private key Claude gave you in chat (never put it in GitHub) |
| `VAPID_SUBJECT` | `mailto:eztv209@gmail.com` |
| `ADMIN_EMAILS` | `jesse@cejasmicheladas.com,genesis@cejasmicheladas.com,eztv209@gmail.com` |

### 3c. Connect it to the database
1. Supabase left sidebar → **Integrations** (the four-squares icon) → **Database Webhooks**.
2. If you see **Enable webhooks**, click it (one time only).
3. Open the **Webhooks** tab → **Create a new hook**.
4. Name: `ruta_notify`. Table: `ruta_store_meta`. Events: **Insert** and **Update**.
5. Type of webhook: **Supabase Edge Functions** → pick `notify`. Method POST.
6. Under HTTP Headers, if there's an **Add secret key** (or auth header) option, click it. Then **Create webhook**.

### 3d. Turn it on for each phone
- Each person: open Ruta360 → **Team** → **Notifications on this phone** → **Turn on notifications** → Allow.
- **iPhone/iPad:** first tap Share → **Add to Home Screen**, open Ruta360 from the new icon, then turn on notifications there (Apple only allows web push for Home Screen apps, iOS 16.4+).
- Tap **Send a test** to check the phone shows alerts.

Who gets what:
- Everyone: new team chat messages (not your own).
- Jesse, Genesis, Juan: owner "Not sure" visits, ratings of 3★ or less, mistake reports, visits that failed the GPS check.

## How GPS check-ins work
- When a driver saves a visit, the phone's location is checked against the store pin.
- Within 250 m (plus the phone's GPS accuracy): **verified**, the store gets its green check.
- Farther away, location turned off, or no signal: the visit and any sale are still saved, but the store is **not** marked visited until a boss approves it in Admin → **Location not verified**.
- If a store pin is in the wrong spot, use **Approve + move store pin here** to fix the map using where the driver was.
- If a store had no pin yet and the phone's GPS is precise, the visit sets the pin automatically.
- Drivers should allow location for the site (Safari: Settings → Safari → Location → Allow; Chrome: site settings → Location).
