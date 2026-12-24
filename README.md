# Sec+ Quest

An interactive, single-page study site for the **CompTIA Security+ SY0-701** exam. It has lessons with animated labs, spaced-repetition flashcards, a timed exam simulator and study games. You sign in with an account, so your progress follows you between laptop and phone.

> **Exam dates:** SY0-701 is scheduled to retire on **11 June 2027**. SY0-801 replaces it.

## What's inside

| Feature | What you get |
|---|---|
| **Learning path** | 28 lessons, one per exam objective, each ending with a short checkpoint quiz |
| **Interactive labs** | 63 animated diagrams, simulators and sorters (TLS handshake, Kerberos, firewall rules, SQL injection, hashing, RAID, risk maths and more) |
| **Flashcards** | 709 cards with Leitner-box spaced repetition, swipe or keyboard grading |
| **Practice questions** | 1,109 multiple-choice questions, including 112 hard scenario questions plus performance-based drills, each with an explanation |
| **Exam simulator** | 90-question/90-minute and 30-question/30-minute modes in the official domain mix (12/22/18/28/20%), scored on the 100–900 scale |
| **Arcade** | Six games: Match Blitz, Sequence Lab, Port Rush, Risk Calculator, Twin Trouble, Firewall Simulator |
| **Review & notes** | Mistake review, cheat sheet and a searchable glossary |
| **AI tutor** *(optional)* | A chat assistant that answers from the course notes and explains questions. Runs on a free Cloudflare Worker calling Groq. See [`ai/SETUP.md`](ai/SETUP.md) |
| **Accounts** | Sign up / sign in, password reset by email, cloud-saved progress, settings, delete account |

Questions are highly randomised. Each exam sitting draws a fresh set with questions you haven't seen first, spreads each domain's share across its objectives, and shuffles the answer options every time.

It works on desktop and mobile (down to 360 px wide) and has light and dark themes.

## How it's built

- **One file:** `index.html` holds all the HTML, CSS, JavaScript, content and fonts. There's no build step, no framework and no dependencies, so it loads fast and works on any static host.
- **Accounts and saved progress:** these use [Firebase](https://firebase.google.com) (free Spark plan), called directly over its REST APIs (no SDK):
  - **Firebase Authentication** handles sign-up, sign-in and password-reset emails. Passwords never touch this site's code or storage.
  - **Cloud Firestore** stores one small progress document per user (`progress/{uid}`). The security rules in [`firestore.rules`](firestore.rules) let each user read and write only their own document.
- **Saving:** progress is saved in the browser and pushed to the account a few seconds after you study, and again when you leave the tab. Signing in on another device reopens where you stopped.

## Privacy

Only the following is stored, all in your own Firebase project:
- the account's email address (or username) and display name, in Firebase Authentication;
- study progress, in Firestore: lesson steps, flashcard boxes, question history, scores, XP and settings.

There are no analytics, trackers or ads. Users can delete their account and progress at any time from **Settings → Danger zone**.

## Disclaimer

This is an independent study aid. It is **not affiliated with, endorsed by or sponsored by CompTIA**. CompTIA and Security+ are trademarks of CompTIA, Inc. All lessons, questions and explanations are original study material written to the published SY0-701 exam objectives. They are not real exam questions.
