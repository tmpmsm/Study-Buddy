# Study Buddy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-first PWA that serves an endless feed of 3–4 page "idea stories". You follow one subject a week along a trail of linked ideas, with spaced-repetition quizzes, F1-flavoured points and badges, and Claude-written top-ups.

**Architecture:**
- **Domain logic** is pure TypeScript functions under `src/domain/`, unit tested: night keys, spaced repetition, points, badges, tracks, the feed composer.
- **Storage** is IndexedDB through `idb`, under `src/storage/`.
- **AI** is the Anthropic TS SDK running in the browser, under `src/ai/`.
- **The starter library** is bundled JSON under `src/content/`.
- A single React hook, `useStudyBuddy`, wires these together for the UI under `src/ui/`.
- There is no backend. The built app is static files deployed to GitHub Pages.

**Tech Stack:** TypeScript, Vite, React 18, `vite-plugin-pwa`, `idb`, `zod`, `@anthropic-ai/sdk`. Tests use Vitest, `@testing-library/react`, `fake-indexeddb` and Playwright (`@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-11-29-study-buddy-design.md` (read it before starting any task).

## Global Constraints

- One user, no accounts, no backend. All data stays in IndexedDB on the device.
- Installed to the iPhone home screen from Safari. The app runs full screen (`display: standalone`) and supports safe-area insets.
- Gestures must avoid the left 24px edge (iOS back swipe) and the bottom home-bar zone (`env(safe-area-inset-bottom)` plus 16px).
- Dark theme only. Use the **Lexend** font, 18px base body text, line-height 1.6, max 34ch per line on story pages. Every gesture also has a tap target.
- A "night" runs until **4am** local time: `nightKey` = the local date of (now − 4h).
- The feed must never show a spinner or stall on the network. AI only fills a background queue.
- AI model: `claude-sonnet-5-5`, with `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"` and `output_config.effort: "low"`.
- The API key is stored only in IndexedDB, is never included in backups, and is sent only to `api.anthropic.com`.
- Politics content is neutral and never takes sides. Write in UK English, with short sentences.
- Spaced repetition intervals in nights: `[1, 3, 7, 16, 35]`.
- Pit stop after 30 minutes of continuous use. A gap of 10 minutes or more resets the session timer.
- Static deploy with a relative base (`base: "./"`), so it works at any GitHub Pages path.

## Review Focus

1. **First launch offline with no API key.** The library feed works immediately, with no error and no spinner. Settings shows "Add your Claude key to get new stories". Tested in Task 13.
2. **AI failures (bad key / 401, 429, refusal, network down).** The feed carries on from library, quizzes and reruns. The error appears only in Settings, and auth errors pause AI until the key changes. Tested in Tasks 11 and 13.
3. **Reading between midnight and 4am.** It counts for the previous night, so the streak doesn't break and "From Monday" labels stay right, including across the October/March clock changes. Tested in Task 2.
4. **Importing a malformed, foreign or older backup.** It is rejected with a plain message, and existing data stays untouched. Tested in Task 4.
5. **Malformed or duplicate AI output** (fails the schema, overlong text, quiz answer matching a wrong option, topic already seen). The story is discarded and never shown. Tested in Task 10.

---

## File Structure

```
index.html                     Vite entry, viewport-fit=cover, apple-mobile-web-app meta
vite.config.ts                 React + PWA plugin, base "./", Vitest config
public/icons/                  PWA icons (192, 512, apple-touch 180)
.github/workflows/deploy.yml   Build + deploy to GitHub Pages on push to main
src/
  main.tsx                     React root, requests navigator.storage.persist()
  domain/
    types.ts                   Shared types (Story, Progress, NightStats, …)
    subjects.ts                10 subjects: names, colours, sub-topics, neighbours
    night.ts                   4am night keys, labels, month keys
    srs.ts                     Spaced repetition + quiz options
    points.ts                  Point values, proper-read check, night stats, streak
    levels.ts                  Subject levels (Rookie → Champion)
    season.ts                  Monthly season table
    badges.ts                  Badge definitions + evaluation
    track.ts                   Weekly tracks + next-track suggestion
    session.ts                 Session timer + pit stop
    feed.ts                    Feed composer + trail picking
  storage/
    db.ts                      IndexedDB schema/open
    repo.ts                    Typed read/write helpers
    backup.ts                  Export/import
  content/
    schema.ts                  zod StoryInput schema (shared with AI)
    library.ts                 Loads + validates bundled JSON
    library/<subject>.json     One file per subject (10 files)
  ai/
    client.ts                  SDK client factory
    prompts.ts                 System + task prompts
    generate.ts                Trail / crossover / deeper / news generation
    cost.ts                    Spend estimate
    prefetch.ts                Background queue filler
  app/
    useStudyBuddy.ts           Orchestrates domain + storage + ai for the UI
  ui/
    theme.css                  Tokens, Lexend, safe areas
    App.tsx                    Screens: feed / trophies / settings / track picker
    TopBar.tsx                 Week · subject · night n/7 · streak · points
    Feed.tsx                   Vertical snap feed of FeedItems
    StoryView.tsx              Horizontal pages, ticks, actions, read tracking
    QuizView.tsx               One-tap quiz card
    PitStop.tsx                Pit stop card
    BadgeToast.tsx             Unlock celebration
    TrackPicker.tsx            Choose/accept next subject
    Trophies.tsx               Badge cabinet, subject levels, season table
    Settings.tsx               Key, subjects, font size, backup, spend, reset
scripts/library-review.ts      Writes docs/library-review.md for the owner to skim
tests/                         Mirrors src/ (unit), tests/e2e/ (Playwright)
```

---

### Task 1: Project scaffold, theme and deploy

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/ui/App.tsx` (placeholder), `src/ui/theme.css`, `public/icons/*`, `.github/workflows/deploy.yml`, `.gitignore` (include `.superpowers/`, `node_modules`, `dist`)
- Test: `tests/ui/App.test.tsx`

**Interfaces:**
- Produces: `npm test` (vitest, jsdom, `fake-indexeddb/auto` in setup), `npm run build`, `npm run e2e`. CSS tokens in `theme.css`: `--bg #0e0f1a`, `--surface #171a2b`, `--fg #f1f2fa`, `--muted #a3a8c6`, `--accent #ffcc33`, `--font-read "Lexend", Verdana, system-ui, sans-serif`, `--font-display "Bricolage Grotesque", system-ui, sans-serif`, `--edge-guard 24px`.

- [ ] **Step 1:** Scaffold Vite React-TS. Add the deps and dev deps listed in Tech Stack. Configure Vitest (`environment: "jsdom"`, `setupFiles: ["tests/setup.ts"]`) and `vite-plugin-pwa`. The PWA manifest is: name "Study Buddy", short_name "Study Buddy", `display: "standalone"`, `background_color`/`theme_color` `#0e0f1a`, icons. Workbox precaches all build assets, including `src/content/library/*.json` via import.
- [ ] **Step 2:** Write `tests/ui/App.test.tsx`: `render(<App />)` and expect `screen.getByText("Study Buddy")` to be present.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL (no App).
- [ ] **Step 4:** Implement the placeholder `App`. `index.html` includes `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style=black-translucent`, an apple-touch-icon and the Google Fonts link for Lexend and Bricolage Grotesque. `main.tsx` calls `navigator.storage?.persist?.()` once.
- [ ] **Step 5:** Write `deploy.yml`. It runs on push to `main`: Node 20, `npm ci`, `npm test`, `npm run build`, then `actions/upload-pages-artifact` (path `dist`) and `actions/deploy-pages`.
- [ ] **Step 6:** Run `npm test && npm run build`. Expected: tests PASS and `dist/manifest.webmanifest` exists.
- [ ] **Step 7:** Commit with `git commit -m "Scaffold Study Buddy PWA"`.

---

### Task 2: Core types, subjects and night keys

**Files:**
- Create: `src/domain/types.ts`, `src/domain/subjects.ts`, `src/domain/night.ts`
- Test: `tests/domain/subjects.test.ts`, `tests/domain/night.test.ts`

**Interfaces:**
- Produces (`types.ts`):
```ts
export type SubjectId = 'psychology'|'philosophy'|'economics'|'history'|'politics'|'language'|'science'|'earth'|'tech'|'maths';
export type StorySubject = SubjectId | 'news';
export interface Quiz { question: string; answer: string; wrong: [string, string]; }
export interface Source { kind: 'library'|'claude'|'web'; label: string; url?: string; checkQuery?: string; }
export interface Story {
  id: string; subject: StorySubject; topic: string; linkedFrom?: string;
  hook: string; explain: string[]; takeaway: string; quiz: Quiz;
  source: Source; style?: 'myth'; origin: 'library'|'ai'; crossover?: boolean; createdAt: number;
}
export interface Progress {
  storyId: string; subject: StorySubject; readNight: string|null; box: number; // 0..5
  dueNight: string|null; saved: boolean; deeperOpened: boolean; lastSeenAt: number; lastQuizNight: string|null;
}
export interface NightStats {
  night: string; points: number; ideasRead: number; quizRight: number; quizWrong: number;
  deeperOpened: number; firstQuizResult: 'right'|'wrong'|null; bestRunRight: number;
  currentRunRight: number; readHours: number[]; trackSubject: SubjectId|null;
}
export interface TrackEntry { subject: SubjectId; startNight: string; }
export interface TrackState { current: TrackEntry; history: TrackEntry[]; } // history excludes current
export interface Settings { apiKey: string; disabledSubjects: SubjectId[]; fontScale: 1|1.15|1.3; lastExportNight: string|null; }
export type FeedItem =
  | { kind: 'story'; story: Story }
  | { kind: 'rerun'; story: Story }
  | { kind: 'quiz'; story: Story; options: string[] }
  | { kind: 'pitstop'; minutes: number; ideasTonight: number }
  | { kind: 'backup-reminder' };
```
- Produces (`subjects.ts`): `SUBJECT_IDS: SubjectId[]` (the order above), `SUBJECTS: Record<SubjectId, { id: SubjectId; name: string; color: string; subTopics: string[]; neighbours: SubjectId[] }>`, `NEWS = { name: 'Current affairs', color: string }`, `subjectName(s: StorySubject): string`, `subjectColor(s: StorySubject): string`. Names and sub-topics come verbatim from spec §5.1. Neighbours:
  - psychology: politics, economics, philosophy
  - philosophy: psychology, politics, science
  - economics: politics, history, maths
  - history: politics, economics, language
  - politics: history, economics, psychology
  - language: history, psychology, philosophy
  - science: earth, tech, maths
  - earth: science, history, economics
  - tech: maths, science, economics
  - maths: tech, science, economics
- Produces (`night.ts`): `nightKey(d: Date): string` (format `YYYY-MM-DD`), `addNights(night: string, n: number): string`, `nightsBetween(a: string, b: string): number` (b − a), `nightLabel(night: string, today: string): string`, `monthKey(night: string): string` (format `YYYY-MM`).

- [ ] **Step 1: Write failing tests**
```ts
// night.test.ts (use local-time Date constructors)
expect(nightKey(new Date(2026, 11, 24, 1, 30))).toBe('2026-12-23');   // 1:30am counts as previous night
expect(nightKey(new Date(2026, 11, 24, 4, 0))).toBe('2026-12-24');
expect(nightKey(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24');
expect(addNights('2026-12-31', 1)).toBe('2027-01-01');
expect(nightsBetween('2026-03-28', '2026-03-30')).toBe(2);            // across UK clock change
expect(nightsBetween('2026-10-24', '2026-10-26')).toBe(2);
expect(nightLabel('2026-12-24', '2026-12-24')).toBe('Tonight');
expect(nightLabel('2026-12-23', '2026-12-24')).toBe('Last night');
expect(nightLabel('2026-12-21', '2026-12-24')).toBe('Monday');
expect(nightLabel('2026-12-01', '2026-12-24')).toBe('1 Dec');
expect(monthKey('2026-12-24')).toBe('2026-12');
// subjects.test.ts
expect(SUBJECT_IDS).toHaveLength(10);
for (const id of SUBJECT_IDS) { const s = SUBJECTS[id];
  expect(s.neighbours.length).toBeGreaterThanOrEqual(2);
  expect(s.neighbours).not.toContain(id);
  s.neighbours.forEach(n => expect(SUBJECT_IDS).toContain(n));
  expect(s.subTopics.length).toBeGreaterThanOrEqual(5); }
expect(new Set(SUBJECT_IDS.map(i => SUBJECTS[i].color)).size).toBe(10);
```
- [ ] **Step 2:** Run `npx vitest run tests/domain`. Expected: FAIL.
- [ ] **Step 3:** Implement. Do night arithmetic on calendar dates with `Date.UTC(y, m, d)` from the parsed key, so clock changes can't shift days.
- [ ] **Step 4:** Run `npx vitest run tests/domain`. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add core types, subjects and night keys"`.

---

### Task 3: Spaced repetition and quiz options

**Files:**
- Create: `src/domain/srs.ts`
- Test: `tests/domain/srs.test.ts`

**Interfaces:**
- Consumes: `Progress`, `Story`, `Quiz`, `addNights`.
- Produces: `INTERVALS = [1,3,7,16,35]`, `MASTERED_BOX = 3`, `scheduleAfterRead(p: Progress|undefined, story: Story, night: string, now: number): Progress`, `scheduleAfterQuiz(p: Progress, correct: boolean, night: string): Progress`, `isDue(p: Progress, night: string): boolean`, `dueQuizzes(progress: Progress[], night: string): Progress[]` (most overdue first; excludes `lastQuizNight === night`), `buildQuizOptions(q: Quiz, rand: () => number): string[]`.

- [ ] **Step 1: Write failing tests**
```ts
const p0 = scheduleAfterRead(undefined, story, '2026-12-01', 0);
expect(p0).toMatchObject({ box: 0, readNight: '2026-12-01', dueNight: '2026-12-02' });
expect(scheduleAfterRead(p0, story, '2026-12-05', 1).dueNight).toBe('2026-12-02'); // re-read doesn't reset
const p1 = scheduleAfterQuiz(p0, true, '2026-12-02');
expect(p1).toMatchObject({ box: 1, dueNight: '2026-12-05', lastQuizNight: '2026-12-02' });
const p2 = scheduleAfterQuiz({ ...p1, box: 4 }, true, '2026-12-10');
expect(p2).toMatchObject({ box: 5, dueNight: '2027-01-14' });               // +35
expect(scheduleAfterQuiz({ ...p1, box: 5 }, true, '2026-12-10').box).toBe(5); // capped
expect(scheduleAfterQuiz(p2, false, '2026-12-10')).toMatchObject({ box: 0, dueNight: '2026-12-11' });
expect(isDue(p1, '2026-12-05')).toBe(true); expect(isDue(p1, '2026-12-04')).toBe(false);
const opts = buildQuizOptions({ question: 'q', answer: 'A', wrong: ['B', 'C'] }, () => 0.99);
expect([...opts].sort()).toEqual(['A', 'B', 'C']);
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement. After a correct answer, `newBox = min(box+1, 5)` and `due = night + INTERVALS[min(newBox, 4)]`. After a wrong answer, the box goes back to 0 and the story is due the next night. Shuffle with Fisher–Yates using `rand`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add spaced repetition"`.

---

### Task 4: Storage and backup

**Files:**
- Create: `src/storage/db.ts`, `src/storage/repo.ts`, `src/storage/backup.ts`
- Test: `tests/storage/repo.test.ts`, `tests/storage/backup.test.ts`

**Interfaces:**
- Consumes: types from Task 2.
- Produces:
  - `openDb(name = 'study-buddy'): Promise<SBDB>`. Version 1, with stores `stories` (key `id`, AI stories only), `progress` (key `storyId`), `nights` (key `night`) and `meta` (out-of-line key).
  - `repo.ts`: `getSettings(db): Promise<Settings>` (returns defaults `{apiKey:'', disabledSubjects:[], fontScale:1, lastExportNight:null}` when missing), `saveSettings(db, s)`, `getTrack(db): Promise<TrackState|null>`, `saveTrack(db, t)`, `getProgress(db, id)`, `allProgress(db)`, `putProgress(db, p)`, `getNight(db, night): Promise<NightStats|undefined>`, `putNight(db, n)`, `allNights(db)`, `putAiStory(db, s)`, `allAiStories(db)`, `getMeta<T>(db, key: MetaKey): Promise<T|undefined>`, `setMeta(db, key: MetaKey, v)`.
  - `type MetaKey = 'settings'|'track'|'badges'|'session'|'quizRunAllTime'|'spend'|'newsNight'|'aiPausedReason'|'lastAiError'`.
  - `backup.ts`: `exportBackup(db): Promise<BackupFile>` and `importBackup(db, raw: unknown): Promise<{ok:true}|{ok:false; error:string}>`, where `BackupFile = { app:'study-buddy'; version:1; exportedAt:string; data:{ stories; progress; nights; meta: Record<string, unknown> } }`.

- [ ] **Step 1: Write failing tests** (each test uses a fresh db name)
```ts
expect(await getSettings(db)).toEqual({ apiKey:'', disabledSubjects:[], fontScale:1, lastExportNight:null });
await putProgress(db, prog); expect(await getProgress(db, prog.storyId)).toEqual(prog);
// backup
await saveSettings(db, { ...defaults, apiKey: 'sk-secret' });
const file = await exportBackup(db);
expect(JSON.stringify(file)).not.toContain('sk-secret');                  // key never exported
const db2 = await openDb('b2'); await saveSettings(db2, { ...defaults, apiKey: 'sk-mine' });
expect(await importBackup(db2, file)).toEqual({ ok: true });
expect((await getSettings(db2)).apiKey).toBe('sk-mine');                  // local key kept
expect(await allProgress(db2)).toEqual(await allProgress(db));
// Review Focus 4: bad files leave data untouched
for (const bad of [null, 'nope', { app: 'other', version: 1 }, { ...file, version: 99 }, { ...file, data: { progress: 'x' } }]) {
  const r = await importBackup(db2, bad); expect(r.ok).toBe(false);
  expect(await allProgress(db2)).toEqual(await allProgress(db)); }
expect((await importBackup(db2, { ...file, version: 99 }) as any).error).toMatch(/newer version/i);
```
- [ ] **Step 2:** Run `npx vitest run tests/storage`. Expected: FAIL.
- [ ] **Step 3:** Implement with `idb`. Validate the import with a zod schema before writing anything, then replace all four stores in one readwrite transaction. Error copy:
  - "This isn't a Study Buddy backup."
  - "This backup is from a newer version of Study Buddy."
  - "This backup file is damaged."
- [ ] **Step 4:** Run `npx vitest run tests/storage`. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add IndexedDB storage and backup"`.

---

### Task 5: Points, streak, levels, seasons and badges

**Files:**
- Create: `src/domain/points.ts`, `src/domain/levels.ts`, `src/domain/season.ts`, `src/domain/badges.ts`
- Test: `tests/domain/points.test.ts`, `tests/domain/levels.test.ts`, `tests/domain/season.test.ts`, `tests/domain/badges.test.ts`

**Interfaces:**
- Consumes: `NightStats`, `Progress`, `TrackEntry`, `addNights`, `nightsBetween`, `monthKey`, `MASTERED_BOX`.
- Produces:
  - `points.ts`: `POINTS = { read: 10, quizRight: 25, quizWrong: 5, deeper: 5 }`, `MIN_MS_PER_PAGE = 1500`, `type GameEvent = {type:'read'} | {type:'quiz'; correct:boolean} | {type:'deeper'}`, `emptyNight(night, track: SubjectId|null): NightStats`, `isProperRead(pageMs: number[], pageCount: number): boolean`, `applyEvent(n: NightStats, e: GameEvent, hour: number): NightStats`, `currentStreak(nights: NightStats[], today: string): number`.
  - `levels.ts`: `LEVELS = [{name:'Rookie',min:0},{name:'Midfield',min:5},{name:'Podium',min:15},{name:'Race winner',min:30},{name:'Champion',min:60}]`, `masteredBySubject(progress: Progress[]): Record<SubjectId, number>`, `subjectLevel(mastered: number): { name: string; min: number; next: number|null }`.
  - `season.ts`: `seasonTable(nights: NightStats[]): SeasonRow[]`, where `SeasonRow = { rank: number; month: string; points: number; bestNight: number; accuracy: number|null; nightsRaced: number }`. Rows are sorted by points descending, ties broken by the later month.
  - `badges.ts`: `BADGES: { id: BadgeId; emoji: string; name: string; description: string }[]` and `evaluateBadges(input: BadgeInput, unlocked: BadgeId[]): BadgeId[]` (returns only newly unlocked badges), where `BadgeInput = { nights: NightStats[]; progress: Progress[]; tracks: TrackEntry[] /* history + current */; today: string; quizRunAllTime: number }`.
  - Badges (id: rule):
    - `streak-7`, `streak-30`, `streak-100`: `currentStreak` ≥ n.
    - `elephant`: `quizRunAllTime` ≥ 25.
    - `deep-diver`: 10 or more progress entries with `deeperOpened`.
    - `night-owl`: any `readHours` includes 2 or 3.
    - `pole-position`: any night with `firstQuizResult === 'right'`.
    - `fastest-lap`: any night with `bestRunRight` ≥ 5.
    - `grand-slam`: a track week where all 7 nights have `ideasRead > 0`, `quizRight > 0` and `quizWrong === 0`.
    - `polymath`: every subject has a *completed week*, meaning a track entry where at least 5 of its 7 nights have `ideasRead > 0` and `trackSubject` equals that subject.

- [ ] **Step 1: Write failing tests**
```ts
expect(isProperRead([2000, 1800, 1600], 3)).toBe(true);
expect(isProperRead([200, 200, 200], 3)).toBe(false);          // swiped straight past
expect(isProperRead([3000, 3000], 3)).toBe(false);             // didn't see every page
let n = emptyNight('2026-12-24', 'psychology');
n = applyEvent(n, { type: 'read' }, 23); n = applyEvent(n, { type: 'quiz', correct: true }, 23);
n = applyEvent(n, { type: 'quiz', correct: false }, 2);
expect(n).toMatchObject({ points: 40, ideasRead: 1, quizRight: 1, quizWrong: 1, firstQuizResult: 'right', bestRunRight: 1, currentRunRight: 0 });
expect(n.readHours).toContain(23);
// streak: today not yet read still counts yesterday's run
expect(currentStreak([night('2026-12-22', 1), night('2026-12-23', 1)], '2026-12-24')).toBe(2);
expect(currentStreak([night('2026-12-21', 1), night('2026-12-23', 1)], '2026-12-24')).toBe(1);
expect(currentStreak([night('2026-12-20', 1)], '2026-12-24')).toBe(0);
expect(subjectLevel(0).name).toBe('Rookie'); expect(subjectLevel(15)).toEqual({ name: 'Podium', min: 15, next: 30 });
expect(subjectLevel(99).next).toBeNull();
const rows = seasonTable([nightPts('2026-11-02', 100), nightPts('2026-12-01', 60), nightPts('2026-12-02', 70)]);
expect(rows.map(r => [r.rank, r.month, r.points, r.bestNight])).toEqual([[1, '2026-12', 130, 70], [2, '2026-11', 100, 100]]);
expect(evaluateBadges({ ...base, nights: sevenNightStreak }, [])).toContain('streak-7');
expect(evaluateBadges({ ...base, nights: sevenNightStreak }, ['streak-7'])).not.toContain('streak-7');
expect(evaluateBadges({ ...base, nights: [withFirstQuiz('right')] }, [])).toContain('pole-position');
```
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. `isProperRead` requires `pageMs.length === pageCount`, every page above 0, and a total of at least `MIN_MS_PER_PAGE * pageCount`. Write badge copy in a light F1 tone, for example "Pole position: first quiz of the night, nailed".
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add points, streak, levels, seasons and badges"`.

