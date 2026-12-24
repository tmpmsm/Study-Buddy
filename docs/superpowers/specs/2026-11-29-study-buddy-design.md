# Study Buddy — Design

Date: 2026-11-29
Status: Draft, awaiting owner approval (builder check done)

## 1. Intent

Study Buddy is a personal, phone-first app for learning bite-sized ideas, in the spirit of Deepstash, but shaped like a social media feed.

**Why it exists:** the owner wants to *learn something new each night and actually remember it*, and to use it **instead of** scrolling social apps in a loop. The real competitor is Instagram/TikTok at 1am, not other learning apps. So it must be as easy and pleasant to pick up as a social app, while being genuinely useful.

**Who it's for:** one person only (the owner). No accounts, no other users, no sharing features beyond the phone's native share.

**About the owner (shapes design):** dyslexic, so reading comfort matters more than density. Uses it at night, often late. Likes F1, sport and numbers; enjoys a bit of humour.

## 2. Goals, non-goals, anti-goals

**Goals**
- Endless, swipeable feed of short "idea stories" across 16 topics.
- Ideas stick: spaced-repetition quiz stories mixed into the feed.
- Feels like a social app: full-screen, gesture-driven, instant, a nightly streak.
- Comfortable for a dyslexic reader at night.
- Never runs dry: AI adds new stories, follow-ups and daily current affairs.

**Non-goals**
- Multiple users, logins, social features, comments, followers, leaderboards against other people.
- App Store / Play Store distribution.
- Syncing across devices (export/import backup only).
- A server or backend of any kind.

**Anti-goals (failure even if it "works")**
- Becomes another mindless doom-scroll: no quiz, no recall, nothing sticks.
- Walls of small text; anything that is tiring to read at 1am.
- Waiting spinners in the feed. The feed must never stall on the network.
- Confidently wrong AI content with no way to check it.
- One-sided politics.
- Nagging. Break suggestions are gentle and dismissible.

## 3. Constraints

- Runs as an installable web app (PWA) on the owner's phone, opened from the home screen, full screen.
- Hosted as static files (GitHub Pages from this repo, `tmpmsm/study-buddy`).
- All user data stays on the device (browser storage). An export/import file is the backup.
- The Claude API key is entered once in Settings and stored only on the device. The browser calls the Claude API directly.
- Starter library works fully offline. AI features need a connection.
- AI running cost should be small (pennies per night).

## 4. Approaches considered

