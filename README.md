# Sec+ Quest

An interactive, single-page study site for the **CompTIA Security+ SY0-701** exam. It has lessons with animated labs, spaced-repetition flashcards, a timed exam simulator and study games. You sign in with an account, so your progress follows you between laptop and phone.

> **Exam dates:** SY0-701 is scheduled to retire on **11 June 2027**. SY0-801 replaces it.

## What's inside

| | |
|---|---|
| **Learning path** | 28 lessons, one per exam objective, each ending with a short checkpoint quiz |
| **Interactive labs** | 63 animated diagrams, simulators and sorters (TLS handshake, Kerberos, firewall rules, SQL injection, hashing, RAID, risk maths and more) |
| **Flashcards** | 709 cards with Leitner-box spaced repetition, swipe or keyboard grading |
| **Practice questions** | 997 multiple-choice questions plus performance-based drills, each with an explanation |
| **Exam simulator** | 90-question/90-minute and 30-question/30-minute modes in the official domain mix (12/22/18/28/20%), scored on the 100–900 scale |
| **Arcade** | Six games: Match Blitz, Sequence Lab, Port Rush, Risk Calculator, Twin Trouble, Firewall Simulator |
| **Review & notes** | Mistake review, cheat sheet and a searchable glossary |
| **Accounts** | Sign up / sign in, password reset by email, cloud-saved progress, settings, delete account |

Questions are highly randomised. Each exam sitting draws a fresh set with questions you haven't seen first, spreads each domain's share across its objectives, and shuffles the answer options every time.

It works on desktop and mobile (down to 360 px wide) and has light and dark themes.

## How it's built

- **One file:** `index.html` holds all the HTML, CSS, JavaScript, content and fonts. There's no build step, no framework and no dependencies, so it loads fast and works on any static host.
- **Accounts and saved progress:** these use [Firebase](https://firebase.google.com) (free Spark plan), called directly over its REST APIs (no SDK):
  - **Firebase Authentication** handles sign-up, sign-in and password-reset emails. Passwords never touch this site's code or storage.
  - **Cloud Firestore** stores one small progress document per user (`progress/{uid}`). The security rules in [`firestore.rules`](firestore.rules) let each user read and write only their own document.
- **Saving:** progress is saved in the browser and pushed to the account a few seconds after you study, and again when you leave the tab. Signing in on another device reopens where you stopped.

## Run it locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Deploy to GitHub Pages

1. **Create a repository** on GitHub (for example `security-plus-quest`).
   - Public repositories get Pages for free.
   - Leave "Add a README" unticked, because this folder already has one.
2. **Push this folder.** The `.gitignore` keeps the reference PDFs out of the repository.

   ```bash
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<your-username>/security-plus-quest.git
   git push -u origin main
   ```
3. **Turn on Pages.** On GitHub, open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to *Deploy from a branch*, then choose **Branch** `main` and folder `/ (root)`, and click **Save**.
4. After a minute or two, the site is live at `https://<your-username>.github.io/security-plus-quest/`.

## Connect Firebase

Full first-time setup steps are in [`firebase-setup.md`](firebase-setup.md). The project ID and web API key go in the `CLOUD_CONFIG` line near the top of `index.html`. After the site is live:

1. **Authorize the domain.** In the Firebase console, go to **Authentication → Settings → Authorized domains → Add domain** and add `<your-username>.github.io`.
2. **Restrict the API key** (recommended). In the Google Cloud console, go to **APIs & Services → Credentials** and open the *Browser key*.
   - Under **Application restrictions**, choose **Websites** and add `https://<your-username>.github.io/*`.
   - To keep testing locally, also add `http://localhost:8000/*`. Opening the file straight from disk won't work once the key is restricted.
3. **Test the whole flow** on the live site:
   - Create an account with a real email address.
   - Study for a minute.
   - Confirm a document appears under **Firestore → progress**.
   - Sign in on your phone and check it continues where you left off.
   - Try **Forgot password?** (check your spam folder the first time).
4. **Optional:** if the site is only for you, turn off new sign-ups under **Authentication → Settings → User actions**.

> **Is publishing the API key safe?** Yes. A Firebase *web* API key identifies the project and isn't a secret. Access to data is controlled by the Firestore security rules and the key's referrer restriction. Never commit service-account keys or other private credentials.

## Privacy

Only the following is stored, all in your own Firebase project:
- the account's email address (or username) and display name, in Firebase Authentication;
- study progress, in Firestore: lesson steps, flashcard boxes, question history, scores, XP and settings.

There are no analytics, trackers or ads. Users can delete their account and progress at any time from **Settings → Danger zone**.

## Disclaimer

This is an independent study aid. It is **not affiliated with, endorsed by or sponsored by CompTIA**. CompTIA and Security+ are trademarks of CompTIA, Inc. All lessons, questions and explanations are original study material written to the published SY0-701 exam objectives. They are not real exam questions.

## License

[MIT](LICENSE)