---

### Task 6: Weekly tracks and pit stop session

**Files:**
- Create: `src/domain/track.ts`, `src/domain/session.ts`
- Test: `tests/domain/track.test.ts`, `tests/domain/session.test.ts`

**Interfaces:**
- Consumes: `TrackState`, `TrackEntry`, `Progress`, `Story`, `SUBJECT_IDS`, `nightsBetween`.
- Produces:
  - `track.ts`: `TRACK_NIGHTS = 7`, `trackNight(t: TrackEntry, night): number` (1-based), `isTrackOver(t: TrackEntry, night): boolean` (true once 7 or more nights have passed since start), `startTrack(prev: TrackState|null, subject: SubjectId, night: string): TrackState` (pushes the old current entry into history), `suggestNextTrack(input: { progress: Progress[]; storiesById: Map<string, Story>; track: TrackState|null; disabled: SubjectId[]; today: string }): SubjectId`.
  - `session.ts`: `SESSION_GAP_MS = 600_000`, `PIT_STOP_MS = 1_800_000`, `type SessionState = { startedAt: number; lastActiveAt: number; pitStopShown: boolean }`, `touchSession(s: SessionState|null, now: number): SessionState`, `shouldPitStop(s: SessionState, now: number): boolean`, `markPitStopShown(s): SessionState`, `sessionMinutes(s, now): number`.

