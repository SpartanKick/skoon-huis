# Skoon Huis

A shared household cleaning rota. Rooms (flooring, furniture), daily/weekly/monthly tasks, take-overs, admin passcode.
No sign-in for anyone. It runs on GitHub Pages and stores data in Firebase Firestore.

## 1. Firebase (about 10 minutes)

1. Go to https://console.firebase.google.com and click **Create a project**. Name it `skoon-huis`. Turn Google Analytics off.
2. **Build > Firestore Database > Create database**. Pick the location closest to you (for example `africa-south1`). Start in **production mode**.
3. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.
4. Click the gear > **Project settings**. Under **Your apps** click the web icon `</>`, register an app called `skoon-huis` (no Firebase Hosting), and copy the `firebaseConfig` values.
5. Paste them into `firebase-config.js` in place of the `PASTE_...` values.

## 2. GitHub Pages

1. Create a new **public** repository called `skoon-huis` (Pages needs a public repo on the free plan).
2. Upload every file in this folder (Add file > Upload files), then commit.
3. **Settings > Pages**: Source = *Deploy from a branch*, branch `main`, folder `/ (root)`. Save.
4. After a minute the app is at `https://YOUR-USERNAME.github.io/skoon-huis/`.

## 3. First run

Open the link yourself first. The first person to open it creates the household and becomes the first admin.
Then send the link to everyone. On iPhone: Safari > Share > **Add to Home Screen**.

## Updating the rules later

Whenever `firestore.rules` changes (for example when a new feature adds a collection), open Firebase console > Firestore Database > Rules, paste the file's contents, and click Publish. The shopping list needs the `shopping` rule.

## Good to know

- The Firebase settings in `firebase-config.js` are public by design. Security comes from the rules, not from hiding them.
- Nobody signs in, so anyone with the link can read and change the rota. The admin passcode keeps people from changing rooms, tasks and people by accident. It is not strong security. Do not share the link publicly.
- Forgot the passcode? In the Firebase console open Firestore, delete the document `config/admin`, then open the app and set a new one.
- Ticks older than 45 days are not loaded, so the app stays fast.