| # | Approach | Trade-offs | Decision |
|---|----------|------------|----------|
| 1 | **Phone-only PWA**, browser calls Claude directly with a key stored on the phone; static hosting | Simplest, no running costs beyond AI, offline library. New AI stories take seconds (hidden by background prefetch). No cross-device sync. Key lives in the browser (acceptable for a single-owner app). | **Chosen by owner** |
| 2 | PWA + small server (holds key, pre-generates tonight's stories on a schedule) | Instant new stories, key off the phone, future sync. More moving parts to deploy and maintain. | Rejected for now; easy to add later if AI latency annoys |
| 3 | Native App Store app | Needs paid developer account and a Mac; little gain for one user. | Dropped |

## 5. What the owner decided

### 5.1 Topics (16)

Science · Technology · AI · Current affairs · Philosophy · Self improvement · Space & astronomy · Human body & health · Psychology & the brain · Money & economics · Politics explained · F1 & motorsport tech · Maths & numbers · Engineering · Myths busted · Word origins

Each topic has its own colour tag.

### 5.2 Format: "Stories" (option C from the mockups)

Reference mockup: `docs/mockups/feed-styles.html` (option C).

- Each **idea** is a short story of **3–4 pages**:
  1. **Hook** — a question or surprising claim, with the topic tag.
  2. **Explain** — 1–2 pages, short sentences, can feature a big number/stat.
  3. **Takeaway** — one line that sums it up. This line is what quizzes test.
- **Swipe sideways** (or tap the right/left edge) to move through pages. Progress ticks at the top.
- **Swipe up** for the next idea, down to go back.
- On every idea: **Save** (♡), **Go deeper** (＋, AI writes a follow-up story on the same idea), native **Share**, and a **source line** for AI-written stories.
- A nightly **streak** 🔥 at the top.

### 5.3 The feed

- **Endless.** No hard stop.
- **Learns from you** (default "Mix" mode): leans towards topics the owner saves, opens with Go deeper, or spends time reading; leans away from topics swiped past quickly. Always keeps some of every topic so the feed never collapses into one subject.
- **"Tonight: pick a topic"** button at the top switches to a single-topic feed (plus due quiz stories) until switched back to Mix.
- **Quiz stories** are mixed into the stream (see 5.4).
- **Pit stop:** after about **30 minutes** of continuous use, a gentle "Pit stop?" story appears (e.g. "30 minutes in, you've learned 14 ideas tonight"). Swiping past dismisses it and the feed carries on.

### 5.4 Remembering (spaced repetition)

- Every idea read becomes eligible for recall.
- A quiz story asks about an idea's takeaway ("From Monday: …"), multiple choice or reveal-the-answer, one tap.
- Correct answers push the next review further out (roughly 1 → 3 → 7 → 16 → 35 days); wrong answers bring it back soon.
- Due quizzes are woven into the feed at a steady rate, not dumped in a block.

### 5.5 Content

- **Starter library** ships with the app: about **8 stories per topic (~130 total)**, written up front, available offline from day one.
- **AI on top** (Claude API):
  - tops up the feed with new stories in the owner's preferred topics, fetched in the background *before* they're needed;
  - writes **Go deeper** follow-ups on request;
  - writes **current affairs** stories fresh each day, using Claude's web search, with sources.
- **Politics** is explained neutrally, no side-taking.
- AI stories always show a **source line**.

### 5.6 Look and feel

- Dark, night-friendly, full-screen; topic colours for tags and soft background glows (as in the mockup).
- **Lexend** font, large type, generous line spacing, short lines, short sentences.
- Gestures first; every gesture also has a tap target.

### 5.7 Platform

- **iPhone**, Safari, added to the home screen. Installed to the home screen is the expected way to use it (iOS keeps home-screen web app data; plain Safari tabs can have site data cleared). The app should request persistent storage and gently remind the owner to export a backup now and then.
- Gestures must not fight iOS: avoid the left-edge back swipe and the bottom home-bar swipe zones.
- Works offline for the library; data stays on the phone.

### 5.8 AI model and cost

- Stories are written by **Claude Sonnet 5.5** (`claude-sonnet-5-5`), chosen by the owner. Expected cost roughly 25p on a busy night (~£7/month at nightly use).
- Server-side refusal fallback enabled (`fallbacks: "default"`).
- Settings shows a simple running estimate of AI spend this month, so cost is never a surprise.

### 5.9 Starter library authoring

- The builder writes all ~130 starter stories at build time and double-checks the facts. The owner skims them and flags anything odd before or after first use.

### 5.10 Achievements and points (owner chose a mix of badges and an F1-style points table)

**Rule of thumb:** reward learning and coming back, never raw scrolling.

- **Points every night.** Each night is a "race". Points come from:
  - reading an idea properly (not swiping straight past);
  - getting quiz answers right (worth the most);
  - opening "go deeper" follow-ups.
- **Season table.** Each month is a season. A championship-style table ranks the owner's own seasons against each other (total points, best night, quiz accuracy). It races your past self, with no other players.
- **Badge cabinet.** Badges to collect, with a little celebration when one unlocks. For example:
  - streaks: 🔥 7, 30 and 100 nights;
  - memory: quiz answers right in a row;
  - breadth: at least one idea read in all 16 topics;
  - depth: 10 "go deeper" stories opened;
  - fun ones: night owl (reading after 2am), plus F1-flavoured trophies such as pole position (first quiz of the night right), fastest lap (5 quiz answers right in a row) and grand slam (a perfect week).
- **Topic levels.** Each topic levels up from Rookie to Champion as its ideas are mastered (quizzed right over time), not just read.
- **Where it lives:** a Trophies screen (cabinet, topic levels and season table), plus tonight's points shown beside the streak at the top of the feed.

## 6. Calls I made (owner to check)

- ~8 starter stories per topic (~130).
- Politics explained neutrally.
- Source line on every AI story.
- Review intervals ~1/3/7/16/35 days.
- "Pit stop" at ~30 minutes of continuous use; a gap of ~10+ minutes resets the session timer.
- Stack: TypeScript, Vite, React, PWA service worker, IndexedDB for storage, official Anthropic TypeScript SDK running in the browser.
- Settings screen: API key, topic on/off toggles, font size, export/import backup, reset.
- No push notifications in v1.
- Points rules: an idea only scores if its pages were actually read (a short minimum time per page). Quiz answers score the most. Exact point values and the badge list are tuned during the build.
- **Source line, non-news AI stories:** "Written by Claude" plus a "Check this" link that opens a web search for the story's key claim. Only current affairs uses Claude's web search and cites real sources. (Keeps cost and wait down.)
- **When nothing new is available** (library used up and offline / no key / API error): the feed never stalls. It falls back to due quizzes, then "Rerun" stories (saved first, then older ones, oldest-seen first), with a small banner saying new stories need a connection.
- **A "night" runs until 4am**, for the streak and for labels like "From Monday", because the owner reads late.

## 7. Left to the builder

- Exact feed-mixing algorithm and weights (must respect 5.3: learn from behaviour, keep every topic alive, weave in quizzes).
- How many AI stories to prefetch and when; caching and de-duplication of AI stories against what's already been seen.
- Prompt design for story generation (must output the hook / explain / takeaway structure, plus quiz question and wrong answers, plus source).
- Quiz format details (multiple choice vs reveal) per story.
- Visual details within the direction in 5.6.
- Test strategy.