- [ ] **Step 1: Write failing tests**
```ts
const t = startTrack(null, 'psychology', '2026-12-01');
expect(trackNight(t.current, '2026-12-03')).toBe(3);
expect(isTrackOver(t.current, '2026-12-07')).toBe(false); expect(isTrackOver(t.current, '2026-12-08')).toBe(true);
expect(startTrack(t, 'politics', '2026-12-08').history).toEqual([t.current]);
// suggestion: saves(3) + deeper(2) + reads(1) + crossover reads(2), last 28 nights, excluding current, disabled, last 2 tracks
expect(suggestNextTrack({ progress: [saved('economics'), read('science')], storiesById, track: t, disabled: [], today: '2026-12-08' })).toBe('economics');
expect(suggestNextTrack({ ...same, disabled: ['economics'] })).toBe('science');
expect(suggestNextTrack({ progress: [], storiesById, track: null, disabled: [], today: 'x' })).toBe('psychology'); // no data → least recent, then list order
let s = touchSession(null, 0); s = touchSession(s, 29 * 60_000);
expect(shouldPitStop(s, 29 * 60_000)).toBe(false); s = touchSession(s, 30 * 60_000);
expect(shouldPitStop(s, 30 * 60_000)).toBe(true);
expect(shouldPitStop(markPitStopShown(s), 40 * 60_000)).toBe(false);
expect(touchSession(s, 30 * 60_000 + 600_001).startedAt).toBe(30 * 60_000 + 600_001); // 10-min gap resets
```
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add weekly tracks and pit stop timer"`.

