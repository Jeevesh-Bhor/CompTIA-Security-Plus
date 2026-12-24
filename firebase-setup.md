# Turning on accounts & saved progress (Firebase, free)

GitHub Pages only serves static files, so it can't store accounts or progress itself.
Sec+ Quest uses **Google Firebase** for this:

- **Firebase Authentication** stores usernames/emails and passwords. Passwords are hashed by
  Google and never stored by the site.
- **Cloud Firestore** stores one small progress record per user.

Everything below fits in Firebase's free **Spark** plan. No credit card is needed, and the project
doesn't pause when it's idle. It takes about 5 minutes.

---

## 1. Create the project
1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Create a project**, name it (e.g. `secplus-quest`), and turn Google Analytics off (not needed).

## 2. Turn on username/password sign-in
1. In the left menu: **Build → Authentication → Get started**.
2. On the **Sign-in method** tab, choose **Email/Password**, switch **Enable** on (leave "Email link" off), and click **Save**.

> Usernames work too: the site turns `jeevesh` into an internal address on your project's own
> `firebaseapp.com` domain. Password reset by email only works for accounts created with a real email address.

## 3. Create the database
1. **Build → Firestore Database → Create database**.
2. Pick a location close to you (e.g. `asia-south1` for India) and start in **production mode**.
3. Open the **Rules** tab, replace everything with the rules below (also in [`firestore.rules`](firestore.rules)) and click **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Each signed-in user can read/write ONLY their own progress document.
    match /progress/{uid} {
      allow read, delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.data is string
        && request.resource.data.data.size() < 500000;
    }
    // AI tutor chats: one document per conversation, readable/writable only by its owner.
    match /chats/{uid}/threads/{chatId} {
      allow read, delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['title', 'updated', 'data'])
        && request.resource.data.title is string && request.resource.data.title.size() <= 120
        && request.resource.data.updated is int
        && request.resource.data.data is string && request.resource.data.data.size() < 600000;
    }
    // Everything else is locked.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

## 4. Copy your keys into the site
1. Click the gear icon ⚙ → **Project settings → General**.
2. Copy the **Project ID** and the **Web API Key**. If the Web API key isn't shown yet, click
   **Add app → Web (</>)**, register any nickname (no hosting needed), and the key appears.
3. Open `index.html` in a text editor.
   Near the top, find:

   ```js
   const CLOUD_CONFIG = { apiKey: "", projectId: "" };
   ```

   Fill it in, e.g.:

   ```js
   const CLOUD_CONFIG = { apiKey: "AIzaSy...your-key...", projectId: "secplus-quest" };
   ```
4. Save the file. The site now opens on the **Sign in / Create account** page, and nothing is accessible without an account.

> **Is it safe to publish the API key?** Yes. A Firebase *web* API key only identifies your project;
> it isn't a secret. The security rules above decide who can read or write data. For extra
> protection after you publish, go to Google Cloud Console → **APIs & Services → Credentials**,
> open the key and restrict it to your site (HTTP referrer `https://<your-username>.github.io/*`).
> Add `http://localhost:8000/*` too if you test locally with `python3 -m http.server 8000`; a restricted
> key won't work when you open the file straight from disk. Also add your `<your-username>.github.io`
> domain under **Authentication → Settings → Authorized domains**.

## 5. Optional: protect against sign-up abuse
- **Authentication → Settings → User actions**: you can disable new sign-ups later if the site is
  just for you.
- Free-tier limits (50k reads / 20k writes per day) are far above what a study app uses. Progress
  is saved a few seconds after you study, not on every click.

---

## How saving behaves
- Progress is saved in the browser and **pushed to your account a few seconds after you study**, and
  again when you switch away from or close the tab. Nothing on screen is reloaded or reset while it saves.
- Before each save, anything newer from another device is merged in, so studying on two devices
  never overwrites progress.
- **Signing in on another device loads your progress once** and reopens the page and lesson step where
  you stopped.
- **Offline:** you can keep studying, and progress is saved when you're back online.
- **Log out** saves first, then clears the progress from that device (handy on shared computers).
- **Delete account** (Settings → Danger zone) removes both the login and the saved progress.
