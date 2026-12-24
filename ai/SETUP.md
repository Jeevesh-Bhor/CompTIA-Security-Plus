# AI tutor: setup (and hard exam questions)

This adds an **AI tutor** to Sec+ Quest. It's free to run.

- **Ask AI** in the dock opens a full chat page laid out like Open WebUI / LibreChat:
  - a collapsible sidebar with **New chat** (Ctrl+Shift+O), chat search, chats grouped by date (Today, Yesterday, Previous 7 days and so on), and a ⋯ menu to rename or delete each chat;
  - a welcome screen with personalised starter cards (the student's weakest objective, their next lesson, a quiz, a comparison);
  - a centred conversation with copy and regenerate on answers, edit-and-resend on questions, source links, follow-up chips, and a scroll-to-bottom button;
  - a composer with a mode picker (Auto, Define, Example, Go deeper, Simpler, Quiz me) and a send button that becomes **Stop** while the answer streams.
  On phones the sidebar slides in from **☰**.
- **Chats are saved to the student's account** in Firestore, one document per conversation at `chats/{uid}/threads/{id}`. They're available on any device they sign in on, and they're deleted along with the account.

- It answers from your course notes and explains them in plain words. Facts come from the notes. Anything it adds from its own knowledge is labelled "(extra context)". It says so when the notes don't cover a question.
- Under every answer are one-tap buttons: **Define it**, **Example**, **Go deeper**, **Simpler** and **Quiz me**. You can also just type a request such as "explain it with an analogy".
- **Quiz me** asks one exam-style question about the topic. Reply with a letter and the tutor marks it and explains.
- **✨ Ask AI** buttons appear in lessons (per section), under every practice-question explanation, and on flashcards (**✨ Explain**). They open a quick side panel so the student keeps their place. Each starts a new saved chat, and **Open full page** continues it on the Ask AI page.
- The chat is hidden while an exam is running.

The **hard exam questions are separate** and don't use the AI at runtime. There are 112 hand-reviewed scenario questions in `ai/hard-questions.json`, merged into the normal question bank. Each exam sitting reserves about 20% of every domain for them, then shuffles everything with the rest. See "Hard questions" below.

```
GitHub Pages site ──(Firebase ID token)──► Cloudflare Worker ──► Groq
                                            │  checks the sign-in
                                            │  finds the right course-note passages (BM25)
                                            └─ holds the Groq key (never in the browser)
```

The Groq key has to live on a server, because anything in `index.html` is public. The Worker is that server. It's free (100k requests a day) and needs no card.

## What you do (about 10 minutes)

### 1. Get a Groq API key
1. Sign up at <https://console.groq.com> (free).
2. Go to **API Keys → Create API Key** and copy it. It starts with `gsk_`. Keep it private.

### 2. Make a free Cloudflare account
Sign up at <https://dash.cloudflare.com/sign-up>. You don't need to add a domain.

### 3. Deploy the Worker
From the project folder:

```bash
cd ai/worker
npm install
npx wrangler login
npx wrangler secret put GROQ_API_KEY
npm run deploy
```

- `wrangler login` opens a browser tab. Approve it.
- `secret put` asks you to paste the Groq key. It's stored encrypted at Cloudflare, not in any file.
- `npm run deploy` rebuilds the knowledge base from `index.html` and publishes the Worker. At the end it prints a URL like `https://secplus-ai.<your-subdomain>.workers.dev`. Copy it.

### 4. Check the allowed site address
Open `ai/worker/wrangler.toml` and look at `ALLOWED_ORIGINS`. It must contain your site's **origin**, which is the host only, with no path. For `https://jeevesh-bhor.github.io/CompTIA-Security-Plus/` the origin is `https://jeevesh-bhor.github.io`. That's already set, and `http://localhost:8000` is included for local testing. If you use a custom domain, add it. Run `npm run deploy` again after any change.

### 5. Point the site at the Worker
In `index.html`, near the top, set:

```js
const AI_CONFIG = { endpoint: "https://secplus-ai.<your-subdomain>.workers.dev" };
```

Commit and push. GitHub Pages updates in about a minute. While `endpoint` is empty, all AI features stay hidden, including the dock button.

### 6. Publish the new Firestore rules (needed to save chats)
In the Firebase console go to **Firestore Database → Rules**, replace everything with the contents of [`firestore.rules`](../firestore.rules) and click **Publish**. The new part lets each user read and write only their own chats. Until you publish it, the tutor still answers, but the chat list shows "Chats can't be saved to your account yet".

### 7. Try it
- Sign in. **Ask AI** appears in the dock. Ask something, then reload the page: the chat is in the list.
- Do a practice quiz. After you answer, **✨ Ask AI to explain** appears under the explanation.

## Hard questions

Every exam sitting (full or quick) takes about 20% of each domain's quota from the questions flagged hard, then fills the rest from the normal bank. The 112 hard questions are scenario-style "BEST / FIRST / MOST likely" items, 4 per objective, including 4 choose-two items. They also appear in practice quizzes.

To add more:
1. **By hand:** append entries to `ai/hard-questions.json` (`o`, `q`, `opts`, `c` = index or indexes of the correct answers, `x` = explanation).
2. **With Groq's help (optional, offline, one-off):**
   ```bash
   GROQ_API_KEY=gsk_... node ai/generate-questions.mjs --per 2
   ```
   It drafts questions from your lessons, has a second call check each answer key, and writes `ai/candidates.json`. It paces itself and waits when Groq rate-limits, so limits don't matter. **Read every candidate**, since models still make mistakes, and copy the good ones into `ai/hard-questions.json`.
3. Apply them: `node ai/apply-hard-questions.mjs`. It validates the file and rewrites the question block in `index.html`. Existing question ids don't change, so saved progress is safe. Then commit and push.

## Day-to-day

| Task | What to do |
|---|---|
| You edited lessons or glossary in `index.html` | `cd ai/worker && npm run deploy` (it rebuilds the tutor's knowledge base first) |
| Rebuild the knowledge base only | `node ai/build-knowledge.mjs` |
| Run the offline tests | `cd ai/worker && npm test` |
| See live logs | `cd ai/worker && npx wrangler tail` |
| Change the tutor model or limits | Edit `[vars]` in `wrangler.toml`, then deploy |

## Things to know

- **Rate limits.** Only the tutor calls Groq at runtime, one request per question a student asks. Groq's free tier caps requests and tokens per minute. If the tutor often says "the AI is busy", set `CHAT_MODEL` to `openai/gpt-oss-20b` in `wrangler.toml`. Check current limits at <https://console.groq.com/settings/limits>.
- **Per-user limits.** These are best-effort and live in each Worker instance's memory: 12 chats a minute and 200 a day per user. They're a guard rail, not a hard cap. Groq's own limits are the real backstop.
- **Worker CPU limit.** Cloudflare's free plan gives each request 10 ms of CPU time. Search over about 270 passages should fit. If the dashboard shows "exceeded CPU" errors, the Workers Paid plan ($5 a month) raises the limit.
- **What the tutor knows.** It's indexed on the lesson text and glossary cards. Text inside the interactive labs isn't included.
- **Privacy.** Chat messages go through your Worker to Groq. The Worker stores nothing. Chats are saved in your Firestore under each user's account, readable only by that user. Each chat keeps its last 60 messages. Deleting the account deletes its chats.
- **Firestore free tier.** Each question saves its chat once and opening the page lists chats once, far below the free 20k writes and 50k reads a day.