---

### Task 7: Feed composer

**Files:**
- Create: `src/domain/feed.ts`
- Test: `tests/domain/feed.test.ts`

**Interfaces:**
- Consumes: `FeedItem`, `Story`, `buildQuizOptions`.
- Produces:
  - `pickTrailNext(subject: SubjectId, libraryTrail: Story[], aiReady: Story[], seen: Set<string>): Story|null`. Returns the first unseen library story in trail order, otherwise the oldest unseen AI story for the subject that isn't a crossover.
  - `pickCrossover(subject: SubjectId, libraryCrossovers: Story[], aiReady: Story[], seen: Set<string>): Story|null`. Library crossovers come from the current subject's file. AI crossovers have `crossover: true` and `linkedFrom` set to a topic in this subject.
  - `composeNext(ctx: FeedContext): FeedItem`, where `FeedContext = { itemsTonight: number; trailNext: Story|null; crossoverNext: Story|null; crossoverDoneTonight: boolean; trailReadTonight: number; newsNext: Story|null; newsShownTonight: number; dueQuizzes: Story[]; reruns: Story[]; fallbackStory: Story; pitStopDue: boolean; backupReminderDue: boolean; rand: () => number }`.
  - The first matching rule wins:
    1. `pitStopDue` → pitstop. The caller fills `minutes` and `ideasTonight`.
    2. `backupReminderDue && itemsTonight >= 5` → backup-reminder.
    3. `itemsTonight % 4 === 3 && dueQuizzes.length` → quiz on `dueQuizzes[0]`.
    4. `newsNext && newsShownTonight < 2 && (itemsTonight === 2 || itemsTonight === 9)` → story (news).
    5. `!crossoverDoneTonight && trailReadTonight >= 8 && crossoverNext` → story (crossover).
    6. `trailNext` → story.
    7. `dueQuizzes.length` → quiz.
    8. `newsNext && newsShownTonight < 2` → story (news).
    9. `reruns.length` → rerun of `reruns[0]`.
    10. Otherwise → rerun of `fallbackStory`.

- [ ] **Step 1: Write failing tests.** Write one test per rule, using a base context where every source is empty, and assert the `kind` and the story:
```ts
expect(composeNext({ ...base, trailNext: A }).kind).toBe('story');
expect(composeNext({ ...base, itemsTonight: 3, trailNext: A, dueQuizzes: [Q] })).toMatchObject({ kind: 'quiz', story: Q });
expect(composeNext({ ...base, itemsTonight: 2, trailNext: A, newsNext: N })).toMatchObject({ kind: 'story', story: N });
expect(composeNext({ ...base, trailReadTonight: 8, trailNext: A, crossoverNext: X })).toMatchObject({ story: X });
expect(composeNext({ ...base, trailReadTonight: 8, crossoverDoneTonight: true, trailNext: A, crossoverNext: X })).toMatchObject({ story: A });
expect(composeNext({ ...base, pitStopDue: true, trailNext: A }).kind).toBe('pitstop');
expect(composeNext({ ...base, reruns: [R] })).toMatchObject({ kind: 'rerun', story: R });
expect(composeNext(base)).toMatchObject({ kind: 'rerun', story: base.fallbackStory }); // never stalls
expect(pickTrailNext('psychology', [L1, L2], [AI1], new Set([L1.id]))).toBe(L2);
expect(pickTrailNext('psychology', [L1, L2], [AI1], new Set([L1.id, L2.id]))).toBe(AI1);
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement as pure functions. The quiz options come from `buildQuizOptions(story.quiz, ctx.rand)`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add feed composer"`.

---

### Task 8: Story schema, library loader and first five subjects

**Files:**
- Create: `src/content/schema.ts`, `src/content/library.ts`, `src/content/library/{psychology,philosophy,economics,history,politics}.json`, `scripts/library-review.ts`
- Test: `tests/content/library.test.ts`

**Interfaces:**
- Consumes: `Story`, `SUBJECTS`, `SUBJECT_IDS`.
- Produces:
  - `StoryInputSchema` (zod) with these fields:
    - `id`: kebab-case
    - `topic`: 3–60 characters
    - `linkedFrom?`
    - `hook`: up to 120 characters
    - `explain`: 1–2 items, each up to 320 characters
    - `takeaway`: up to 110 characters
    - `quiz`: question up to 120 characters; `answer` and both `wrong` items up to 80 characters each, all three distinct case-insensitively
    - `checkQuery`: up to 80 characters
    - `style?: 'myth'`
  - `LibraryFileSchema = { subject: SubjectId; trail: StoryInput[] (min 12); crossovers: (StoryInput & { subject: SubjectId })[] (min 1) }`.
  - `loadLibrary(files = import.meta.glob('./library/*.json', { eager: true })): Library`, where `Library = { trails: Partial<Record<SubjectId, Story[]>>; crossovers: Partial<Record<SubjectId, Story[]>>; byId: Map<string, Story> }`. Stories get `origin: 'library'`, `createdAt: 0`, `source: { kind: 'library', label: 'Study Buddy library', checkQuery }` and, for crossovers, `crossover: true`.
  - `npm run library:review` writes `docs/library-review.md`: per subject, each story as hook → explain → takeaway → quiz, for the owner to skim.

- [ ] **Step 1: Write failing tests.** These run over every library file present, so Task 9 reuses them unchanged.
```ts
const lib = loadLibrary();
for (const [subject, trail] of Object.entries(lib.trails)) {
  expect(trail.length).toBeGreaterThanOrEqual(12);
  trail.forEach((s, i) => { if (i > 0) expect(s.linkedFrom).toBe(trail[i - 1].topic); });
  for (const x of lib.crossovers[subject]!) {
    expect(SUBJECTS[subject as SubjectId].neighbours).toContain(x.subject);
    expect(trail.map(s => s.topic)).toContain(x.linkedFrom); } }
const ids = [...lib.byId.keys()]; expect(new Set(ids).size).toBe(ids.length);
const topics = [...lib.byId.values()].map(s => s.topic.toLowerCase()); expect(new Set(topics).size).toBe(topics.length);
expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, wrong: [valid.quiz.answer, 'x'] } })).toThrow();
expect(() => StoryInputSchema.parse({ ...valid, hook: 'x'.repeat(121) })).toThrow();
```
- [ ] **Step 2:** Run `npx vitest run tests/content`. Expected: FAIL.
- [ ] **Step 3:** Implement the schema, the loader and the review script.
- [ ] **Step 4:** Write the 5 JSON files: 12 trail stories plus 1 crossover each.
  - Draw topics from the spec §5.1 sub-topics and the owner's screenshot lists. Each trail must be a real chain, e.g. psychology: bystander effect → social proof → conformity → groupthink → …
  - Writing rules: short sentences, UK English, one idea per page, a concrete number or example where possible, at least one `style: "myth"` per subject, and politics strictly neutral (explain how things work and what each side argues).
  - Only state well-established facts. Leave out anything you're unsure of.
- [ ] **Step 5:** Run `npx vitest run tests/content`. Expected: PASS.
- [ ] **Step 6:** Dispatch a fresh fact-check reviewer subagent over the 5 files with this brief: "flag any claim that is wrong, disputed or overstated, and any politics story that takes a side". Fix every flag, then re-run the tests.
- [ ] **Step 7:** Commit with `git commit -m "Add story schema, library loader and first five subjects"`.

---

### Task 9: Remaining five subjects

**Files:**
- Create: `src/content/library/{language,science,earth,tech,maths}.json`
- Test: `tests/content/library.test.ts` (unchanged), plus one new assertion

- [ ] **Step 1:** Add `expect(Object.keys(loadLibrary().trails).sort()).toEqual([...SUBJECT_IDS].sort())` to the test.
- [ ] **Step 2:** Run it. Expected: FAIL (5 subjects missing).
- [ ] **Step 3:** Write the 5 files under the same rules as Task 8. Maths & engineering must include an F1 & motorsport tech chain (e.g. downforce → ground effect → DRS → tyre degradation → pit strategy maths). Science covers the body & health and space sub-topics. Language covers word origins.
- [ ] **Step 4:** Run `npx vitest run tests/content`. Expected: PASS, with 130 stories total.
- [ ] **Step 5:** Run the fact-check reviewer subagent as in Task 8 Step 6 and fix the flags. Run `npm run library:review` and commit `docs/library-review.md`.
- [ ] **Step 6:** Commit with `git commit -m "Complete starter library (130 stories)"`.

---

### Task 10: AI generation and cost

**Files:**
- Create: `src/ai/client.ts`, `src/ai/prompts.ts`, `src/ai/generate.ts`, `src/ai/cost.ts`
- Test: `tests/ai/generate.test.ts`, `tests/ai/cost.test.ts`

**Interfaces:**
- Consumes: `StoryInputSchema`, `Story`, `SUBJECTS`, `subjectName`.
- Produces:
  - `createClient(apiKey: string): Anthropic`. Uses `new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 })`.
  - `MODEL = 'claude-sonnet-5-5'`.
  - `type GenFail = { ok: false; reason: 'auth'|'rate'|'network'|'refusal'|'invalid'|'duplicate'|'other'; usage?: Usage }` and `type GenResult = { ok: true; story: Story; usage: Usage } | GenFail`.
  - `generateTrailStory(client, a: { subject: SubjectId; recentTopics: string[]; seenTopics: string[] }): Promise<GenResult>`.
  - `generateCrossover(client, a: { from: SubjectId; to: SubjectId; fromTopic: string; seenTopics: string[] }): Promise<GenResult>`.
  - `generateDeeper(client, a: { story: Story; seenTopics: string[] }): Promise<GenResult>`. Same subject, `linkedFrom = story.topic`.
  - `generateNews(client, a: { night: string; seenTopics: string[] }): Promise<{ ok: true; stories: Story[]; usage: Usage } | GenFail>`. Returns 1–2 stories, `subject: 'news'`, and `source: { kind: 'web', label: <outlet>, url }`.
  - `cost.ts`: `PRICES_USD = { inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1, webSearch: 0.01 }`, `USD_TO_GBP = 0.79`, `costGBP(u: Usage): number`, where `Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number|null; server_tool_use?: { web_search_requests?: number }|null }`.
- Request shape for every call: `client.beta.messages.parse({ model: MODEL, max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort: 'low', format: zodOutputFormat(Schema) }, system: SYSTEM_PROMPT, messages })`.
  - News adds `tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }]`.
  - If the installed SDK's types lack `fallbacks` on `parse`, pass it through a typed cast, not `any` across the module.
  - If the API rejects `format` together with `web_search`, make two news calls: a search call returning text with sources, then a `format` call that structures it.
- `SYSTEM_PROMPT` must state:
  - the reader is dyslexic and reading late at night: short sentences, plain words, UK English;
  - the length limits from `StoryInputSchema`;
  - only well-established facts, and if unsure, pick a different idea;
  - politics is neutral: explain mechanisms and each side's view, never take a side;
  - occasional light humour;
  - never repeat a topic in `seenTopics`.
- AI trail and crossover stories set `source: { kind: 'claude', label: 'Written by Claude', checkQuery }`.

- [ ] **Step 1: Write failing tests.** Use a fake client object whose `beta.messages.parse` returns canned responses.
```ts
const ok = await generateTrailStory(fake(parsed(validStory)), args);
expect(ok).toMatchObject({ ok: true, story: { subject: 'psychology', origin: 'ai', source: { kind: 'claude', label: 'Written by Claude' } } });
expect(fake.lastRequest).toMatchObject({ model: 'claude-sonnet-5-5', fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'], output_config: { effort: 'low' } });
// Review Focus 5
expect(await generateTrailStory(fake(parsed(null)), args)).toMatchObject({ ok: false, reason: 'invalid' });
expect(await generateTrailStory(fake(parsed({ ...validStory, hook: 'x'.repeat(200) })), args)).toMatchObject({ ok: false, reason: 'invalid' });
expect(await generateTrailStory(fake(parsed({ ...validStory, topic: 'Social Proof ' })), { ...args, seenTopics: ['social proof'] })).toMatchObject({ ok: false, reason: 'duplicate' });
expect(await generateTrailStory(fake(stop('refusal')), args)).toMatchObject({ ok: false, reason: 'refusal' });
expect(await generateTrailStory(fake(throws(new Anthropic.AuthenticationError(401, {}, 'bad', new Headers()))), args)).toMatchObject({ ok: false, reason: 'auth' });
expect(await generateTrailStory(fake(throws(new Anthropic.RateLimitError(429, {}, 'slow', new Headers()))), args)).toMatchObject({ ok: false, reason: 'rate' });
expect(await generateTrailStory(fake(throws(new Anthropic.APIConnectionError({ message: 'x' }))), args)).toMatchObject({ ok: false, reason: 'network' });
expect(costGBP({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(1.58);
expect(costGBP({ input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 3 } })).toBeCloseTo(0.0237);
```
  Adjust the error constructors to the installed SDK's signatures. The assertions stay as written.
- [ ] **Step 2:** Run `npx vitest run tests/ai`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Check `stop_reason === 'refusal'` before reading the output.
  - Treat `parsed_output === null` or a failed `StoryInputSchema.safeParse` as `invalid`.
  - Compare topics trimmed and lowercased for duplicates.
  - Map errors most-specific first: `AuthenticationError`/`PermissionDeniedError` → auth, `RateLimitError` → rate, `APIConnectionError` → network, everything else → other.
  - Story id is `ai-${subject}-${slug(topic)}-${Date.now()}`.
- [ ] **Step 4:** Run `npx vitest run tests/ai`. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add Claude story generation and cost estimate"`.

---

### Task 11: Background prefetch

**Files:**
- Create: `src/ai/prefetch.ts`
- Test: `tests/ai/prefetch.test.ts`

**Interfaces:**
- Consumes: the generate functions, `costGBP`, repo functions, `pickTrailNext`, `SUBJECTS`.
- Produces: `createPrefetcher(deps: PrefetchDeps): { run(state: PrefetchState): Promise<void> }`.
  - `PrefetchDeps = { db: SBDB; library: Library; generate: typeof import('./generate'); clientFor: (key: string) => Anthropic; now: () => number }`
  - `PrefetchState = { apiKey: string; track: TrackState; night: string; seen: Set<string> }`
- Behaviour, in order, on each `run`:
  1. If there's no key, or the `aiPausedReason` meta equals `'auth'` for this same key (store a hash of the key with the reason), return.
  2. **Trail:** while fewer than 3 unseen stories are ready for the track subject (unseen library plus unseen AI), generate one.
  3. **Crossover:** if no unseen crossover is ready for tonight, generate one into the first neighbour that isn't disabled. Rotate through neighbours by night.
  4. **News:** if the `newsNight` meta isn't tonight, generate news and set `newsNight`.
  5. Save every `ok` story with `putAiStory`, and add `costGBP(usage)` to `meta.spend[monthKey(night)]`, including for failed calls that report usage.
  6. On `auth`, set `aiPausedReason` and `lastAiError: 'Claude rejected the key. Check it in Settings.'`, then stop.
  7. On `rate` or `network`, set `lastAiError` and stop this run; the next run retries.
  8. On `invalid`, `duplicate` or `refusal`, allow at most 2 attempts per slot per run.
  9. Only one `run` may be in flight. A concurrent call returns the same promise.

- [ ] **Step 1: Write failing tests** (fake-indexeddb, stubbed generate)
```ts
await pf.run(state); expect(gen.generateTrailStory).not.toHaveBeenCalled();          // library still has ≥3 unseen
await pf.run({ ...state, seen: allLibraryIdsFor('psychology') });
expect((await allAiStories(db)).filter(s => s.subject === 'psychology' && !s.crossover)).toHaveLength(3);
expect(gen.generateNews).toHaveBeenCalledTimes(1); await pf.run(sameNight); expect(gen.generateNews).toHaveBeenCalledTimes(1);
// Review Focus 2
gen.generateTrailStory.mockResolvedValue({ ok: false, reason: 'auth' });
await pf.run(needsTrail); await pf.run(needsTrail);
expect(gen.generateTrailStory).toHaveBeenCalledTimes(1);
expect(await getMeta(db, 'lastAiError')).toMatch(/rejected the key/);
await pf.run({ ...needsTrail, apiKey: 'new-key' }); expect(gen.generateTrailStory).toHaveBeenCalledTimes(2); // new key unpauses
expect((await getMeta<Record<string, number>>(db, 'spend'))!['2026-12']).toBeGreaterThan(0);
const [a, b] = [pf.run(state2), pf.run(state2)]; await Promise.all([a, b]); // single flight: generate counts as for one run
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add background story prefetch"`.

---

### Task 12: Story and feed views

**Files:**
- Create: `src/ui/StoryView.tsx`, `src/ui/QuizView.tsx`, `src/ui/PitStop.tsx`, `src/ui/Feed.tsx`, `src/ui/TopBar.tsx`, `src/ui/BadgeToast.tsx`; modify `src/ui/theme.css`
- Test: `tests/ui/StoryView.test.tsx`, `tests/ui/QuizView.test.tsx`, `tests/ui/Feed.test.tsx`

**Interfaces:**
- Consumes: `FeedItem`, `Story`, `subjectName`, `subjectColor`, `nightLabel`, `BADGES`.
- Produces:
  - `<StoryView story rerun? onRead(pageMs: number[]) onSave() saved deeperState: 'idle'|'loading'|'unavailable' onDeeper() />`
    - Pages are hook, then each explain item, then takeaway.
    - Progress ticks at the top.
    - Tap zones: right 40% goes to the next page; left 40% goes to the previous page, starting at `--edge-guard`. Horizontal swipe also moves pages. Arrow keys work for accessibility.
    - The hook page shows the subject pill, "Linked to: {linkedFrom}" when present, and "Myth busted" when `style === 'myth'`. A rerun shows a "Rerun" pill.
    - The last page shows the source line. For `claude`: "Written by Claude · Check this", a link to `https://www.google.com/search?q=` plus the encoded `checkQuery`. For `web`: label and url. For `library`: "Study Buddy library · Check this".
    - Actions: ♡ Save, ＋ Go deeper (disabled with the tooltip "Needs a connection and a Claude key" when `unavailable`), and Share via `navigator.share({ title: topic, text: hook + ' — ' + takeaway })`, hidden if unsupported.
    - `onRead` fires once, when the last page is reached, with the dwell ms per page.
  - `<QuizView story options night today onAnswer(correct: boolean) />`. Header "Quick check · From {nightLabel(readNight)}". One tap reveals right (green) and wrong (red), with no retry.
  - `<PitStop minutes ideasTonight />`. Copy: "{minutes} minutes in. Pit stop? You've learned {ideasTonight} ideas tonight. Your brain stores them better after a break. Keep going if you like."
  - `<Feed items onNeedMore() renderItem />`. Vertical `scroll-snap-type: y mandatory`, one item per screen. It calls `onNeedMore` when within 2 items of the end. Item height is `100dvh` minus the top bar, and the bottom padding uses `env(safe-area-inset-bottom)`.
  - `<TopBar week subject trackNight streak pointsTonight onOpenTrophies onOpenSettings onChangeTrack />`. For example: "Week 3 · Psychology · Night 4/7 🔥12 ⭐84".
  - `<BadgeToast badge onDone />`. A short celebration that respects `prefers-reduced-motion`.

- [ ] **Step 1: Write failing tests** (fake timers)
```ts
render(<StoryView story={s3pages} onRead={onRead} … />);
expect(screen.getByText(s3pages.hook)).toBeVisible(); expect(screen.getByText(`Linked to: ${s3pages.linkedFrom}`)).toBeVisible();
act(() => vi.advanceTimersByTime(2000)); await user.click(screen.getByTestId('tap-next'));
act(() => vi.advanceTimersByTime(2000)); await user.click(screen.getByTestId('tap-next'));
act(() => vi.advanceTimersByTime(2000)); await user.click(screen.getByTestId('tap-next')); // already last: no-op
expect(onRead).toHaveBeenCalledTimes(1); expect(onRead.mock.calls[0][0]).toHaveLength(3);
expect(screen.getByRole('link', { name: /check this/i })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent(s3pages.source.checkQuery!)));
render(<QuizView story={q} options={['A', 'B', 'C']} onAnswer={onAnswer} … />);
await user.click(screen.getByRole('button', { name: 'B' })); expect(onAnswer).toHaveBeenCalledWith(false);
await user.click(screen.getByRole('button', { name: 'A' })); expect(onAnswer).toHaveBeenCalledTimes(1); // locked after first tap
```
- [ ] **Step 2:** Run `npx vitest run tests/ui`. Expected: FAIL.
- [ ] **Step 3:** Implement following the look in `docs/mockups/feed-styles.html` option C: dark background, a radial glow in the subject colour, Lexend at 18px × `fontScale`, and 34ch lines.
- [ ] **Step 4:** Run `npx vitest run tests/ui`. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add story, quiz, pit stop and feed views"`.

---

### Task 13: App controller (`useStudyBuddy`)

**Files:**
- Create: `src/app/useStudyBuddy.ts`
- Test: `tests/app/useStudyBuddy.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 2–11.
- Produces: `useStudyBuddy(opts?: { dbName?: string; now?: () => number; rand?: () => number; generate?: typeof import('../ai/generate') }): SB`, where:
```ts
interface SB {
  ready: boolean;
  needsTrackPick: boolean;                       // first run, or track over
  suggestedTrack: SubjectId | null;
  track: TrackState | null; trackNight: number;
  items: FeedItem[];                             // appended, never reordered
  loadMore(): void;                              // appends composeNext(...) results (3 at a time)
  streak: number; pointsTonight: number;
  noNewStories: boolean;                         // trail+AI empty → show "New stories need a connection" banner
  pendingBadges: BadgeId[]; dismissBadge(id: BadgeId): void;
  saved(storyId: string): boolean;
  deeperState: 'idle'|'loading'|'unavailable';
  pickTrack(subject: SubjectId): Promise<void>;
  onStoryRead(story: Story, pageMs: number[]): Promise<void>;
  onQuizAnswer(story: Story, correct: boolean): Promise<void>;
  toggleSave(story: Story): Promise<void>;
  openDeeper(story: Story): Promise<void>;       // inserts the new story right after the current item
  onActivity(): void;                            // touches session (call on any swipe/tap)
  settings: Settings; saveSettings(s: Settings): Promise<void>;
  lastAiError: string | null; spendThisMonth: number;
  exportBackup(): Promise<BackupFile>; importBackup(raw: unknown): Promise<{ok:true}|{ok:false; error:string}>;
  resetAll(): Promise<void>;
  nights: NightStats[]; progress: Progress[]; unlockedBadges: BadgeId[];
}
```
- Rules:
  - `onStoryRead` applies `isProperRead`. Only a proper read adds points, `scheduleAfterRead` and `ideasRead`; any read marks the story seen.
  - `onQuizAnswer` updates SRS, night stats and `quizRunAllTime`.
  - `openDeeper` sets `deeperOpened` on the source story's progress and applies `{type:'deeper'}` once per story. If there's no key or the AI is paused, `deeperState` is `'unavailable'`. A failed call sets it back to `'idle'` and inserts nothing.
  - After every scoring event, run `evaluateBadges` and push new ids to `pendingBadges`.
  - Run the prefetcher on load, after each `loadMore`, and when settings change. It is never awaited by the feed.
  - Reruns are saved stories first, then other read stories, ordered oldest `lastSeenAt` first.
  - `backupReminderDue` is true when `lastExportNight` is null or 14 or more nights old, and at most once per night.
  - When `isTrackOver`, set `needsTrackPick` to true with `suggestedTrack` from `suggestNextTrack`.

- [ ] **Step 1: Write failing tests** (renderHook, fake-indexeddb, stub generate that always returns `{ ok: false, reason: 'network' }`)
```ts
// Review Focus 1: first launch, offline, no key
const { result } = renderHook(() => useStudyBuddy({ dbName: 'rf1', now, generate: offline }));
await waitFor(() => expect(result.current.ready).toBe(true));
expect(result.current.needsTrackPick).toBe(true); expect(result.current.suggestedTrack).toBe('psychology');
await act(() => result.current.pickTrack('psychology')); act(() => result.current.loadMore());
expect(result.current.items[0]).toMatchObject({ kind: 'story', story: { subject: 'psychology', origin: 'library' } });
expect(result.current.lastAiError).toBeNull();
// proper read scores, skim doesn't
await act(() => result.current.onStoryRead(story, [2000, 2000, 2000])); expect(result.current.pointsTonight).toBe(10);
await act(() => result.current.onStoryRead(story2, [100, 100, 100])); expect(result.current.pointsTonight).toBe(10);
// Review Focus 2: AI failing never blocks the feed
for (let i = 0; i < 20; i++) act(() => result.current.loadMore());
expect(result.current.items.length).toBe(63);                    // 21 calls × 3 items
expect(result.current.items.every(i => i !== undefined)).toBe(true);
// trail then quiz order: by the 4th item tonight, a due quiz appears once a story is due (advance `now` by 1 night)
// track over after 7 nights → needsTrackPick with suggestion ≠ current
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add app controller hook"`.

---

### Task 14: Screens (track picker, trophies, settings) and app wiring

**Files:**
- Create: `src/ui/TrackPicker.tsx`, `src/ui/Trophies.tsx`, `src/ui/Settings.tsx`; modify `src/ui/App.tsx`
- Test: `tests/ui/screens.test.tsx`

**Interfaces:**
- Consumes: `SB` from Task 13, `SUBJECTS`, `BADGES`, `LEVELS`, `subjectLevel`, `masteredBySubject`, `seasonTable`.
- Produces:
  - **`App`**: renders TrackPicker when `needsTrackPick`; otherwise TopBar plus Feed, with Trophies and Settings as full-screen sheets. Shows `BadgeToast` for `pendingBadges[0]`. Shows a slim banner "New stories need a connection" when `noNewStories`.
  - **`TrackPicker`**:
    - Heading "Pick this week's track". The suggested subject sits first with a "Suggested" pill, then the rest. Disabled subjects are hidden.
    - Tapping a subject calls `pickTrack`.
    - It is also reachable from the TopBar subject name with the copy "Switch track early? Your progress is kept."
  - **`Trophies`**:
    - Badge cabinet: unlocked badges in full colour, locked ones dimmed with their description.
    - Subject levels: each with level name and a progress bar to `next`.
    - Season table: rank, month name, points, best night, accuracy %.
  - **`Settings`**:
    - API key field (password type). Helper copy: "Your key stays on this phone and is only sent to Anthropic." When empty: "Add your Claude key to get new stories."
    - `lastAiError` in a muted box when present.
    - Subject toggles, with the copy "Turned-off subjects won't be suggested as tracks."
    - Font size buttons (1 / 1.15 / 1.3).
    - "AI spend this month (estimate): £x.xx".
    - Export backup: `exportBackup()` → Blob → `navigator.share({ files: [new File([...], 'study-buddy-backup-YYYY-MM-DD.json')] })` if supported, otherwise an `<a download>`. Afterwards it sets `lastExportNight`.
    - Import backup: a file input that shows the success or error message.
    - Reset: a two-step in-page confirm, "Tap again to delete everything".

- [ ] **Step 1: Write failing tests** (render with a stub `SB`)
```ts
render(<TrackPicker sb={{ ...stub, suggestedTrack: 'economics', settings: { ...s, disabledSubjects: ['earth'] } }} />);
expect(screen.getAllByRole('button')[0]).toHaveTextContent(/Economics/); expect(screen.queryByText(/Earth/)).toBeNull();
render(<Trophies sb={stubWithBadges(['pole-position'])} />);
expect(screen.getByText(/Pole position/)).not.toHaveClass('locked');
render(<Settings sb={{ ...stub, settings: { ...s, apiKey: '' } }} />);
expect(screen.getByText('Add your Claude key to get new stories.')).toBeVisible();
await user.click(screen.getByRole('button', { name: /reset/i })); expect(stub.resetAll).not.toHaveBeenCalled();
await user.click(screen.getByRole('button', { name: /tap again/i })); expect(stub.resetAll).toHaveBeenCalled();
await user.upload(screen.getByLabelText(/import backup/i), new File(['{}'], 'x.json'));
expect(await screen.findByText("This isn't a Study Buddy backup.")).toBeVisible(); // stub returns that error
```
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement and wire up `App`.
- [ ] **Step 4:** Run `npm test`. Expected: all PASS.
- [ ] **Step 5:** Commit with `git commit -m "Add track picker, trophies and settings screens"`.

---

### Task 15: End-to-end check on an iPhone viewport

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/smoke.spec.ts`
- Modify: `package.json` (`"e2e": "playwright test --trace off"`)

**Interfaces:**
- Consumes: the built app (`npm run build && npx vite preview --port 4173`, started by the Playwright `webServer` config).

- [ ] **Step 1: Write the test.** Use `devices['iPhone 15']` and `launchOptions: { executablePath: '/opt/pw-browsers/chromium' }`, with network to `api.anthropic.com` blocked via `page.route`.
```ts
await page.goto('/');
await page.getByRole('button', { name: /Psychology/ }).click();
await expect(page.getByText(/Week 1 · Psychology · Night 1\/7/)).toBeVisible();
for (let i = 0; i < 3; i++) { await page.waitForTimeout(1600); await page.getByTestId('tap-next').first().click(); }
await expect(page.getByText(/⭐\s*10/)).toBeVisible();               // proper read scored
await page.mouse.wheel(0, 900);                                       // next idea
await expect(page.getByText(/Linked to:/).nth(0)).toBeVisible();
await page.getByRole('button', { name: /settings/i }).click();
await expect(page.getByText('Add your Claude key to get new stories.')).toBeVisible();
await page.screenshot({ path: 'test-results/feed-iphone.png' });
```
- [ ] **Step 2:** Run `npm run e2e`. Expected: PASS. Look at the screenshot to confirm there's no horizontal scroll and the text sits clear of the notch and home bar.
- [ ] **Step 3:** Run `npm test && npm run build`. Expected: all PASS.
- [ ] **Step 4:** Commit with `git commit -m "Add iPhone end-to-end smoke test"`. Push the branch.
- [ ] **Step 5:** Tell the owner how to set it up:
  1. Merge to `main` and turn on GitHub Pages (Settings → Pages → Source: GitHub Actions).
  2. Open the Pages URL in Safari and choose Share → Add to Home Screen.
  3. Paste the Claude API key in Settings.
  4. Skim `docs/library-review.md`.
