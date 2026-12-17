# Align — Design Specification

Align is a household task manager for one family. It handles personal, shared and project tasks, does dependency-aware scheduling, runs token-based family voting, and has a chat box that accepts simple typed commands.


> **Picking this project up later, or handing it to another agent?** Start with **§13 Status & Handoff**. It covers what's built, what's next, what the user still has to set up, the environment, and gotchas. `CLAUDE.md` has the short version for coding agents.
## 1. Constraints

These rules override anything else in this document.

1. **No added cost.** Only free tiers:
   - Firebase **Spark** (free) plan. **No Cloud Functions** (they need the paid Blaze plan).
   - No paid APIs. Chat uses a local command parser, not an AI service.
   - Hosting on the existing Turbify web-hosting plan.
2. **Static app hosting.** The single-page app is HTML, CSS and JS built into `dist/` and uploaded to Turbify at **https://align.itsallonesong.com**. Wordle is the sole exception: a small PHP API handles its private answers and progress.
3. **Browser-first logic.** Scheduling, vote totals and command parsing run in the browser. Firestore rules protect client access; Wordle secrets are accessible only to the PHP service account.
4. **Household scale.** 3 active users and a few read-only viewers, with hundreds of tasks, not thousands. Choose simplicity over scalability.
5. **Trust model.** Users are family. Rules block outsiders and viewers, and each user can edit only their own private data. Rules don't try to stop a family member from gaming token counts.

## 2. Users and Roles

| Person | Household role | Access |
|---|---|---|
| Steve | `member` | Full. Has an account. |
| Linda (wife) | `member` | Full. Has an account (test account `wife@example.com` stands in). |
| Camilla (daughter, 9) | `member` | Full: same permissions and login type as the adults. Has an account (`daughter@example.com` in tests). |
| Grandparents, sisters (future) | `viewer` | Read-only: family lists and boards marked *visible to viewers*, plus lists shared with them by name. |
| Calendar bot | `member` with `bot: true` | The Google Calendar sync's account (§5.5); hidden from people pickers. |

- The household has **2 dogs, 2 cats, a bird and a fish**. They aren't users, but they can be a task's `for` target (§5.3).
- **No public sign-up.** Accounts (email/password) are created by hand in the Firebase console and added to `household/main.members` with a role (console only): step by step in the README's **Adding a person** (each entry is a map *named* with the User UID). The app has a sign-in screen only. **Several people on one device** (`firebase/accounts.ts`): each person signed in here gets their own Firebase session (the first in the default app, others in named app instances, chosen at load from `align-slot`); Settings → Switch to (one tap, no password, the page reloads as them; + Add someone opens sign-in in a new slot, with a way back), so a child on a parent's phone counts as the child everywhere. Sign out forgets only that slot.
- Anyone who signs in but isn't in `household.members` sees nothing. The rules enforce this.
- The daughter can't be given fewer permissions than a parent in the rules (decided 2026-09-25). Privacy from her comes from **list privacy** (§5.2): private lists and lists shared with chosen people.

## 3. Scope

### 3.1 MVP (use cases 1–7)

1. **Personal task management.** Private lists for chores, errands, work, lawn care and reminders. Create, edit, complete and prioritize tasks. View them by date, priority or dependency order.
2. **Shared family tasks.** Family lists that every member can edit, for household chores, family projects, travel and weekend plans. Updates sync in real time.
3. **Project tasks.** Lists marked as projects (lawn & garden, home renovation, vet business, long-term planning), with dependencies, automatic scheduling, a timeline and conflict warnings.
4. **Dependency and scheduling engine.** A DAG of tasks with day offsets (§6).
5. **Voting and tokens.** Family boards with weekly tokens that **roll over** (§7).
6. **Combined view.** All private and family tasks in one place, color-coded, with filters and sorting (§8).
7. **Chat commands.** Typed commands for common actions (§9).

Multi-device access and mobile layout come free with Firestore sync and a responsive UI, so they're part of the MVP.

### 3.2 Future ideas (not MVP, but don't design them out)

Built since the MVP (§13): checklists, notes, sharing with chosen people, texting, Google Calendar import with refresh, dark mode, Settings.

- Screens for managing accounts and roles (today: Firebase console)
- Google sign-in
- Reminders and notifications (web push is free, but it needs a service worker and a sender; the Apps Script could be the sender)
- Recurring tasks, such as watering schedules and monthly flea meds
- Voting on tasks and a "voting weight" sort for tasks
- Offline-first caching (Firestore offline persistence)
- Capacitor wrapper for Android/iOS
- Google Calendar export (read-only `.ics`)

## 4. Architecture

```
Browser (React + TypeScript + Vite SPA)
  ├─ UI components
  ├─ Scheduling engine (pure TS, unit-tested)
  ├─ Command parser (pure TS, uses chrono-node for dates)
  └─ Firebase JS SDK ──► Firebase (Spark): Auth + Firestore + Security Rules

Browser ──► Turbify PHP Wordle API ──► Firebase Auth + Firestore (service account)
Turbify: serves static files and wordle.php at align.itsallonesong.com
```

- **Routing:** use hash routing (`/#/tasks`) so Turbify needs no rewrite rules.
- **Firebase config** sits in the client bundle. That's normal and safe; the security rules protect the data.
- **Authorized domains:** add `align.itsallonesong.com` (and `localhost`) in Firebase Auth settings.
- The subdomain must have HTTPS.

## 5. Data Model (Firestore)

### 5.1 `household/main`

A single document.

```ts
{
  name: "Nelson Household",
  members: {
    [uid]: {
      role: "member" | "viewer",          // console only
      displayName: string,
      color: string,
      bot?: true,                         // the calendar-sync account (console only)
      defaultVisibility?: "private" | "family", // own Settings: default for new lists and quick adds
      phone?: string,                     // own Settings: mobile number for "text <name> …" (≤ 24 chars)
    }
  },
  pets: [{ id: string, name: string, kind: "dog" | "cat" | "bird" | "fish" }],
  weeklyTokens: number,        // default 10
  tokenStartDate: Timestamp,   // first grant week
  groups?: { parents?: uid[] } // "Parents" sharing shortcut (Settings). Once set, only a parent can change it.
}
```

### 5.2 `lists/{listId}`

```ts
{
  name: string,
  kind: "list" | "project" | "checklist" | "notes" | "links",
  visibility: "private" | "family" | "shared",
  sharedWith?: uid[],           // only when shared: 1–20 people, always including ownerId
  audience?: "parents",         // shared with the Parents group (shown as "Parents" rather than "Chosen people")
  ownerId: uid,
  viewerVisible: boolean,       // family lists only (false otherwise)
  defaultContext: "family" | "work",
  createdAt, updatedAt
}
```

- **Kinds:** `list` and `project` hold **tasks** (projects add dependencies, the timeline and recalculate). `checklist` holds things to tick off that aren't tasks (shopping, gifts, people to call). `notes` holds reference info (title + text). `links` holds bookmarks (name, address, optional note, and a `Home/Utilities`-style category that nests into a collapsible tree). Checklist items and notes are stored in `tasks` (same rules and copied fields) but are kept out of every task view, chat command and the scheduling engine (`DataState.listItems` vs `tasks`).
- **Privacy:** `private` = the owner only; `family` = every member (and viewers if `viewerVisible`); `shared` = exactly the people in `sharedWith` (members can edit; viewers in it can read).
- **The five choices** (`utils/audience.ts`, `AudiencePicker`), the same everywhere (lists, goals' view and log, the Settings default): **Only me** = private; **Parents** = shared + `sharedWith` = owner ∪ Parents group + `audience: "parents"`; **Family** = family, `viewerVisible: false`; **Chosen people** = shared; **Everyone** = family, `viewerVisible: true`. The default everywhere is **Everyone** (`members[uid].defaultVisibility` may be private / parents / family / everyone). The UI never names grandparents: view-only accounts are "anyone with view-only access". Voting boards are household-wide, so they offer Family / Everyone only.

### 5.3 `tasks/{taskId}`

```ts
{
  listId: string,
  // Copied from the list so that queries and rules don't need a lookup:
  visibility: "private" | "family" | "shared",
  sharedWith?: uid[],               // only when shared; equals the list's
  ownerId: uid,
  viewerVisible: boolean,

  title: string,
  notes?: string,                   // for a note: its text
  priority: 1 | 2 | 3,              // 1 = high
  status: "todo" | "doing" | "done" | "canceled",  // done and canceled are both "finished"
  context: "family" | "work",       // e.g. vet business = work
  assigneeId?: uid,
  for?: string[],                   // member uids and/or pet ids

  startDate?: string,               // "YYYY-MM-DD" (days only)
  durationDays: number,             // default 1
  targetDate?: string,              // deadline, "YYYY-MM-DD"
  dependsOn: [{ taskId: string, offsetDays: number }],
  conflict?: string,                // set by the engine, e.g. "starts before prerequisite"
  calendar?: { eventId, time?, location?, link? },  // set only by the calendar sync (§5.5)
  finishedOn?: string,              // "YYYY-MM-DD" it became done/canceled (withStatus); cleared if reopened
  pushedFrom?: string[],            // days it was pushed off with "⏭ next day"
  url?: string, category?: string,  // links lists only

  createdBy: uid, createdAt, updatedAt   // createdAt orders checklist items
}
```

- Dependencies are stored **only** in `dependsOn`. There's no separate collection. "Waiting on" / "Unblocks" / "Needed by" are computed from it (a prerequisite is satisfied when finished: done or canceled).
- If a list's visibility, sharing or owner changes, the client updates the copied fields on its tasks in **one batch** (`updateList`; `copiedFields` in `src/firebase/db.ts`).

### 5.4 Voting

```
boards/{boardId}                        { name, viewerVisible, createdAt }
boards/{boardId}/items/{itemId}         { title, category?, status: "open" | "chosen" | "archived", createdBy, createdAt }
boards/{boardId}/items/{itemId}/votes/{uid}   { uid, tokens: number, updatedAt }
```

- Starter boards: **Movies & Shows**, **Restaurants & Meals**, **Weekend Activities**, **Travel Plans**. Members can add more.
- Found in the menu under **Voting** and on Today in **More… → Voting** (`VotingSection`). A board has **💬 Text about this board** (the same `TextForm` as tasks: pick a person, add a note, Messages opens with "Voting: <board>" and its link, `boardLink`), to bring someone to it who doesn't open Align often; each item has its own Text about this and comments, and the board has a Discussion.
- **Voting or a pick list?** Voting is for a **decision**: a set of options, everyone spends weekly tokens on the ones they want, the top one is chosen and its tokens are spent (house color, where to go for spring break). A **pick list** (§5.8) is for a **standing collection you choose from again and again**: everyone rates titles 1–5 once, and Tonight ranks them for whoever is there (what to watch tonight, the next family read-aloud).
- Totals are **computed in the client** from the `votes` subcollection. Nothing stores them.

### 5.5 Google Calendar import

The family Google Calendar is copied one way into a family list named **Family Calendar** by `scripts/apps-script/calendar-sync.gs`. Setup steps are in that folder's README.

- **Runs in Google Apps Script** (free) under the account that can see the calendar, on a 15-minute trigger, and on demand when a member taps **↻ Refresh calendar** (the script is also published as a web app; its `doPost` checks the Firebase ID token with `accounts:lookup` and household membership, skips taps within a minute, and shares a lock with the trigger). Align itself still has no server code.
- **Auth:** the script signs in to Firebase Auth's REST API as a dedicated **calendar-bot** account. That account is a normal `member` in `household/main`, with `bot: true` so the UI hides it from people pickers. The security rules apply to it unchanged.
- **Reads** use the Advanced Calendar service (`Calendar.Events.list`, `singleEvents: true`, read-only scope). Event ids are stable when an event moves, and each instance of a recurring event has its own id.
- **Each event becomes a task with id `gcal_<eventId>`:**
  - `startDate` and `durationDays` follow the event; all-day ends are exclusive, and timed events use the calendar's time zone.
  - `calendar: { eventId, time?, location?, link? }` holds the event details; `link` is the event's own Google Calendar page (`htmlLink`).
  - New tasks get the list's copied fields, `priority: 2`, `status: "todo"`, and `createdBy` set to the bot.
- **The sync owns `title`, `startDate`, `durationDays` and `calendar`.** Updates use an update mask limited to those fields, so status, notes, priority, assignee, `for` and dependencies set in Align survive.
- **Time zone:** times and dates use the `TIME_ZONE` script property, or else the script's zone from `appsscript.json`. They never use the calendar's own zone setting: the family calendar turned out to be set to UTC, which showed 4 PM events as 8 PM.
- **Removals:** an imported task whose event is gone is deleted only if its date falls inside the sync window (7 days back to 8 weeks ahead). Tasks family members add to the list by hand are never touched.

### 5.8 Pick lists (`lists` kind `picks`)

What to watch / play / read: a list (kind `picks`, `pickKind`: shows, movies, theater, music, books, games, other) whose items are task docs in `listItems` with `ratings: { uid: 1..5 }` and `watched: ['YYYY-MM-DD', …]`, plus the usual details and comments.
- **Ratings:** any member who can see an item may set (or clear) only their own stars and add / remove watched days, even when only the owner edits the list (a separate task update rule). View-only accounts see ratings but don't rate.
- **Tonight** (`utils/picks.ts` `rankPicks`): for the people ticked as here (remembered per list per device), score = 0.6 × average + 0.4 × lowest, unrated counting as 3 ("least misery"). Watched in the last 30 days: left out ("resting"); within 180 days: up to a star lower, fading back. Top 3 shown; **Pick for us** (`pickOne`) is a weighted random choice among the top 5 (score² + 0.25); "✓ Watched tonight" records the day.
- The list itself sorts by Tonight, Rating, Newest or A–Z. Tapping a title opens the usual entry panel with your stars, everyone's ratings and the watched days.

### 5.9 Flashcards (`lists` kind `cards`)
Items are cards: title = front, notes = back, plus `results: { uid: { known, right, wrong, last } }` (each person's own; any member who can see the set may write only their own, like pick-list ratings). The page opens on Study; the card list (with your ✓ / ✗) folds under “Cards (n)”, and its Edit shows the add / import form plus Export and Edit list (an empty set opens ready for adding). Study in order, shuffled (a short shuffle animation), or only ones not known yet; tap anywhere on the card (`RevealCard tapAnywhere`: the reveal button stretches over it) → Got it (a quick sparkle at the button, `celebrate({ small: { run } })`, bigger with each right answer in a row; a miss quietly restarts the run; every card right, 3 or more, ends with the full burst and "All N right!") / Not yet; a summary offers the missed ones again; after turning, the page scrolls the Got it / Next buttons into view if a map pushed them off screen (a ResizeObserver for a few seconds, since a map can load late), and a new card scrolls back to its top. **Leaderboard** per set, like with like: only checked answers count. **Challenge**: 10 random cards with answers, choices always shown, no turning or skipping, timed; the best round per person (more right, then faster) is saved to `cardBoards/{listId}.scores.<uid>` (rules: own key only, sane numbers; test). **Mastered**: cards picked right in multiple choice at least once (`results.<uid>.mc`). Self-marked Got it doesn't count. **Choices** on a card you're stuck on (or **Multiple choice** for the set, by Start, per device) offers four answers (`choicesFor`: other cards' answers, topped up with nearby places' names / capitals via `nearbyAnswers` for small sets; a right pick sparkles, a wrong one shows the right one; Next records it). **Maps for geography cards** (`utils/geo.ts`, `utils/topo.ts`, both tested; `PlaceMap`): a card naming a country or US state (or its capital; aliases like Ivory Coast, Burma, DRC; Georgia / Washington settled by whether the set is mostly states) gets Show map on the front (its continent or the lower 48, the place filled, neighbors outlined, no words; a ring for tiny places) and on the back a labeled map (zoomed, the capital the card names marked, neighbors named), Borders: …, and Learn more (Wikipedia's free summary API, two sentences + link). Map first (sets with 3+ places) shows only the map. Shapes: world-atlas countries-50m and us-atlas states-10m (Natural Earth, public domain), fetched as files only when a map is first shown; names, aliases, continents, label points and every capital (taught one first) in `src/data/geo-meta.json` from `scripts/build-geo.mjs`, loaded when a set opens; Start over clears your results. Import from pasted text or a file: `front | back`, tab-separated, `Q:`/`A:` lines, JSON, or YAML (`front`/`back`, `q`/`a`, `term`/`definition`, or `cards:`); the YAML reader (js-yaml) loads only when needed (`utils/flashcards.ts`, tested).

### 5.10 Contacts (`lists` kind `contacts`)
Items are people: title = name, `contact: { phones[], emails[], addresses[] (each { label: mobile|home|work|other, value }), org, jobTitle, birthday }`, plus notes / links / pictures / comments. The list page searches name, company, numbers (digits too), emails and addresses, with one-tap call / text / email; the panel's view links phones (`tel:`, and `sms:` to text), emails (`mailto:`) and addresses (Google Maps). Import: vCard (.vcf: Google, Samsung, iPhone, Outlook) or Google / Outlook CSV; duplicates within the file and against the list are merged (same name, email, or last-10-digit phone), so importing each source consolidates them. Export: vCard 3.0 (`utils/contacts.ts`, tested). Rules: kind `contacts`, `contact` map. `contact.tags` (free words, several per person; `cleanTags`, starter suggestions incl. Christmas List) come from vCard `CATEGORIES`, Google `Labels` and Outlook `Categories`, merge on import, and export. Filters (`ContactTags.tsx`): list and tag chips, All by default, remembered per device; any chosen tag matches, plus No tag. With a search or filter on, Export saves those people as vCard or CSV (`contactsToCsv`: one row each, for mail merges). Today has a folded Contacts section (`ContactsStrip`) with the same filters; a tag alone lists everyone with it; 8 shown, then Show all; “All contacts” opens the list page.

### 5.11 Family map (`locations/{uid}`)
One document per person sharing: `{ lat, lon, acc, batt, tst (ms), trail: [{lat, lon, tst}] (24 h, ≤100), off, updatedAt }`. OwnTracks on each phone posts (HTTP mode) to the Apps Script web app with `?loc=<uid>.<HMAC>`; `location_` checks the signature (LOCATION_SECRET or VOICE_SECRET) and writes as the helper account. Align gets the key from the script (`action: 'locationKey'`, after checking the ID token and membership) and offers a one-tap `owntracks:///config?inline=` setup link. `#/map` (`FamilyMap`, Leaflet loaded lazily, OpenStreetMap tiles) shows pins (faded after 2 h), accuracy, trail, Directions, and your own Set up / Pause / Delete. Rules: members read; the person writes (pause/resume) or deletes theirs; the helper (`bot: true`) may write a member's only while `off == false` and can't change `off`. **Places and alerts:** `places/{id}` `{ name, lat, lon, radius (25–5000 m) }` (members). `location_` checks each report (`placeChanges_`: enter at ≤ radius, leave beyond radius + max(30, min(accuracy, 150)) m; no events on the first report, for a place created since the last report, or from a fix worse than 500 m) and keeps `inside` and the last 20 `events` on the location doc. `alertPrefs/{uid}` `{ rules: [{ person|'*', place|'*', enter, leave }], push: [FCM tokens ≤10], email, emailOn }` is the owner's alone (the helper reads all); `sendAlerts_` notifies matching people (never about themselves) through FCM HTTP v1 (an OAuth token from the service account in `FCM_SERVICE_ACCOUNT`, signed RS256 in the script) as data messages that `public/sw.js` shows, and by MailApp email. The app gets a token with `firebase/messaging` + the VAPID key, registering `sw.js` (no fetch handler, nothing cached). **Bad fixes:** `locationVerdict_` (Apps Script) rejects fixes worse than 250 m while the last good one is < 30 min old, holds a jump faster than 70 m/s (beyond both accuracy radii) as `pending` until the next fix confirms it (both join the trail) or replaces it, and drops (0, 0); trail points keep `acc`. A phone resending the same fix adds nothing to the trail (the doc is still saved, so `updatedAt` records the check-in); when the check-in is recent but the fix is over 6 h older (`stuckSince`), the map and Today say the phone isn't getting new locations, with the iPhone settings to check (OwnTracks Location: Always, Background App Refresh, Low Power Mode). The map's `cleanTrail` hides poor and spike points (and repeats) in older trails and shows a rough current fix faded with a dashed circle. Setup: `scripts/location/README.md`.

### 5.12 Gift lists (`lists` kind `gifts`) and related notes
A gift list is for one person: `recipientId` (a member, incl. yourself for a wish list) or `recipientName` (anyone else). Made for another member, a new list starts **hidden from them** (shared with every other member; the editor says so, and adding them under Who can see it shows it); then the page drops the secret-idea option, since the whole list is a surprise. Made by the recipient (a wish list), it's seen by the family, who claim and add secret ideas. Items are entries with `gift: { qty, color, size }`, details in `notes`, links / pictures as usual. **Secrecy is in the rules, not the app:**
- **Secret ideas** live in a hidden companion list (`giftSecret: true`, `secretOf: <gift list>`, shared with every member except the recipient; the rules refuse a companion whose `sharedWith` includes them). Others see it merged into the gift list (badge "secret idea"); it's never in the menu.
- **Who claims:** any household account, view-only ones too (an extended family coordinating gifts); secret companions and lists hidden from a recipient are shared with every account but theirs, viewers included. `sharedWith` allows up to 50 people (was 20). View-only accounts may also add ideas (rules `viewerGiftList`): always to a secret companion (they may create it), and to the list itself unless its editAudience is narrower than Family / Everyone; they change or remove only ideas they created (`ownGiftIdea`), may store pictures, and get no writes anywhere else.
- **Claims** are `giftClaims/{itemId}_{uid}`: `{ listId, itemId, recipientId (uid or "name:…"), claimedBy, title, qty, bought, note }`. Read by household accounts except the recipient (queried `where recipientId == <recipient>`); written only by the claimer, for an item of that list, with the list's real recipient, never by the recipient. One claim per person per item; quantities add up (`claimState`).
- Comments on a gift idea are visible to the recipient (the panel says so); claim notes are for surprises.
Today → **Gifts** (`GiftsStrip`): what you're getting (tick Bought) and each list's open count. `utils/gifts.ts`, `firebase/gifts.ts`, tested.

**Related notes** (`noteIds`, ≤10, any task or item): link notes you keep (sizes, brands, paint colors) instead of copying them. `RelatedNotes` shows each opening in place; `NotePicker` in the edit forms warns when a note is seen by fewer people than the entry.

### 5.13 Investing (`investmentLists/{id}`)

Each member's investment lists and a separately shareable market scanner feed — private by default, never advice. Today has
an **Investing** section (`InvestingSection`, in More… to start) where you create independently collapsible lists,
type ticker symbols or import a broker
portfolio CSV (E*TRADE's "Download → Spreadsheet" works; `parsePortfolioCsv` finds the header row, sums lots, averages
the price paid). `investmentLists/{id}` holds `{ ownerId, name, kind: holdings | overreactions, symbols (≤100),
positions: [{ symbol, qty, paid? }] (≤200), visibility, viewerVisible, sharedWith?, audience?, updatedAt }`, written
only by its owner. The existing five-choice AudiencePicker controls each list separately, including named viewers.
Opening Investing as a member transactionally creates missing `holdings_{uid}` (migrating legacy symbols/positions)
and `overreactions_{uid}` defaults without deleting legacy data. Viewers never create lists. All Overreactions lists
sort last. Only server-confirmed list snapshots are emitted, so nested result listeners never race a pending create.

A free Google Apps Script (`scripts/market-scanner/`, a sibling of the calendar sync) signs in as the household's
helper account every 4 hours and writes kind-specific documents under `investmentLists/{id}/data` (bot-only writes;
reads inherit the current parent's audience):

- **`summary`** — `{ day, generatedAt, holdings: [{ symbol, name, price, change1d, change5d, low52, high52, flags, news }] }`:
  today's look at their stocks, with flags (`holdingFlags_`: ±5% day, ±10% week, within 5% of the 52-week ends) and
  Google News headlines. Positions show qty, price paid and change since.
  Expanded details add trailing/forward P/E, industry, distance from the closing high and range position (price
  context, not intrinsic valuation). List-local peers require at least three other same-industry stocks with positive
  forward P/E; the median and premium/discount are not industry-wide or ten-year comparisons. Valuation fetch failures
  are explicit. The first 100 combined symbols refresh; larger lists receive a note.
- **`watchlist`** — the post-earnings dislocation screen, a three-stage funnel over US mid-caps ($2B–$50B, built from
  Nasdaq Trader's symbol directory + Yahoo market caps, rebuilt weekly): (1) fell 15–40% in 5 trading days on
  >$10M/day traded with an earnings report in the last 10 days (judged from Yahoo's next scheduled earnings date:
  right after a report it sits ~a quarter out, `postEarnings_`); (2) fundamentals from Yahoo quoteSummary
  (`factsFromSummary_`): quarterly YoY revenue growth, free cash flow and margin, net debt/EBITDA, trailing and
  forward P/E, and Yahoo's 6-month insider purchase count; (3) a 0–100 score (`scoreCandidate_`: growth 25, FCF 20,
  balance sheet 20, valuation — the forward P/E's discount to trailing — 15, insiders 10, sentiment 10) and, with a
  free Gemini key, a one-page note (why it fell, did the fundamentals change, historical analogs, bull / bear case,
  recovery estimate). Candidates scoring ≥ 60 are kept (≤ 10); most passes find none, and the doc says so.
- **`status`** — per-list, bot-written progress with stage/execution, universe/cursor, queued/qualified counts,
  last slice timestamps/work, last completed pass and tracked failure counts. It contains no holdings or credentials
  and inherits the same audience. `scanStatus` publishes a read-only state snapshot; normal runs checkpoint state
  before publishing status. Existing `SCAN_STATE.*` keys and cursor/queue are preserved when upgrading mid-pass.
  UI percentages are phase-specific (sizing/screening), not a claimed overall completion probability or ETA.
  Holdings summaries include `generatedAt`, `priceErrors`, `valuationIssues`; each valuation has a checked timestamp
  or an explicit source/missing-field reason. P/E also reads `summaryDetail`, not just EPS/key-statistics fields.

The 6-minute Apps Script limit is handled by scanning in slices (state chunked in Script Properties); a full pass
takes a day or two, which suits a 5-day-drop screen. Data sources are all free: Yahoo chart endpoint (Stooq fallback),
Yahoo quoteSummary (cookie + crumb), Nasdaq Trader symbol files, Google News RSS, Gemini free tier. SEC EDGAR can't be
used: it requires a contact User-Agent and Apps Script's UrlFetchApp always sends its own fixed one, so the SEC
answers 403. Pure helpers tested in `tests/apps-script/market-scanner.test.ts` and `src/utils/investing.test.ts`; the
whole pipeline runs against the emulators with canned market data in `npm run test:scanner`. Rules + tests:
`investmentLists/{id}` owner-edited, audience-read, bot-readable; nested results inherit that audience. Only holdings
lists accept summaries and only Overreactions accept watchlists. Legacy `investing/{uid}` stays private and supported
for unmigrated accounts. Owners alone see fallback legacy results until the updated scanner refreshes new lists.
Sharing never grants access to the old private document. Scanner state/cursors are preserved; updating needs no reset.
Scores and AI recovery estimates are uncalibrated research aids, not measured probabilities.

### 5.15 Periodic table (no stored data)
- `#/elements` (`components/Elements/ElementsView`): the 118 elements in the usual 18-column layout (lanthanides and
  actinides in rows 9–10), colored by family; tap a family chip to light it; find by name, symbol or number; tap an
  element for `ElementDetail` (facts, a Wikimedia photo with its credit folded under it, a two-sentence summary, its
  family's strip (its own row for the big transition-metal family) and traits, Wikipedia link, ‹ ›). Picking an element
  changes the address (`#/elements/Cu`) without jumping the page to the top.
- Data: `src/data/elements.json`, built by `scripts/build-elements.mjs` from Periodic-Table-JSON (CC BY-SA 3.0, from
  Wikipedia), loaded only when needed. Families are assigned by group first (halogens and noble gases are their own
  families); `FAMILIES` (traits) and `GLOSSARY` are Align's own short summaries; glossary words in any text are tappable
  (`GlossaryText` / `Term`).
- **Flashcards** (`utils/elementCards.ts`, `ElementDecks`, `ElementAnswer`): "Make the flashcard sets" creates five
  `cards` lists ("Elements 1: Symbols" … "Elements 5: Which is which", visible to everyone, owned by whoever made them)
  for the chosen elements (`STARTER_FAMILIES`: the noble gases, halogens, alkali and alkaline earth metals a class
  starts with; `EVERYDAY`); again adds only missing cards. Cards stay plain front/back text; `readElementCard`
  recognizes them by wording, so the answer side shows the mini table, the family's row and traits, and
  `elementChoices` deals the wrong answers (look-alike symbols, nearby numbers, other families; for "Which of these is
  a halogen?" only other families' elements, and those cards always show choices).
- Today: the `elements` panel (Periodic Table): element of the day, its most telling sentence (`keySentence`), the mini
  table with it marked. In the default layout's Fun group.

### 5.16 Glider and play time (`play/{uid}`)
- Glider (`games/glider.ts` physics, unit-tested; `components/Games/GliderGame.tsx` draws it on a canvas): an original
  side-scroller, a paper plane between cloud towers; tap or Space to lift. In the game catalog (`glider`), no scores
  or challenges in Firestore; your best is kept with your play time.
- Play time: `play/{uid}` `{ seconds (0–900), seen (element numbers already counted), best, updatedAt }`, only your own
  (rules). Earned (`utils/play.ts`, in transactions in `firebase/play.ts`): a finished flashcard round of 5+ answers
  = 60 s + 5 s a card after 5; a Challenge round = 90 s; an element opened the first time = 10 s; capped at 15
  minutes. Spent while flying (saved every 10 s and at each crash). Out of time, `EarnMore` lists flashcard sets and
  the periodic table. Today: the `game:glider` tile shows your play time; in the default Fun group.
- Also earned once a day each (`DAILY_EARNERS`, `play.daily` `{ day, done }`, rules ≤ 30 ids): opening an answer in The
  Daily (word, quote, science fact, Mini Philosophy, something to think about, riddle, math, chess, poker, pets,
  animal, pictures; 15 s; only today's Daily) and finishing Wordle of the day (60 s). `EarnMore` is a checklist of
  links (The Daily page `#/daily`, Wordle, each flashcard set, the periodic table), hiding Daily items turned off in
  Settings. Family leaderboard: `gliderBest/{uid}` `{ best, at }`, readable by the family, written by its owner when
  `spendPlay` records a new best.
- Wordle of the day, finished: Share your result (`ShareResult` in `WordleGame`) sends an Inbox message (kind `game`,
  title `shareTitle`: "Wordle 3/6 · 2026-11-17", text `shareGrid`: colored squares, no letters, link to today's
  Wordle) to one person or everyone; the Inbox shows the squares and Play.

### 5.17 View-only accounts (extended family), widened 2026-11-17
- `viewer` accounts may create lists of kind `gifts` only (rules: list create/update require `isMember() || kind ==
  'gifts'`), and `canRead` / `canWrite` give them what they own (an entry's owner is always its list's, `validTask`).
  The app loads their own private and family lists (`visibleQueries`), `canEditTask` lets them edit what they own,
  and the list editor offers only Gift list (default audience Everyone). They play: `app.canPlay` (members and
  viewers, not the bot) opens the games, Wordle (`wordle.php` accepts viewers as players and recipients), Glider,
  flashcards (their own `results` only, a separate rule; no ratings), card and game leaderboards, game invitations
  both ways, and Inbox messages. The family map stays members-only (it would need the location setup and add reads).

### 5.18 Languages (no stored data beyond flashcards)
- `utils/phrases.ts`: 15 everyday phrases each in French, Mandarin Chinese (characters + pinyin) and Japanese (kana /
  kanji + romaji). `#/languages` (`LanguagesView`) lists them with 🔊 (`hooks/useSpeech.ts`: the Web Speech API, the
  device's own voices, rate 0.8; greyed when the device has no voice for the language) and makes one `cards` set per
  language (`phraseCards`: both ways round, Everyone can see it). In flashcards, `readPhraseCard` recognizes them:
  🔊 on the front of "What does … mean?" cards, `PhraseAnswer` on the back, `phraseChoices` from the same language
  and direction.
- Also this round: finishing Wordle of the day announces itself (`announceDailyWordle`: everyone but the bot, once a
  day per device, score + time + squares + `rankingLine` from today's `gameScores`), replacing Share your result;
  solving Lights Out, Tower of Hanoi or Picture Slider earns 30 s of play time once a day each.

### 5.19 Gift ideas and notes (no new fields: `noteIds` on the idea)
- **Make it a note…** (a gift idea you can edit, with a description, links or pictures; `MakeItANote`): moves the
  description, links and pictures, plus size and color as a line (`noteFromGift`; not how many, price, rank or
  claims), into a new note in a notes list you can edit (last one remembered on the device), then clears them on the
  idea and links the note (`giftAfterMove`). Stored pictures move by reference, not deleted.
- **Add to a gift list…** (a note; `AddToGiftList`): an idea named like the note on a gift list you can add to
  (`canAddIdeas`, not secret companions), linking the note; the note lists the gift ideas that link it ("On gift
  lists"). Both warn when the note reaches fewer people than the gift list (`noteReachWarning`: e.g. a Family note on
  an Everyone list, which relatives can't open).
- Linked notes (`RelatedNotes`) now show all of the note (text, links, pictures), open from the start on a gift idea
  whose own details are empty.
- Today's default (`defaultTiles`) now has Wordle of the day in Fun and Gifts on the main page above To Do.

### 5.20 Home cleanup and Wordle results (2026-11-25)
- **Home** is the Today page's name in navigation: the page bar's colored ↩ Home button (was "Back to Today"),
  tapping "Align" in the top bar, the Library's "Home (Today)". The date header stays.
- **Folders inside folders** (`utils/tiles.ts`): groups are folders; one named `Info/People` is in Info. The list
  stays flat (a group runs to the next heading, an end line or More…), so older arrangements read the same.
  `folderTree` builds the nesting (a folder whose parent is missing shows with its whole name), `addSubgroup`,
  `moveToFolder`, `renameGroup` (children follow), `removeTile` (children move up a level). Home draws a folder as
  one line (📁, name, count, a peek at what's in it, ›), closed by default (open ones per device:
  `align-home-open-folders`). Arrange indents by depth and adds "Move to" (folders, Home, More…) and "New folder
  inside".
- **One line per tile**: Weather is a tile (`panel:weather`, an AUTO_TILE at the top; the header button is gone);
  Wordle of the day and Glider are SectionHeader rows with a status (`.tile-status`); a list tile's entries are
  indented under it. Calendar actions are two icons (📅, ↻).
- **When something's new** (`members.<uid>.todayWhenNew`, rules ≤ 60): Inbox, Goals, To Do and Wordle of the day can
  leave Home while nothing's waiting (`useWaiting`: unread messages, goals not met today, today's tasks, your board
  for today's Wordle not complete); they wait at the top of More….
- **Find anything** (`FindAnything`, top of the More… sheet): every page as a tap before typing (`useLibraryPages`,
  shared with the Library), pages, lists and entries (`searchAll`) as you type, and "See everything" carries the
  words to the Library, whose find box now finds entries too.
- **Goals**: a round tick (done or not) and +1 (tallies) log in one tap on the summary line; + is a one-line quick
  add (done or not, or N times a day; Everyone sees, only you log; More options opens GoalEditor with the name); the
  family's goals are one line per person ("2 of 3 done"), opening to their goals indented.
- **Wordle**: the page is today's puzzle, then the day's results (`WordleDailyResults`, `dailyStandings`: solved by
  guesses then time, missed, gave up, playing, not played with Remind, once per person per day on this device), then
  Challenge someone. wordle.php writes `wordleDailyBoards/{date}_{uid}` (colors only: C / P / A rows; family reads,
  only the server writes); everyone's squares show once you've finished. Results go as a notification only to people
  who haven't finished that day's puzzle; the rest get it quietly (`pushed: true` at creation, allowed only for
  `result`) with "See results" (`…/results` on the link).
- **Notifications follow who's signed in**: a phone turned on under several accounts goes only to the last one signed
  in on it (`devices/{sha256(token)}` = { uid }, written by `claimDevice` on sign-in and when turning notifications
  on; the Apps Script's `deviceIsFor_` skips a device claimed by someone else; unclaimed devices get everything, as
  before). Only someone who turned notifications on for that phone takes it over: opening Align as a child who never
  did (Switch to) leaves it with whoever had it.

### 5.21 Getting around: a kind of list on its own page (2026-11-26)
- `#/kind/<Section>` (`KindView`): the lists of one menu section (Gifts, Notes, Links…: `SECTIONS`, `listsInSection`
  in `utils/menu.ts`, shared with the Library), one `ListRow` each (icon square, name, "for Wife · 3 ideas ·
  Everyone", ›, 📌), + New. A list page's breadcrumb is now "‹ Gifts" (a pill) to that page instead of the Library
  scrolled to the section; ↩ Home stays on the right.
- The Library's header (name, New list, ↩ Home) and find box stay pinned below the top bar (`.library-top`, sticky at
  `--top-bar-h`, which TopBar measures); it has no separate page bar.
- Home's Gifts tile shows its lists as indented `ListRow`s (`.tile-body`), like a folder's tiles.

### 5.22 Gifts: several of one, chipping in with real money, one-tap wish list (2026-11-26)
- Several of one (gift.qty > 1): "I’ll get one" claims 1; − / + on your claim (up to what's still open);
  `qtyLine`: "1 of 2 still needed" / "All 2 taken"; others' badges say "Linda is getting 1".
- Group gifts: gift lists may carry `payTo` { paypal?, venmo? } (PayPal.me / Venmo names, rules: ^[A-Za-z0-9_.-]{1,40}$,
  gift lists only; set in the list editor, `cleanPayName`). After pledging, `payLinks` opens PayPal.me (amount) or
  Venmo (amount and note) to send it person to person; "Mark sent" reuses the claim's `bought`. Align never holds
  money (no payment provider, no fees).
- `MakeWishList` (Home's Gifts and the Gifts page, until you have one): `makeWishList` creates "<name>’s wish list"
  for you, Everyone, and opens it with Add an idea open (`ADD_IDEA_KEY`, once).

### 5.23 Daily logic puzzles and the Wordle page order (2026-11-27)
- `games/logic.ts`: Trail (a Hamiltonian path, numbers on its start, end and every few squares), Balance (a 6 × 6 binary
  grid: halves per line, no three in a row, 8 givens and 7 = / × edges), Star Fields (7 stars, one per row / column,
  none touching; areas grown from each star) and Blocks (a random cut into rectangles of 2–8 squares, a number in each).
  Sum Up (`makeCombine`: one number split in halves into neighboring squares until the grid is full, so undoing the
  splits always finishes it; equal neighbors combine; 3 / 4 / 5 square grids, score seed `<date>-<size>`).
  Seeded by `daySeed(game, date)`: everyone gets the same puzzle that day. Answers are checked by the rules, not
  against the solution the puzzle was made from, so any rule-following answer counts. Original takes on classic
  genres (path, binary, star battle, rectangles), with their own names and look.
- `LogicGames.tsx`: a shared frame (timer, Start over, today's family times from `gameScores` seed = date, best time
  per person via `recordGameScore`, `earnDaily` 30 s each) and a board per game. Rules: `timedGame` ids keep `best:
  { ms }` only, a faster time replaces a slower one.
- Wordle page: today's puzzle, Challenge someone (hidden while playing), then `WordleDailyResults`, which folds (card,
  and "N haven't played yet" with Remind, closed to begin with; `align-wordle-results-open`). The board keeps its
  compact size after finishing (no jump on a Z Fold).
- Daily set (`DAILY_GAMES`: Wordle, Trail, Balance, Star Fields, Blocks, Sum Up, Lights Out last), played at
  `#/games/daily/<id>` (route `daily`: the bar, and no Challenge someone; `#/games/play/<id>` is the game on its own).
  Home's Games has a green ▶ Play Daily. The bar's ‹ › name the games and go round. Every daily game shows
  `FamilyResults` (Wordle: `WordleDailyResults`, the same layout with the colored squares), with Remind for who
  hasn't played. One go per daily puzzle: the first Start is kept on the device (`align-daily-start:<id>:<seed>`,
  with hints; `:done` once solved), Start over clears only the board, and finished means Next daily or Practice
  puzzle (a random board, not saved). Hints (`trailHint`, `balanceHint`, `starsHint`, `blocksHint`, `combineHint`,
  `lightsOutHint`) take one correct step; results carry `hints` (rules: int 0–999) and rank fewest hints first
  (`scoreOrder` starts with 'hints'). 🧩 in Today's header (`DailyGamesButton`, with the number left) opens the daily
  games; `GameExample` draws a made-up example of each daily game for the Games page and Start screens. Earlier: Daily / ✓ badges on the
  Games page (✓ from `play.daily.done`, which each daily game sets once a day via `earnDaily`), "Play them" (the first
  not done: `nextDaily`), a link on Home's Games, and `DailyBar` on each (‹ previous, which of 7, next ›, a chip each).
  Lights Out and the logic puzzles wait for Start (board hidden, clock still), so looking ahead or skipping costs
  nothing. Each logic puzzle has its own help topic.

### 5.24 Family challenges (2026-11-28)
- `challenges/{id}`: { title, unit, goalIcon, createdBy, invited (everyone who can see it, creator too), players:
  { uid: { nickname, icon, color, start, goal, log: [{ at, v }], goalId?, joinedAt } }, status active | ended }.
  Rules: read if invited; each person writes only `players.<self>` (accept, settings, check-ins); anyone may remove
  themselves from invited; the creator changes title / unit / goalIcon / invited / status; `validChallengePlayer`.
- Progress is percent of each player's own goal (`utils/challenges.ts`: `percent` either direction, `ranked`,
  `trackPositions` with lanes so close icons don't hide, `milestonesPassed`, `overtaken`, `allFinished`, `series`).
- Home tile `panel:challenges` (auto-added just below the Inbox; hidden when you're in none): invitations (Accept →
  your part, No thanks), then each challenge: the track line, Show → bars, your name to check in (Undo last), Nudge,
  Graph (percent only), My settings, the creator's Edit challenge (end / start again). Page `#/challenges` (Library):
  New challenge, past ones. A check-in also logs your linked measure goal (made for you if you like: Weight).
  Inbox kind `challenge`: invitations, milestones (25/50/75/100%), "passed you", nudges.

### 5.7 `images/{imageId}` (pictures stored in Align)

```ts
{ data: "data:image/jpeg;base64,…",  // ≤ 1,000,000 characters (longest side ≤ 1600 px, JPEG quality stepped down to fit)
  width: number, height: number, createdBy: uid, createdAt }
```

- Added from any details section (**+ Add a picture**): the phone's own picker (photo library, camera or files) → `PictureEditor` (Original / Square / 4:3 / 3:4 / 16:9, drag to position, zoom, rotate) → `addImage` (returns the id at once, like `addTaskNow`). Entries keep `"align-image:<id>"` in `images` beside ordinary addresses (`utils/pictures.ts`); `<Picture>` shows either, and `PictureLightbox` shows one full screen.
- **HEIC** (iPhone / some Android photos): the browser's own decoder is tried first (Safari opens HEIC); otherwise `heic-to` (LGPL, loaded only for HEIC files, ~3 MB, its own chunk) converts it to JPEG in the browser. Other unreadable files get a message naming the file and its type.
- **Access:** any household account can `get` one by id, nobody can `list` the collection, so a picture is reachable only through an entry you can see. Never updated; the person who added it can delete it. Removing a picture and saving, or deleting a task / list / goal, deletes the stored pictures you added (`deleteRemovedImages`).
- **Free tier:** about 150–300 KB a picture against Firestore's 1 GiB, so a few thousand pictures. Cloudinary is now used only as the blog's temporary upload step; pictures uploaded to Cloudinary from Align before this keep working as addresses.

### 5.6 `goals/{goalId}`

Daily goals (not tasks): shown on each day they apply, logged per day, charted over time.

```ts
{
  name: string,
  kind: "check" | "tally" | "progressive" | "measure" | "total",
  unit?: string,                                 // "$" / "€" / "£" / "¥" are written in front ("$350")
  perDay?: number,                               // tally: taps per day (e.g. 8 glasses)
  progression?: { start, step, every, per: "day" | "week", min?, max?, from: "YYYY-MM-DD" },  // progressive; step < 0 goes down
  target?: number,                               // measure: fixed target; progressive: the goal it stops at; total: the amount to reach
  direction?: "down" | "up",                     // measure (lower / higher is better)
  weekdays?: number[],                           // 0 = Sunday; absent = every day
  visibility, sharedWith?, audience?, ownerId, viewerVisible, // WHO CAN VIEW: same five choices as lists
  editAudience?: "private" | "parents" | "family" | "shared" | "everyone",  // WHO CAN LOG (default private)
  editors?: uid[],                               // for Parents / Chosen people logging: owner + those people
  log?: { [day]: { done?, count?, value?, by?, note?, url?, imageUrl? } },  // one entry per day (~20 KB/year)
  archived?: boolean, createdBy, createdAt, updatedAt
}
```

- **Suggested amount** (progressive) on a day = `start + step × floor(days since from ÷ (every × 1|7))`, stopping at `target` (and older goals' min..max) (`utils/goals.ts`). Example: weight, start 200, step −1 every 2 days, goal 169.
- **Met:** check = done; tally = count ≥ perDay; progressive = value ≥ suggestion (≤ when it goes down); measure = at/below (or above) target; total = running total ≥ target.
- **Running total** (vacation savings): each day's `value` is what was added; `addToTotal` uses `increment()`, so several people adding on one day all count. The chart steps up toward the target.
- **View vs log:** viewers see the goal, chart, table and notes, read-only. The rules let the owner change anything; others who can log (`canLogGoal`: Family / Everyone = all members, Parents / Chosen people = `editors`) may change only `log` and `updatedAt`. The editor widens "who can view" to cover everyone who can log (`viewCoveringEditors`), so the normal visibility queries find the goal for them. Goals made before `editAudience` keep the old rule (anyone who could edit them).
- **Grouping** (`goalGroups`, menu ▸ Goals and the Goals page): My goals (only you log), Shared goals (others can log too), then "<Name>'s goals" (view only). The day strip shows only goals you can log.
- **Details:** any day's entry can carry a note, links and pictures (the shared details, as on every entry).
- `logGoal` writes only that day's fields (`log.<day>.…`), so two people logging a family goal don't overwrite each other.

## 6. Scheduling Engine

The engine is pure TypeScript with no Firebase dependency, so it's easy to unit test.

### 6.1 Rules

- Dates are whole days.
- `finish = startDate + durationDays - 1`
- A dependency `{ taskId: A, offsetDays: n }` on task B means that **B may start n days after A finishes**. So `earliestStart(B) = max(finish(A) + 1 + n)` across all of B's prerequisites.
  - Example: "Apply fertilizer" depends on "Armyworm treatment #2" with `+2`.
- **Cycles are rejected** when a dependency is added.
- A dependency may point to a task in another list, as long as the user can read it.

### 6.2 Conflicts

A task is in conflict when either is true:

- `startDate < earliestStart`: it starts too soon after a prerequisite.
- `finish > targetDate`: it misses its deadline.

Double-booking of a person is **not** checked.

### 6.3 Shifting

Shifting always shows a **preview** first. Then it applies the changes as one batched write.

- **Forward (push):** when a task moves later or grows longer, dependent tasks move later only as far as needed to satisfy their offsets.
- **Backward (pull), "meet new date":** when a task must finish by a date, its prerequisites move earlier only as far as needed.
- The engine changes only tasks the current user can edit. Any other affected task gets a conflict flag instead.

### 6.4 Timeline view

- Horizontal bars run from `startDate` to `finish`, with arrows for dependencies labeled with their offset (`+2d`).
- Dragging a bar starts a forward shift preview.
- Tasks in conflict are outlined in red.

## 7. Voting and Tokens

- Each member earns `weeklyTokens` every week, counted from `tokenStartDate`. **Unused tokens roll over** with no cap.
- `balance = weeklyTokens × weeksElapsed − Σ(my votes on items with status open or chosen)`
- Tokens can be moved or withdrawn while an item is `open`.
- When an item is marked **chosen** (we watched the movie), its tokens are **spent**.
- When an item is **archived** without being chosen, its tokens come back.
- Ranking sorts items by total tokens. The per-user bar shows each member's share.
- The client blocks overspending. The rules only check that users write their own vote document and that `tokens` is a whole number of 0 or more. This relies on the trust model in §1.

## 8. Combined View

**Personal panel styling** is stored in each member's `todayPanels` setting and synchronized to their devices. Settings accepts an independent color, curated sticker and Favorites photo background for Today, More and Shortcuts. Photo IDs are validated rather than accepting arbitrary URLs, and a translucent overlay keeps text legible. Tasks, list items and voting-board entries can each have a curated icon or emoji; the choice is stored on the entry and displayed in its list and details.

**Family games** includes a shared daily Lights Out board, a three-disk Tower of Hanoi puzzle, Picture Slider (`#/games`), and Wordle. Picture Slider uses a selected Favorites photo and a 3×3, 4×4 or 5×5 board. Its leaderboard is scoped to the photo ID and board size, and ranks by fewest moves then fastest time; invites preserve the same image and size. Wordle offers one shared daily answer and private-answer challenges for 2–12 letter words; results rank by fewest guesses then fastest time. The PHP API authenticates household members, keeps answers/progress in server-only Firestore collections and writes Wordle scores/invitations. Other games keep their existing client-side score and invitation flows. The app-wide pending-invitation strip names the game from the catalog, and a new personal best uses the shared `celebrate` effect.

Games is an Arrange Today section that can be placed on Today or More. Its Today section shows Invitations, Pinned Games, Live Wordle Updates and Search Games as a one-open-at-a-time accordion remembered on the device, plus a Show All Games action; the full catalog is searchable and games can be pinned or launched there. The full catalog has an explicit Back to Today control in the page bar.

The reveal settings separate the active picture from the queued next picture. Admins can replace the active board (confirmation resets progress and records the old picture) and independently choose or clear the next picture. Future work may let a configurable achievement policy award next-photo selection to a household member; candidate signals include goal consistency, completing the final reveal tile, flashcard progress, or game scores. The policy still needs agreed eligibility, ties, and timing before implementation.

- **Views:** Today (the start page, `#/`), Everything (`#/all`), My tasks, Family tasks, Work. They show **tasks only** (never checklist items or notes).
- **Colors** (left edge of each card; a color key is shown at the top):
  - Private = blue 🔒
  - Family = purple
  - Shared (chosen people) = teal 👥
  - Project = green (project lists use green regardless of privacy)
  - Finished (done or canceled) = gray, struck through
- Badges: Work, `for` chips, assignee, 📅 time for calendar events, ⏳ Waiting on …, Unblocks N, ✕ Canceled, conflict ⚠. In mixed views the list badge carries 🔒 / 👥 for non-family lists.
- **Filters:** list, context, `for`, assignee, priority, status (Not done / Any / To do / Doing / Done / Canceled), date range, **Ready to do only** (hides tasks waiting on an unfinished prerequisite).
- **Sort:** date (with clock time for calendar events: all-day, then timed in clock order, then untimed), priority, or dependency order.
- **Today is the anchor:** every other page has a **Back to Today** button at the top right (`PageBar`; list pages put it beside their breadcrumb, which no longer starts with Menu), and there's no bottom bar (Chat is the one chat icon in the top bar; the separate Quick add icon is gone: Chat takes "add task …", and n opens it ready). Today is **arranged per person**: a footer that stays at the bottom of Today (`TodayDock`) has **More…** and **Shortcuts…**, each opening a sheet above it (closed by its footer button again, its title, ✕, Escape, or a tap anywhere outside the dock, which still does what was tapped). More… holds the sections folded off the main page (`members.<uid>.todayMore`, section ids; default More: gifts, lists, links, projects, cards; **Arrange Today** inside it moves them; To Do always stays). **Add to Shortcuts** in a contact's or link's details puts it in the Shortcuts sheet (`members.<uid>.todayItems`, `TodayShortcuts`: one uniform list, call / text / email or open; **Reorder…** swaps those for ↑ ↓ ✕, saved in your order with `setTodayItems`; "Shortcuts" rather than "quick list" since a list is something else in Align). Every collection section (Contacts, Lists, Links, Projects, Flashcards, Gifts) has **+** in its header (an icon, so headers fit a narrow phone like a Z Fold cover screen): lists open the list editor with the kind preset (`editList(null, kind)`), links and people open `AddItemDialog` with a picker of the lists you can edit (last one remembered). A folded To Do shows only its header and Show (N); the whose chips and Also show appear only when it's open, and a filter with nothing today says so with an "All has N" button. One **whose** filter (`utils/whose.ts`, `WhoseChips`: All / Mine / Family / Shared; by responsibility since 2026-11-03: Mine = your private things plus family-visible ones only you can edit (`editAudience` private, or chosen editors of just you) or assigned to you (`isMine`, tested); Family / Shared = the rest by visibility, so each thing is in exactly one) is used by Tasks, Today's To Do (today's slice; "All tasks" opens the Tasks page), Goals (now a single menu item like Tasks) and Lists. Today's Contacts, Lists, Links (the bookmarks themselves: open in a new tab, ⓘ details, ☆ pin), Projects and Flashcards share one shape (`CollectionSection`): your pins (`members.<uid>.pinned`, list and item ids, per person, ≤200), search (+ filters), Show all; rows or cards for lists. The menu has one **Tasks** item (`TasksView`: All / Mine / Family / Shared, Work only when something is marked work; the old #/mine, #/family, #/work open it preset) and one **Lists** section for task lists (each with its audience icon). **Accent color** (Settings, this device, like the theme: `utils/accent.ts`, applied before first paint in index.html): eight presets with light and dark shades, or a custom color; it sets `--brand` (buttons, your chat bubbles, selection rings, the browser's theme color), which is separate from the list colors, so purple still means Family. **Highlights too** (`align-accent-all` → `data-accent-all` on <html>) also turns the blue highlights (`--highlight`: section icons, selected chips and rows, contact avatars, an open ⓘ) to the accent, with tints from color-mix. Also in Settings: **Your color** (`members.<uid>.color`, every device: avatar, map dot; rules require a changed one to be #rrggbb, saved after the picker settles), **Phone bars** (this device: `<meta name="theme-color">` from the accent, plain white / dark, or a custom color; `watchBars` follows light / dark; the manifest's `theme_color` is now white, since Android's navigation bar in the installed app and pages opened from it use the manifest, not the meta tag; Chrome picks up the change when it next refreshes the installed app) and **Color key colors** (this device: `--color-private` … `--color-done` set inline on <html>, one value for light and dark; highlights keep their own blue). Today's Goals can also show the family's goals for the day below yours (Show the family's goals, per device: each view-only group from `goalGroups`, the same summary rows without the pencil). **Voting** is a Today section (`VotingSection`: boards with open counts, + opens #/boards), in More… by default; sections added later (`ADDED_TO_MORE`) start in More… even for people who arranged Today already, and moving one to the main page saves `!id` in `todayMore` (`arrangement`, tested). Today's Goals with nothing on that day says "none today" and lists the goals with when each is next on, without needing Show; goal names wrap and goal rows can't be wider than the screen (Safari kept long names on one line, pushing the right side off screen). **Goal celebrations** (phase 1 of the goal rewards plan): `GoalCelebrations` (mounted once data has loaded) watches today's loggable goals (`loggableGoals`, shared with the Goals strip) and, when exactly one you logged becomes met, calls `celebrate` (`utils/celebrate.ts`); `Celebrations` draws sparkles on one canvas over everything, sized by `celebrationSize(done, total)` (more, longer and more colors as the day fills; the last one bursts from the corners with an "All done today" banner), in your color then the accent and gold; reduce-motion shows only the words; a polite live region says it. All done: the Goals heading glows gold for the day. **Sparks, reveal and reward ladder** (phase 2): `SparksKeeper` saves each member's sparks per day to `sparks/{uid}.days` (`daySparks`: 1 per goal met, up to 5, +2 for finishing the day; the last 7 days recomputed so late logging counts; only changed days written). Banked, never spent. **Reveal** (`reveals/current`, Today section `rewards` + `#/reveal`, lazy-loaded): a blog favorite picked by chance (`pickRevealPhoto`: top picks not revealed before) under an 8×7 grid of frosted ice (`IcePicture`: a heavily blurred copy underneath, the sharp photo masked to the clear cells with an SVG mask, frost on top: no backdrop-filter, which some phones don't apply; thicker frost for more hits left, cracks once hit). The match-3 board is laid on the picture (gems at 70% of a square, so the photo shows around them; Peek, held, fades the gems; out of moves they step back) (`utils/match3.ts`, seeded and tested: swap neighbors, lines of 3+ burst, gravity and refill with chains; 4 in a line → row / column clearer, L/T → bomb, 5 → color wheel; specials go off when swapped; reshuffle when stuck). Moves = 3 starter + your sparks since it began − moves played (`movesLeft`). Each burst on an iced cell takes a layer (`moveHits`); with ≤5 iced cells left each move also chips the nearest (no stubborn tail). Ice thickness at start = earners in the last 14 days + 1, 2–4 (`thicknessFor`); simulated medians ~41 / 57 moves for 2 / 3 hits, about a week. Hits are per-cell increments (`hits.<i>`), so simultaneous players never clash; `by` and `spent` per person. When every cell is clear: `RevealFinale` (once per device) shows the photo clearing and settling, its event and date from the manifest, a bar of who broke how much in everyone's color, sparkles, and Start the next one. **Ladder** (`rewards/ladder`, default Ice cream night 50 / Movie night 120 / Weekend outing 300 / Vacation fund 1000, editable): unlocked by the family's lifetime sparks, nothing spent. Rules + tests for all three. No sound. **Good weeks** (`goodWeeks`, tested): met on 5 of the week's days (or all, if fewer), counted up and never reset; shown on the goal page with this week and the best week. **Weather** on Today's header (today only): an icon (sun, partly, cloud, rain, storm, fog, snow; moon on a clear night) and °F; tapping opens one row (now and what's coming, high / low, chance of rain, the place → the full forecast, and a small © link, since Open-Meteo's CC BY 4.0 licence asks for a link beside its data). Open-Meteo's free forecast and place-search APIs, no key (`utils/weather.ts`, tested; `useWeather` caches 30 min per device, per place). **Settings → Weather** (this device, `align-weather-settings`): Automatic (your own `locations/{uid}` while you share and it's under a day old, rounded to ~1 km, shown as "Current location"; else Orlando) or a place found by name; the place's link opens weather.gov, Weather.com, Windy, Google, or your own http(s) address with {lat} {lon} {name}. The ↗ external icon is muted like row icons (`.i-<name>` class on every icon). Section headers wrap their actions to a second line only when they must (a Z Fold cover screen). Today fills at least the screen (flex column, the footer at margin-top: auto), so the footer is at the bottom even on a short day. The chat panel fits the visible area above a phone keyboard (visualViewport; `interactive-widget=resizes-content` for Android).
- **Today is a day view** (`DayView`, `#/today`; other days `#/day/YYYY-MM-DD` with ‹ ›): the day's **Goals** strip (a summary: status, trend, a pencil to log one goal; **Log all** shows every control, remembered per device; goals not on that weekday greyed as "Not today"), **Family Map** and **Contacts** and **Gifts** (today only), quick add for that day, then **To do** (today: in progress, scheduled/due today, overdue; a past day: what was on for it and is still open, labeled "Not done"), **Done** (finishedOn that day), **Won't do** (canceled that day) and **Pushed to a later day** (pushedFrom includes it, with "→ moved to …"). Rows have ✓, **⏭ next day** and **✕ won't do**; **⏭ Push the rest** is the end-of-day sweep. A push that would move dependents opens the schedule preview (pushedFrom is written in the same batch). Ticking on a past day records it as done that day (`utils/day.ts`). Tasks finished before 2026-10-20 have no finishedOn, so they don't appear on past days.
- Everything / My / Family / Work keep the filters below; a task ticked there stays (grayed) until you leave the view.
- Calendar events that are over are hidden by **Not done**. Dates show the weekday, e.g. "Wed, Oct 7".
- Today's header has **📅 Google Calendar ↗** and **↻ Refresh calendar** (§5.5).

## 9. Chat Commands

The chat panel runs a local, rule-based parser (`src/chat/parser.ts`, dates by `chrono-node`) and executor (`src/chat/execute.ts`). Replies can include quick-action buttons; buttons that open a task or another page (Open it, Go to …, Show board) close the chat so the result isn't hidden under it.

| Command | Example |
|---|---|
| Add | `add task fertilize lawn on Oct 5 to Lawn project for work priority high` · `add milk to Groceries` (works for checklists too) |
| Complete | `done fertilize lawn` (Undo button) |
| Cancel | `cancel fertilize lawn` (Undo button) |
| Move | `move fertilize lawn to Oct 8` (runs a forward shift preview) |
| Meet date | `shift dependencies so apply fertilizer is done by Oct 10` |
| Recalculate | `recalculate lawn` |
| Show | `show board weekend activities` / `show today` / `show work` / `show <list>` |
| Vote | `vote 3 on tacos in restaurants` |
| Text | `text Linda I picked up milk` · `text Linda about pick up Camilla: are you getting her?` |
| Help | `help` |

- Names are matched with fuzzy search. If a match is ambiguous, the reply asks the user to pick one.
- **Add without a list** goes to the user's inbox for their default privacy: their private **Inbox**, or the shared **Family Inbox** (created when first needed). "for <names>" tags people/pets; if none match, the words stay in the title. The reply names the privacy ("Added … to Inbox (🔒 private)").
- **Text** answers with **📱 Send text** (an `sms:` link: Messages opens with the number and text filled in; the user presses Send, so it's a real text and replies come back as texts) and **Copy text**. "about <task>" looks up a task, checklist item or note and adds "Re: <title> (<when>)" plus a `#/task/<id>` link. The recipient's number comes from their own Settings. Viewers may use it too.

## 10. UI

- **TopBar:** ☰ (phone), Align, **+ Quick add** (opens chat with `add task `), Chat, ◐/☀/☾ theme (Match device → Light → Dark, per device), avatar (opens ⚙ Settings), Sign out.
- **Sidebar (☰):** Today, Tasks, Goals, New blog post, Photos, the blog, your pinned links; then collapsible sections Lists, Projects, Checklists, Notes, Links, Pick lists, Flashcards, Contacts, Gifts (open / unchecked counts, an audience icon on non-family lists), + New list, **Voting**; then Settings, Family map, Wall display, Help & about. An empty section shows no count. On phones it's a slide-out menu with a backdrop (tap outside or Escape closes it). Most of it is also on Today (tiles, More…). On phones ☰ opens it as the Library page (refactor phase 3).
- **List pages by kind:** task list / project (`ListView`: quick add that doesn't open the panel, finished tasks crossed off at the bottom with a remembered **Hide N finished**; projects add **Timeline** and **Recalculate**), checklist (`ChecklistView`: items in the order added, ticked ones crossed off, **Hide N checked**, **Clear checked**), notes (`NotesView`: alphabetical cards with the first lines). The header (`ListHeader`) shows the privacy badge, "with You and Linda" for shared lists, and **Edit list**.
- **Right panel:** `TaskDetails` for tasks (Save in a sticky header next to ✕; privacy sentence under the List picker; dependencies with ✓/✕/⏳ links and a **Needed by** section; Finish-by shift), `ItemDetails` for checklist items and notes. Both have **💬 Text about this**. On phones the panel covers the page and closes after Save or when changing views.
- **Task and checklist rows** have a **💬** at the right end: opens the item with the text form ready.
- **⚙ Settings** (`SettingsDialog`): Default privacy, your mobile number, Parents (read-only unless you may change it), theme.
- **List editor:** name, kind, who can see it (🔒 Just me / 👪 Family / 👥 Chosen people with name chips and a **Parents** shortcut), who can edit it, default context, owner, visible to viewers. **Default context** only tags new tasks Family or Work (a Work badge and the Tasks page's Work filter); it doesn't change who sees them or Today. To keep a project visible to the family but off their To Do: who can see it = Family, who can edit it = Only me (it's then under your Mine).
- **Mobile:** no bottom bar (removed with the Today redesign): Today's own footer (More… / Arrange / +), ☰ (the Library page), and Chat in the top bar.
- **Viewers** see the same screens, but editing controls are hidden.
- **Links:** hash routes (`src/utils/routes.ts`): `#/today`, `#/all`, `#/mine`, `#/family`, `#/work`, `#/list/<id>[/timeline]`, `#/boards`, `#/board/<id>`, and `#/task/<id>` (opens that task in its list; used in texts).

- **🎯 Goals** (`GoalsView`, `#/goals`; one goal `#/goal/<id>`): log today's goals, open one for its chart (check: day squares with streak; tally: a column per day with the daily goal line; progressive/measure: actual vs suggestion/target, two lines with a crosshair tooltip), 14/30/90/365-day ranges, a table view, a log-any-day box, edit, archive. Logging controls (`GoalControl`): a checkbox, one dot per time (tap the last to take it back), "✓ <suggestion>" or type an amount. Chart colors are the dataviz reference palette slots 1–2 (`--series-1/2`), validated on both themes.
- **Links** (`LinksView`): paste an address (https:// added; only http/https/mailto/tel are clickable, so a `javascript:` address can't run), optional name (defaults to the host) and category; a collapsible tree (closed state remembered per list); **Addresses** / **Notes** switches; ✎ edit; 💬 texts the link's own address.
- **🔍 Search** (top bar, or `/`): tasks, checklist items, notes, links and list names (`utils/search.ts`). **Keyboard (desktop):** `/` search, `n` quick add, `t` today.
- **Home-screen install:** `public/manifest.json`, icons (`icon-192/512`, maskable, `apple-touch-icon`), `theme-color`; opens full screen at `#/today`. No service worker (nothing is cached offline).
- **✍ New blog post** (`#/blog`, §10.2).

### 10.2 Blog posting

`BlogPostView` replaces the old `blogupdate.html` flow inside Align:
- Same post shape (title, date, author, categories, tags, up to 6 text+photo blocks, YouTube id, closing text, quote) and the same `repository_dispatch` "new-post" body (`src/blog/post.ts`, tested against blogupdate's), sent to the blog repo's `process-blog-post.yml` Action, which renders the post, makes image sizes, uploads them to Turbify and commits (about 2 minutes).
- Photos go through the same Cloudinary upload widget and unsigned preset (`src/blog/cloudinary.ts`, loaded on demand).
- **The GitHub token** (fine-grained, only the blog repo, Contents read+write) is entered once per device in ⚙ Settings → Blog posting and kept in `localStorage` (`align-github-token`), never in Firestore or the code. Settings tests it.
- After posting: the post's address (`/<categories>/YYYY/MM/DD/<slug>.html`), **Open post ↗**, and **💬 Text the link**. The blog's top nav has **✍ Post** linking here.
- The old `turbify_only/blogupdate.html` and `image-rotation.html` (blog repo, git-ignored, served from Turbify) no longer contain a token: they ask once and keep it in that browser.

### 10.3 Favorite photos (psort)
psort's `publish-browse` puts the family's starred, non-private photos on Turbify for the blog's photo browser: web sizes at `https://www.itsallonesong.com/pics/browse/<size>/<id>-<size>.jpg` and `browse-manifest.json` (id, taken_at, people's names, event, top). psort's `.htaccess` lets the blog read the manifest, and lets Align read it too, but only for requests from Align. Align only reads it (`src/photos/favorites.ts`: fetched with `cache: 'no-cache'` so a new publish isn't hidden by a browser's guessed caching (Turbify sends only Last-Modified), kept for the session, and fetched again when Align comes back into view after an hour (`refreshFavoritesIfStale`, shared by every photo section); so newly published photos reach On this day the next time Align is opened or returned to):
- **📷 Photos** (`#/photos`): a searchable grid (names, years, months, events; Top picks), a larger view, **Full size**, and **Text this photo** (sends the 2048px image link). Photo browser (`#/photos/browse`) shows the same favorites in time order, with filters for people (including exact match), top picks, nested events and tags; navigation, swipe, keyboard arrows and a date-scaled timeline.
- **On this day** on the day view (`photosForDay`): favorites from the same date in earlier years ("6 years ago"); if none, **Near this day** (the nearest date within a week, wrapping at New Year); if still none, **From the archive** (3 picked at random, the same pick all day). Tap a picture and swipe or use Previous / Next to browse that strip. All opens the grid and Browse opens the photo browser. Hide lasts for the rest of the day (`useDailyFlag`). It doesn't show if the list can't be reached.
- **From favorites** next to Upload in the blog composer (the 2048px copy; the blog's Action downloads it like a Cloudinary upload; alt text starts as the caption) and in every note/link/picture box (goal entries, voting items; the 1024px copy).
- Dev servers (localhost) aren't allowed to read the manifest, so browser tests serve a copy with `page.route`.

### 10.4 Help
- **One source:** `src/help/topics.ts` has a topic per part of Align (Getting started, Today, Lists and tasks, Who can see it, Notes/links/pictures/comments, Texting, Goals, Photos, Voting, Blog, Google Calendar, Chat, Settings, About), each with a short `tip` and a longer `body`. **Update the topic when the feature changes.**
- **ⓘ tips** (`UI/HelpTip`): beside section and page headings, the privacy pickers, Settings, the comments heading, chat and the calendar buttons. Tap for the tip; "More in Help →" opens the topic. Stays on screen (fixed position); closes on tap elsewhere, scroll, or Esc.
- **Help page** `#/help` / `#/help/<topic>` (menu → Help & about): contents chips, every topic, the chat's own command examples, and About with the build's commit and time (`__BUILD_COMMIT__`, `__BUILD_TIME__` from vite.config.ts).

### 10.5 The Daily
On Today, between On this day and To do (folded each morning; `components/Daily/TheDaily.tsx`). Each item is a `RevealCard` (something first, the answer or more after a tap).
- **Built in** (`src/daily/content.ts`, the same for everyone each day): word of the day, a quote (only well-sourced ones), something to think about, a science question, a riddle. **Math puzzle** made from the day and a grade 1–8 (`src/daily/math.ts`, tested).
- **Fetched** (`src/daily/sources.ts`, free sites a browser may read, no keys; once a day per device in localStorage; hidden if a site is down): a joke (JokeAPI safe mode, else icanhazdadjoke), a space picture (NASA image library; NASA's APOD API only returned a placeholder logo in Oct 2026), Wikipedia's picture of the day, and an iNaturalist animal photo (guess, then reveal).
- **Chess:** an easy mate-in-one from Lichess (`/api/puzzle/next?angle=mateIn1&difficulty=easiest`, browser-readable; `chess.js`, loaded only for this, turns the game into a position and the answer into notation) on a drawn board, plus a built-in chess lesson. **Poker odds** (Texas Hold'em) are built in (`src/daily/poker.ts`).
- **Mini Philosophy:** one of Jonny Thomson's short videos (YouTube @philosophyminis) a day, from `src/daily/miniPhilosophy.json`; YouTube doesn't let a browser read the channel, so refresh the list with `node scripts/update-mini-philosophy.mjs` (keeps old videos, adds new).
- Settings → The Daily (this device): which items show, and the math grade. A daily script (e.g. the Apps Script writing a `daily/<date>` doc) is only worth adding for a source that needs a key or blocks browsers.

### 10.6 Import / Export (`utils/transfer.ts`, `Tasks/ListTransfer.tsx`, on every list's header)
One file is one whole list.
- **Notes:** Markdown, each note a `## Title` section (import also reads `# Title` sections, `title:` / `note:` blocks, JSON, or a plain file = one note named after the file).
- **Links:** Markdown with categories as nested headings (`## Home` → `### Utilities` = Home/Utilities), `- [Name](url) — note` items; import also reads indented bullets and bare addresses. Or the browser bookmarks file (Netscape format) both ways; the browser's own top folder ("Bookmarks bar"…) is dropped, addresses already in the list are skipped, and an optional "put them under a category" prefixes everything.
- **Checklists, task lists, projects:** Markdown checklists (`- [ ]` / `- [x]`, notes indented); projects add `{start YYYY-MM-DD, N days, due YYYY-MM-DD, after: A; B}`, so a project round-trips with its schedule and dependencies (matched by title). **Flashcards** export as YAML (import is in the set itself). Pick lists aren't exported.

### 10.1 Folder structure

```
src/
  components/
    AppShell/      AppShell, TopBar, Sidebar, BottomNav, MainView, SettingsDialog, SearchDialog, ThemeToggle
    Tasks/         DayView, CombinedView, ListView, ChecklistView, NotesView, LinksView, ListHeader, ListEditor,
                   SharePicker, TaskCard, TaskDetails, ItemDetails, TextAbout (TextForm), CalendarActions, NumberField
    Goals/         GoalsStrip, GoalsView, GoalDetail, GoalControl, GoalEditor, GoalChart
    Blog/          BlogPostView
    Dependencies/  TimelineView, ShiftDialog
    Voting/        BoardsView, BoardView
    Chat/          ChatPanel
    Auth/          SignIn, Setup, NotAuthorized
  engine/          dates.ts, graph.ts, scheduling.ts (+ tests)
  chat/            parser.ts (+ tests), execute.ts
  voting/          tokens.ts (+ tests)
  firebase/        config.ts, auth.ts, db.ts (all Firestore access), calendarSync.ts
  blog/            post.ts (+ tests), github.ts (token per device), cloudinary.ts
  context/         DataProvider (live data: tasks, listItems, dependents…), AppContext, Session*
  hooks/           useApp, useHashRoute, useSession, useStoredFlag, useVoting
  utils/           tasks.ts (filters, privacy, finished/waiting), day.ts (day buckets, push), goals.ts, links.ts,
                   search.ts, text.ts (texting), calendar.ts, theme.ts, routes.ts, fuzzy.ts (+ tests)
scripts/           deploy-turbify.sh, seed-emulator.mjs, apps-script/ (calendar sync + README)
tests/             rules/ (security rules), apps-script/ (unit + emulator run)
firestore.rules, firestore.indexes.json
```

## 11. Security Rules (outline)

`firestore.rules`, tested in `tests/rules/` against the emulator.

- `isMember()` means `household/main.members[uid].role == "member"`. `isViewer()` means `"viewer"`.
- **`household/main`:**
  - Members and viewers can read it. Any signed-in user may `get` it only while it doesn't exist, and `create` it then (first-time setup).
  - Members can update `pets`, `weeklyTokens`, `groups`, and **their own** member entry's `displayName`, `color`, `defaultVisibility` (private/family) and `phone` (string ≤ 24). Never roles.
  - `groups.parents` (`parentsChangeOk`): anyone may set it while it's empty; after that only someone already in it may change it.
  - Each member may store `todayPanels` (only Today / More / Shortcuts, validated `#rrggbb` colors and an allowlisted sticker) in their own member entry.
- **`lists` and `tasks`** (tasks carry copies of their list's fields; checked against the list with `getAfter()`, so a list + its tasks can change in one batch):
  - read: `private` → owner; `family` → members, or viewers if `viewerVisible`; anyone (member or viewer) whose uid is in `sharedWith`.
  - write: members, if `family`, or owner, or in `sharedWith`. Only the current owner may hand a list to someone else.
  - `sharedOk`: `sharedWith` exists **if and only if** visibility is `shared`, has 1–20 entries and includes the owner. Because only shared docs have it, "shared with me" is the single query `where('sharedWith','array-contains',uid)`.
  - Lists: `kind` in list/project/checklist/notes/links. Tasks: valid status (incl. `canceled`), priority, context, duration, `dependsOn` list, optional `calendar` map, `finishedOn` (10-char string), `pushedFrom` (list), `url` (≤ 2048), `category` (≤ 200), and copied fields equal to the list's (incl. `sharedWith`).
- **`goals`** (`validGoal`): same read/write and owner-change rules as lists (private/family/shared via `canRead`/`canWrite`/`sharedOk`); `kind` in check/tally/progressive/measure; name 1–100 chars; `log` a map; `weekdays` a list.
- **`boards` and `items`:** members can read and write (items may carry `note` ≤ 5000, `url` and `imageUrl` ≤ 2048). Viewers can read if the board is `viewerVisible`.
- **Games:** members read family scores and only create/improve their own records for client-managed games; Wordle score and invitation writes come only from the PHP service account. Wordle answer/progress collections deny all client access. Game invitations are readable by sender and recipient, and client-managed games are completed only by the recipient.
- **`comments`** (on a board or an item): readable by anyone who can see the board; members create with their own `uid`, and edit or delete only their own (`validComment`: text 1–2000).
- **`votes/{uid}`:** members can read; users write only their own document, `tokens` a whole number ≥ 0.
- **`investmentLists/{id}`** (§5.13): owner-only editing, immutable owner/kind, standard per-list audience reads and bot reads. Nested results inherit the parent's current audience, with bot-only writes (summary on holdings, watchlist on Overreactions). Legacy `investing/{uid}` remains owner-only with bot read/write for compatibility.
- Everything else is denied.
- **Queries must match the rules** (`visibleQueries` in `db.ts`, for lists, tasks, goals and investment lists): members query own private docs, family docs and shared-with-me docs; viewers query viewer-visible family docs and shared-with-me docs.

## 12. Development and Deployment

- **Environment:** WSL Ubuntu 24.04, Node via nvm, GitHub `stevenelson35/align` (SSH remote), Firebase project `align-a32c1` (Spark), Turbify hosting.
- **Local development:** `npm run emulators` + `npm run seed` + `npm run dev` (see CLAUDE.md / README).
- **Tests:** `npm test` (unit: engine, tokens, parser, utils, Apps Script helpers), `npm run test:rules` (starts its own emulators; don't run it while `npm run emulators` is up), `npm run test:calendar` and `npm run test:scanner` (both need emulators + seed running).
- **Deploy order matters when the rules change: rules first, then the web app.** Otherwise the new app's writes are rejected by the old rules.
  - Rules + indexes: `npm run deploy:rules` (targets `--project prod` = `align-a32c1`; needs `firebase login`).
  - Web: `ALIGN_FTP_DIR=/align.itsallonesong.com npm run deploy:web` builds and uploads `dist/` over explicit FTPS with lftp. **It prompts for the FTP password**, so the user runs it in their own terminal (a `!` command in Claude Code can't answer the prompt; the script now says "No password entered" instead of exiting silently).
  - Calendar sync script: pasted into the Apps Script editor by the user; web app updates via **Deploy → Manage deployments → edit → New version** (keeps the URL).
- **Verify a web deploy:** fetch https://align.itsallonesong.com/, read the `assets/index-*.js` name, and grep that bundle for a string from the latest change.

## 13. Status & Handoff

### Block Blaster (2026-12-15)
- Block Blaster is an 8 × 8 no-gravity placement game in Games. The tray shows three independent pieces, selectable
  in any order and replaced only after all three are placed. Drag/swipe keeps one translucent piece directly under
  the finger, gliding continuously from the tray, across the board and outside its limits; a separate snapped preview
  shows the exact placement, including invalid occupied-space previews. A “Line ready!” hint and sparkling cells show
  rows/columns that would clear before release. Tap-then-board and keyboard alternatives remain. Pieces cannot
  rotate, and rare disconnected diagonal pieces can fill matching gaps.
- Placing blocks scores one point each. Simultaneous full rows/columns clear without shifting other blocks and score
  10 × lines², combos keep through two empty moves, and clearing the whole board adds 300 points and advances the
  level. Levels cycle through glowing palettes; the optional Cat theme uses colorful blocks with one custom,
  color-coordinated cat face clipped inside each piece instead of repeating an icon on every sub-block. After
  placement, one sub-block keeps a large face inside its border. Placements give light haptics.
- Games save after every move on the current device. A saved game resumes from the start card, and game over records
  the family's all-time high-score leaderboard. The start card includes an example board, theme picker, scoring help
  and leaderboard. Placement, points, cleared lines and score statistics animate; board clears get a larger
  celebration. The toolbar changes Glow/Cat themes at any time and toggles locally generated sound effects.
- Firestore rules and their tests now accept `block-blaster` as a point game in `gameHighScores`. **Deploy rules
  before the web app.**
- Verified 465 unit tests (excluding the existing Flowerz test that loops), the targeted Block Blaster rules case,
  lint (only pre-existing warnings), production build, and a 390 × 800 browser pass through continuous tray/board/
  outside-board dragging, line-ready glow, Cat picture layout, preview and drop. The full rules command's pre-existing setup hooks intermittently exceeded their timeout while
  sharing the emulator in this environment; the new point-game rule assertion passed on its own.

### Daily games and flashcard map (2026-12-15)
- Today's games icon opens a combined leaderboard, ranking completed daily games first and combined time second.
  Wordle give-ups count; Sum Up counts once using the fastest completed size. The leaderboard links directly to
  each game and follows Lights Out in the daily series. Sum Up defaults to 4 × 4; other sizes remain available.
- Wordle reserves a fixed-height, scrollable message area while playing so a rejected guess does not move its keyboard.
- Flashcard maps default to a simpler view with progress icons and colored completed paths; Detailed map restores
  counts. My settings saves a per-challenge icon. Studying a map set has Back to challenge map. Existing maps remain
  fixed: create a new map for a different route (up to eight stages, three sets per stage).
- **Deploy Firestore rules before the web app.** The rules fix permits invited players to save only their own icon.
  Rules tests cover initial saves, changes and attempts to edit others' icons.
- Verified 454 unit tests (excluding the existing hanging Flowerz test), 124 rules tests, build and lint (existing
  warnings), and 390 × 800 emulator browser checks of the leaderboard, 4 × 4 default, Wordle message, icon saving,
  both map modes and return navigation.

### Flashcard answer faces (2026-12-09)
- Flashcards flip from question/choices to question/answer and map (or other answer details) in the same card
  space. The old choices are hidden and inert on the back, rather than left above the answer. Keyboard focus moves
  to the answer, then Next/Got it remains available; reduced-motion users get an immediate replacement.
- `RevealCard` opts into this with `flip`; The Daily keeps its existing question-plus-expanded-answer layout.
- Verified at 390x800 against the emulators: correct/wrong choices, manual reveal, Map first, plain text cards,
  Challenge/Next, answer focus and keyboard navigation. The faces share one grid area; hidden choices are
  inaccessible, reduced motion removes the transition, and The Daily still expands below its question.
  All 447 unit tests outside the existing hanging Flowerz test pass, as do typecheck, lint (existing warnings)
  and production build.
- Web deployment only for this change; no data or rules changes.

### Gift claim indicators, Wordle recovery and Lights Out guide (2026-12-09)
- Recipients have a default-off Show claims button on gift lists, including shared wishes. It shows an anonymous
  check for any claim or chip-in, not who claimed it, amounts, bought status or notes. The original claim records
  stay unreadable by recipients. Separate `giftClaimStatus/{itemId}` docs contain only `listId` and a claim count;
  claim creation/removal and counts must change atomically. Updating a claim does not change the count.
- **Deployment order matters:** deploy rules, backfill anonymous counts with
  `node scripts/migrate-gift-status.mjs` (dry run) then `--write`, then deploy the web app. By default the script uses
  the emulators; live runs require `FIRESTORE_PROJECT=align-a32c1` and an owner OAuth token in `FIRESTORE_TOKEN`
  (same mechanism as `migrate-phase1.mjs`; never print or commit it). It locks claim creation/removal while counting all regular
  and shared claims, leaves claims/plans unchanged, and is repeatable. A failed write intentionally leaves locks:
  investigate, use `--write --unlock`, then rerun. Reload older clients after deployment: claim creates/removals now
  require the paired anonymous counter write.
- Wordle requests have a 30-second deadline covering sign-in token refresh, fetch and JSON download. An error
  preserves the unsent guess and offers Try again; retries reload the saved board first. The PHP endpoint accepts
  `expectedGuessCount` so a late original request/retry cannot spend the same row twice. Drafts are scoped by
  account, game and row in session storage. Deploy the changed PHP endpoint with the web build.
- The Android Wordle hang was reproducible with a stalled request and lost response. No client timeout existed.
  The specific iPhone black-screen cause remains unconfirmed without device evidence. A root rendering-error
  screen now offers Reload/Open Home, and early module failures show a retry message. Deployment retains old
  hashed assets so cached/open pages do not lose their scripts during an upload.
- Lights Out has a visual Bottom-row guide beside Hint: seven bottom-row patterns and the top-row taps, followed
  by chasing downward again. Each opening counts as one hint; no moves are applied and the clock keeps running.
  Tests verify every correction solves its pattern and that every solvable nonempty bottom-row-only pattern is
  covered.
- Validation: 124 rules tests and 447 unit tests pass (the unchanged `flowerz.test.ts` is excluded because its
  existing first test loops at line 19; CPU sampling confirmed the stall). Typecheck, lint (pre-existing warnings)
  and production build pass. Phone-sized emulator checks cover default-off anonymous markers on regular/shared
  gifts, real claim/unclaim transactions, Wordle lost-response retry without a duplicate guess, the 30-second
  timeout, draft restoration and the guide's one-hint-per-opening behavior.
- Rules and web deployed. The live gift-indicator backfill wrote 25 anonymous status docs and verified them
  against regular/shared claims; the migration lock is cleared. The migration uses REST (as `migrate-phase1`
  does), since Admin SDK Firestore rejects token-only live credentials. Four migration regression tests cover
  OAuth requests, pagination, anonymous counts and lock safety. No web redeployment is needed for this script fix.

### Found item stickers
- Members can create private items and printable, customizable QR stickers in Found item stickers. A scan opens a
  public no-login form; notes/contact details are private reports for the owner. Email alerts are sent separately,
  with failed or unconfirmed delivery shown on the report. Codes can be turned off and replaced with new stickers.
- Deploy Firestore rules first, then update the calendar Apps Script code and manifest (`script.send_mail` scope),
  authorize it, and redeploy its existing web app before deploying the web app. See `scripts/apps-script/README.md`.
  Public submissions have daily limits, but no reliable per-IP rate limit. Test printed codes on a real phone.

### Flashcard map challenges
- Challenges now include staged flashcard maps: one to three Everyone-visible sets per stage; any choice leads to the
  next stage. Each set's card IDs are snapshotted at creation. A correct multiple-choice answer after creation is
  recorded once per player and card in `cardRaces/{id}/progress/{uid}` with server time. The earliest complete route
  determines the winner, and other players can continue; past races remain visible.
- Today and Challenges show a compact progress track and an expandable map, player toggles, clickable sets, and
  counts plus the fewest cards remaining on a route. Races need an online connection; missing/deleted cards or lost
  access are reported. Only fully answered sets with two distinct answers are offered.
- **Deploy Firestore rules before the web app.** The rules and their tests include race privacy, immutable first
  answers and server timestamps.

### Photo browser and game boards
- Photos and Today's Archive Pics open a native Align browser using the existing published favorites; the blog's
  publishing and page are unchanged. Browse by people, top picks, events, tags and the timeline.
- Balance, Star Fields and Blocks label their existing board reset Clear board; the daily clock and hints persist.
  Balance fixed clues have a lock marker and accessible label; editable squares still cycle through both colors.
- Web deployment is needed; no rules changes.

### Menu, challenge track and gift navigation
- On wide screens ☰ opens the sidebar over the page, closed by default; phones still open the Library. Challenge
  tracks center the line between stacked icons, and gift details have a labeled Back to list button. Web deployment
  is needed for these changes.

### Daily games on shared devices
- Timed daily puzzles keep their device-side starts, hints and completion flags per account. Old unowned device flags
  are ignored; saved scores and play records still identify completed games. Lights Out daily completion uses its
  daily score or a per-account local completion, not the play-time reward shared with practice and challenges.
- Web deployment is needed for this fix.

### Today header on narrow screens
- The day header keeps its navigation, help, games and calendar controls together on narrow screens; the date can
  wrap within the heading.
- List-privacy badges use a tinted background and theme text so custom light list colors remain readable; this also
  remains readable in both themes.

### Shared wish lists and printer migration
- A gift list may be for several household members. Each recipient's individual wish list shows the shared entries
  themselves; claims made from either list are the same claims. Shared lists may also use the existing chip-in option.
- `giftSharedGroups/{listId}` permanently records the recipient IDs, and its `claims` subcollection is unreadable by
  every recipient, even if the list is deleted or recreated. List and group are created in one batch; recipients
  cannot be changed. Moving entries into or out of a shared list is disabled to avoid orphaning claims.
- Rules and web are deployed. The printer ideas were migrated after emulator testing: Steve's original entry is on
  the shared list for Steve and Camilla, Camilla's duplicate is tombstoned, and eligible claims and private plans were
  preserved without exposing them to either recipient.

### Daily games and private gift plans
- A finished Wordle, including giving up, counts in the daily games; the saved daily board also covers earlier
  give-ups. Giving up today's Wordle earns the same once-daily play time as using all guesses.
- Daily-game chips highlight completed games. Balance uses two numbered, selectable colors remembered per device.
- Today → Gifts → You’re getting starts folded every time the Gifts section opens. Private shopping status and notes
  live in `giftPlans/{uid}/items/{itemId}`, separate from the shared claim's bought mark and note; unclaim removes the
  private plan. The fold is not a security boundary on an unlocked account.
- Deploy Firestore rules before the web app. Verified unit and rules tests, build and lint, plus phone-sized emulator
  browser checks including a mocked Wordle give-up, an existing abandoned board, and private gift-plan persistence.

### How Align works now (the 2026-11 refactor, phases 1–5, done)
Planned 2026-11-13 (checkpoint tag `pre-refactor-2026-11-13`, `7e9b111`) and finished 2026-11-16. Commits: phase 1
`55d8a6c`, phase 2 `4ba5220`, phase 3 `1c7e9fe`, phase 4 `13111f6`, follow-ups `60f8ead` `6bba091` `31532ad`
`fd29a9b` `ad630cc`, phase 5 (cleanup) after it.

#### Data and sync
- **Entries are one shape** in `tasks` (lists' items and tasks alike); kinds add parts: `contact`, `url` + `category`,
  `ratings`, `results`, `gift`, `calendar`. Lists are containers. Goals, boards, investing, games, locations and the
  Inbox are their own collections.
- **Change-only sync** (`firebase/sync.ts`): per query, a listener on the device's saved copy only (`source:
  'cache'`, no reads billed, includes your own unconfirmed writes), which is what's shown, and a server listener for
  everything (first open, once a day per device/person/collection, or after `household.accessChangedAt`) or only
  `updatedAt > newest held − 2 min`. A reopen costs about 0 reads instead of ~1,600. Documents leaving every query are
  hidden and remembered per device (`<key>:gone`) until the next full load.
- **Deleting marks** `{ deleted: true, updatedAt }` (rules `isTombstone`); a full load removes your own marks older
  than 30 days. **Every write to lists / tasks / goals stamps `updatedAt`** (client `serverTimestamp`, Apps Script
  `REQUEST_TIME`). **Narrowing who can see something** (`audienceNarrows`) stamps `household.accessChangedAt` in the
  same batch, so every device reloads in full. Indexes for the change queries are in `firestore.indexes.json`.

#### Rows
- **One entry row** (`components/Entries/EntryRow.tsx`) for every kind, in three sizes per list per device
  (`useEntrySize`): simple, medium (marks and the kind's facts), detail (everything in place). Tap the title to open it
  in place; ⋯ or press and hold opens Open, Edit, Move, Comment, Send…, Pin to Today. `.flat` rows (an entry pinned on
  Today) are one line with the kind's icon in the panels' tinted square, no border, and hold arranges Today instead.
  Panels open in a mode: `app.openEntry(id, 'view' | 'edit' | 'move' | 'comment')`; Move has a focused list picker.

#### Today
- **Tiles** (`utils/tiles.ts`, `components/Today/`): `members.<uid>.today`, an ordered list of `panel:<id>`
  (`TODAY_SECTIONS` plus `todo`), `list:<id>`, `entry:<id>`, `person:<uid>`, `game:<id>`, `daily:<item>`,
  `group:<name>`, `end:<n>` (a group's end line: below it isn't in the group) and one `more` (what follows is in
  More…). Unknown tiles are skipped, not lost. No saved list: `defaultTiles()` (On this day, Inbox, Goals, a Fun group,
  a People group, To Do, the rest in More…). `AUTO_TILES` (Inbox) are added once to saved lists; taking one off leaves
  a `-tile` mark. Other days show only `DAY_PANELS` (To Do, Goals, Archive Pics, The Daily).
- **Look:** groups are sections (📁, count, Show/Hide, + on the heading) with their tiles indented along a line; one
  gap between all tiles (`--tile-gap`, per device: `useTileGap`, in Arrange and Settings). A list tile shows what's
  left (8, then Show all) with + and Open; a person who is a family member on the map (`memberForContact`,
  `useFamilyOnMap`) shows a short location ("at Ho…"; tap for the full line), and 🗺 opens the map on them.
- **Arranging** (`ArrangeTiles`): press and hold a heading or a pinned entry, or the footer's Arrange; drag ⠿ (pointer
  capture, scrolls at the edges) or ↑ ↓; ✕; New group (with its end line); Add end line on the last open group; the
  More… line moves like a tile; Back to the usual arrangement.
- **Adding** (`AddToToday`, the footer's + or a group's +): four choices, one small screen each: pin something
  already in Align (search), add something new (`NewEntry` in one of your lists, or a new list via
  `editList(null, kind, onCreated)`, pinned where you came from), make a new group, take something out. "Show
  everything on one page" has it all. "Goes in" (`TilePlace`: top, bottom, a group, More…). Pin to Today is also in
  every entry's menu and details, list headers, and the Library (📌).
- **Footer:** More… · Arrange · +. **Library** (`#/library`, ☰ on phones ≤ 760 px): pages as tiles (with where
  they are on Today), your links, each kind of list as a card, rows with count, audience, place on Today and 📌.
- **Goals on Today:** tapping a goal opens logging in place; + makes a new goal; Manage is the way to the Goals page.
- `scripts/set-today.mjs <arrangement.json>` sets everyone's Today to one arrangement (dry run first; keeps each
  person's own pins at the end of More…). The family's arrangement file is kept outside the repo.

#### Inbox, Send, notifications
- `inbox/{id}` `{ to, from, kind, title, text?, link, read, pushed, createdAt }` (`firebase/inbox.ts`): members send to
  anyone in the family; the recipient reads, marks read, clears; the sender reads; the calendar bot sets `pushed`.
  `InboxProvider` listens to the newest 50 for the ✉ badge, the Inbox tile (`#/inbox` for all) and the banner below
  the top bar. Opened messages show ✓ (a game invite: "✓ Opened"); Play on a game invite opens the Games page, which
  lists Invitations.
- **Send** (`TextForm`, every "Send about this"): pick a person, then Align / Text / Both (remembered per device).
  Both saves the Inbox message first, then opens Messages. It warns when the person can't open what you're sending
  (`canReadAs`). Game invitations (`inviteToGame`, Wordle) also send an Inbox message.
- **Push in seconds:** after writing, the sender's app posts `{action: 'notify', idToken, ids}` to the Apps Script web
  app (`notify_`), which pushes that sender's messages once through FCM to the recipient's devices (unless
  `alertPrefs.inboxOff`); `sweepInbox` every 15 minutes (`installInboxTrigger`) sends any it missed (up to a day
  old). Settings → Notifications (`NotifyToggle`) turns this device on (shared with map alerts).

#### Gift lists (additions)
- `gift.price` (about how much), `gift.rank` (priority, 1 = most wanted; Arrange by priority for whoever can edit the
  list; `reRank` + `setGiftRanks` write only changed numbers), `gift.pool` (a group gift: claims carry `amount`; the
  rules allow 0 < amount ≤ 100,000). Sort (priority, price either way, newest) and Show (All / Not claimed / Claimed,
  givers only) per device; ✓ / ◐ with All; secret ideas in their own section; claim notes show to other givers.

#### Phase 5 cleanup (2026-11-16)
- The pre-tile Today settings (`todayMore`, the Shortcuts list `todayItems`, the Shortcuts panel style) are gone from
  the code, the rules and the live data (`scripts/cleanup-phase5.mjs`, run 2026-11-16 after a backup; it also pointed
  one old Wordle invite at the Games page).
- `tests/samples/styles.test.ts` guards the stylesheet (each feature's key rules, balanced braces, no sudden shrink): an earlier
  edit had cut `index.css` short and silently dropped the Inbox and Send styles.
- Lint is clean (no warnings).

### Location sign-in quota: local fix awaiting Apps Script deployment
- The calendar/location script caches the Firebase bot ID token for up to 50 minutes and serializes cache misses,
  reducing password-verification requests from frequent OwnTracks reports. Paste `scripts/apps-script/calendar-sync.gs`
  into the existing Apps Script project and deploy a new version at the same URL. A quota already exhausted must
  recover before the first sign-in succeeds. Both Android and iPhone setup use the PHP relay.

### Wordle: implementation pushed; production setup and deployment remain
- Real-time Live Wordle and the related Games panel updates are committed as `e281612` and pushed to `main`.
  They have not been deployed. The user handles production deployment; deploy Firestore rules before uploading the
  web app, and install the private PHP server configuration and word lists before that upload.
- Games includes a shared daily puzzle, sender-authored 2–12 letter challenges, and live group challenges with a
  server-random five-letter answer. The server keeps answers and guessed words private; live progress shares only
  compact colored mark rows in six-row mini-boards above the active player's full board, with ready/playing/completion
  states. Live completion never ends another player's game; each player can keep guessing or give up.
  Daily play can also be ended by giving up. Word challenges distinguish separate chosen-word invites, live chosen-word
  challenges where the sender watches, live random-word challenges where each player's timer starts on opening, and
  Real-time Live Wordle. In real-time play all participants must tap Ready before a shared server start time is set;
  any participant can cancel while waiting, and a 15-minute timeout cancels an unready lobby on the next active check-in.
  Challenge notifications
  live in the Today Games section, with open and complete invitation counts on one line and per-invite status and
  dismissal. Invitations, Live Wordle Updates, Pinned Games, and Search Games are
  a remembered one-open-at-a-time accordion; collapsing Games preserves the selected subsection. Live updates do not
  expire automatically; clearing a completed invitation hides its associated recap for that recipient. Each challenge
  recap is collapsible; each player, including the current user when they play, has a status, guess count, time, and
  stable six-row board.
  One, two, or three player boards are arranged for their count. The active
  game reserves a message row and hides the leaderboard. Real-time timer and guess submission use the shared server
  start time; other challenge types retain per-player timers. Completion notices order live progress using Firestore
  timestamps, including when a progress update arrives before the player's guess response.
- Five-letter games use server-installed answer and accepted-guess text files, enforce accepted guesses and hard
  mode, and mark hard-mode leaderboard scores. Hard mode keeps green letters fixed and requires revealed yellow
  letters, but allows a yellow letter in the same position on later guesses.
- The list files must be downloaded from the sources in `scripts/wordle/README.md` and placed outside the document
  root; they are intentionally not included in the repository.
- The endpoint is built to `dist/wordle.php`; private service-account credentials and the daily HMAC secret must be
  installed outside the document root as described in `scripts/wordle/README.md`.
- Verified locally: 304 unit tests, 91 Firestore rule tests, production build, lint, and PHP syntax validation.
  At 390 px, emulator browser checks verified the Today Games invitation count and expanded sections, readable
  challenge options, one- and two-opponent mini-board layouts, the reserved completion notice, and no leaderboard
  during live play. Live endpoint behavior and Turbify PHP support are not yet verified.
- Before release, install the private server config, check that GET returns JSON 405 and unauthenticated POST returns
  JSON 401, deploy Firestore rules, then deploy the web app and test daily play, a custom invitation, and a complete
  real-time lobby (ready, shared start, guessing, cancellation, and timeout on a later check-in).

### Today panel layout: ready for web deployment
- Goals and collection sections have a small inset and quiet left border; pinned rows are indented below Pinned.
- Family Map uses the same pinned/search/Show all body as Contacts. Map pins use `map-person:<uid>` in the existing
  personal pins field, independently of contact pins. Location/place listeners still mount only while expanded.
- Reveal is a bordered, inset card with the picture above progress, moves and Play.
- Verified: build, lint, 262 tests; emulator browser checks at 320, 390 and 1280 px (no panel overflow), dark mode,
  map pin/unpin and persistence, name search and empty results, Contacts query retention, Goals logging reset,
  and Reveal's picture/text ordering. No rules changes or deployment required beyond the web upload.

### Standalone Gemini diagnostic: committed for deployment
- User's live diagnostic returned HTTP 404: `gemini-2.5-flash` unavailable to new users, with Google's error naming
  `gemini-3.8-flash` as replacement. Updated the default; an explicit GEMINI_MODEL property still overrides it.
  User must rerun checkGemini to confirm replacement access/quota; no scan reset or API migration is required yet.
- `checkGemini` tests the configured key/model with synthetic facts, without Firebase/Yahoo access or scan-state
  changes. Select it in Apps Script's editor and Run; success logs the test note, failure surfaces the API error.
- Normal analysis and diagnostics share response parsing; blocked/empty/invalid reports are explicit failures.
  Normal scans still log the failure and retain screening facts. Diagnostics never rewrite existing results.
- Verified: 26 scanner unit tests, lint and TypeScript build. Actual Gemini access must be tested by the user in
  Apps Script. Save the updated source in the same project, preserving properties/trigger; no reset or deployment.

### OwnTracks catch-up: implemented locally; script not pasted, web not deployed
- After the relay went live (verified: 405 `[]`, not PHP source), Linda's phone sent its backlog oldest first, then
  stopped at Nov 1 when iOS suspended OwnTracks (it only drains its queue while running). The replayed Oct 31 / Nov 1
  trips sent Steve "arrived home" alerts.
- `calendar-sync.gs`: `freshEvents_` alerts only for reports at most `ALERT_MAX_AGE_MS` (15 min) old; older ones still
  update `inside` / `events`. The user must paste the script and deploy a new version.
- Stuck-location messages are short ("open OwnTracks until the red number on its icon is gone"); details (302,
  permissions) moved to Help → Family map.
- Verified: 262 unit tests, tsc, lint, `npm run test:calendar` (new catch-up checks: map updates, no push or email).

### OwnTracks relay for iPhones: deployed (relay verified live)
- Linda's map location stayed at Oct 30 while her phone checked in: OwnTracks' status showed "HTTP Response error 302".
  OwnTracks iOS refuses redirects (`Connection.m` `willPerformHTTPRedirection` returns nil) and Apps Script answers
  every POST with a 302, so each send "failed", the oldest queued report was resent forever, and the script saved it
  every time (her trail was 100 copies of one report).
- `owntracks.php` (from `scripts/location/owntracks-relay.php`, URL filled in by a Vite build plugin from
  `.env.production.local`) posts to the script, follows the redirect and answers 200; 502 = retry, 403 = bad link.
  Align's setup link now points at it in production (`relayUrl`); development still posts to the script.
- Verified: unit tests, tsc, lint, build; local PHP 8.4 (curl and stream paths) against the real script (fake key
  → 403 "Unknown location link", no writes) and a mock script (200 / 502 paths). Not yet verified: that Turbify
  runs PHP; after deploy:web, `curl -i https://align.itsallonesong.com/owntracks.php` must answer 405 `[]`.
- Each iPhone set up earlier must re-run Set up OwnTracks once to get the relay link.

### Today dock fix: deployed
- The focus change had wrapped TodayDock in a `TodaySectionScope` div, so `.day-view:has(> .today-dock)` and the
  sticky footer stopped applying: More/Shortcuts floated mid-page and the More sheet could sit partly off-screen.
  The dock now registers as `'dock'` without a wrapper (it must stay a direct child of `.day-view`).
- Opening a section in More keeps re-aligning its heading for 2 s while its contents load (Investing's lists arrive
  after the tap), stopping as soon as the person scrolls or taps the sheet.
- Verified: 260 unit tests, tsc, lint; phone-sized browser check (footer at the screen bottom before/after page
  scroll; More → Investing shows both lists; opening More still folds main sections).

### Today section focus and voting favorites: committed for deployment
- Opening a section folds its siblings on the main page and inside More. Opening More or Shortcuts folds the
  main sections; Goals keep the personal summary but close logging/family goals, and Archive Pics stay open.
- More scrolls an opened section's heading toward the top of its own sheet without scrolling the page behind it.
  Outside clicks fold saved sheet expansion flags before unmounting; To Do's color key folds with its list.
- Voting uses the existing per-person `pinned` preferences and shared PinButton, like lists/flashcards/contacts.
  Favorites appear on opening Voting, persist across reloads, keep pin order, and report save errors.
- Scanner help clarifies that the full pass retains the highest-scoring ten successfully evaluated qualifiers.
  Disclaimer-only candidates now explicitly say no one-page note was returned, with key/log troubleshooting.
- Verified: ranking regression and Today tests (22 tests), lint/build, and phone-sized emulator browser checks for
  section switching, goal/photo exceptions, More/Shortcuts, outside-click saved state, pin/unpin/reload/order,
  missing-report guidance, and Investing heading scrolling (within 13 px of the sheet top).
- No data shape or rules changes; only the web app needs deployment for these Today/UI changes.

### Scanner progress and valuation diagnostics: implemented locally, not deployed
- Per-list scanner progress before the first published watchlist; last-run/full-pass work, tracked failures, stale
  activity warnings and independent holdings refresh timestamps. Missing P/E and non-positive ratios are distinct.
- Mid-pass upgrade: deploy rules/web, save the source in the same Apps Script project, preserve properties/trigger,
  then run `scanStatus` for an immediate snapshot or wait for the next slice. **No reset or trigger reinstall.**
- `checkValuation` diagnoses KMB through the script's public Yahoo lookup without touching scan state. In this
  environment a public Yahoo probe returned HTTP 429; the actual user's Apps Script response remains unverified.
- Verified: 253 unit tests, 76 rules tests, scanner emulator integration, lint/build and phone-sized browser checks.
  Integration proves an old checkpoint survives status publication byte-for-byte and resumes from its saved cursor;
  telemetry/source failures are explicit and partial holdings refreshes never erase previously published data.
- The previous investment-list changes were committed/pushed (`39527c1`) and rules/indexes deployed on Nov 5.

### Investment lists and valuation: committed/pushed (`39527c1`); rules deployed
- Independent collapsible holdings lists, new-list creation and separate Overreactions feeds; existing holdings migrate
  once. Every list uses the existing five audience choices, with owner-only edits and inherited result access.
- Expanded stock details: closing-price range context, trailing/forward P/E, industry and available list-local peer
  median comparisons (at least three peers; not industry-wide). No historical P/E or calibrated probability claims.
- Stock/candidate details reuse TextForm to text a note and `#/investment/<listId>/<symbol>` link. The authenticated
  route enforces list access, opens the stock's latest details and reports missing/removed candidates explicitly.
  Links do not grant sharing or embed portfolio quantities, reports or costs.
- Deploy **rules first**, then web; paste the updated scanner and save, preserving trigger/properties/progress.
  Shared recipients see results after the updated scanner writes the new paths; owners retain legacy fallback.
- Verified: 245 unit tests, 75 rules tests, scanner emulator integration, lint and production build. Phone-sized
  browser checks cover migration/sharing, valuation, SMS links, linked report scrolling, missing stocks and revocation.

### 2026-11-05 (scanner off EDGAR): built and pushed (`c938b4c`)
- **The SEC blocks Apps Script.** EDGAR requires a contact `User-Agent` and Apps Script's `UrlFetchApp` always sends
  its own fixed one, so every EDGAR call 403s (found on the user's first real run). The scanner now gets its universe
  from Nasdaq Trader's symbol directory and its stage-2 facts from Yahoo quoteSummary: quarterly YoY revenue growth,
  FCF + margin, net debt/EBITDA, trailing **and forward** P/E (an upgrade: real analyst-estimate forward P/E, scored
  as its discount to trailing), Yahoo's 6-month insider purchase count, and "post-earnings" judged from the next
  scheduled earnings date (right after a report it sits ~a quarter out). `EDGAR_CONTACT` is no longer needed.
- Candidate facts renamed: `insiderBuys6m`, `peTrailing`, `peForward` (were `insiderBuys90d`, `pe`, `peAvg10y`);
  UI and types updated. No rules change — nothing to deploy but the web app (only if the user wants the new fact
  labels; the scanner itself is just a paste into the Apps Script editor).
- Tests: 240 unit, 71 rules, `npm run test:scanner` green with canned Yahoo / Nasdaq data.

### 2026-11-04 (investing + market scanner): built and pushed (`033794c`), rules NOT yet deployed
- **Investing** (§5.13): a new Today section (in More… to start, even for people who arranged Today) — your own stocks (type symbols or import an E*TRADE portfolio CSV) with today's prices, moves, 52-week range, headlines and flags on big moves, plus a **post-earnings dislocation watchlist**: quality mid-caps that fell 15–40% right after earnings while the fundamentals held up, each with a 0–100 score and (with a free Gemini key) a one-page note. Everything is per member and private; nothing is advice and nothing trades.
- **New Apps Script** `scripts/market-scanner/` (its own project at script.google.com, reusing the calendar bot): free data only — Yahoo chart endpoint (Stooq fallback), SEC EDGAR fundamentals + Form 4 insiders (set `EDGAR_CONTACT`), Google News RSS, Gemini free tier. Scans in slices around the 6-minute limit, every 4 hours. Setup: `scripts/market-scanner/README.md`; the user creates the script, sets properties, runs `installTrigger`.
- Rules: `investing/{uid}` owner-only with bot read; `data/{summary,watchlist}` bot-written. **Deploy the rules before the web app.**
- Waiting on the user: create the Apps Script project (README steps), optionally a free Gemini key, then add symbols in Align.
- Tests: 240 unit (incl. the scanner's pure helpers with the worked 88-score example, and the CSV import), 71 rules, plus `npm run test:scanner` (the whole scanner against the emulators with canned Yahoo/EDGAR/news data).

### 2026-10-23 (wall view, adoptable pets, Alexa voice): built, tested, NOT yet committed
- **Wall display** `#/wall` (menu → Wall display): full-screen, read-only time / date, today's calendar (+ tomorrow), to-dos, goals with status and sparklines, and a family photo that changes each minute; live data, midnight rollover, Screen Wake Lock where supported. Meant for an Echo Show's Silk browser or a spare tablet.
- **Adoptable pet** in The Daily from RescueGroups.org (free key; CORS allowed) within 25 miles of Winter Park 32789; the key lives in `config/integrations` (household-only; Settings → Adoptable pets). Without a key: a card with links to Pet Alliance of Greater Orlando, Orange County Animal Services, Petfinder and Adopt-a-Pet. (Petfinder reportedly stopped issuing API keys.) Rules: `config/{doc}` + test.
- **Alexa voice** (`scripts/alexa/`): an Alexa-hosted skill ("Alexa, ask sir georgie to add …" / "…what's on today") posts `{voice, secret, action, text}` to the Apps Script web app; `voice_` in calendar-sync.gs checks `VOICE_SECRET` and adds to the Family Inbox (due today), or to the family list named after a final "to" / "on" ("milk to groceries": `voiceTarget_`, a task list, project or checklist, no date), or reads today. Setup steps in `scripts/alexa/README.md`; the user pastes the new script and creates the skill.
- **Deploy the rules before the web app.** Tests: 139 unit, 44 rules.

### 2026-10-23 (contacts, pet tips, help fixes): built and deployed (`d333829`, rules deployed)
- **Contacts** (§5.10). **Deploy the rules before the web app** (new kind and `contact` field).
- The Daily: Pet Health tip (built in; vet guidance incl. Florida specifics) and a dog / cat fun fact (dogapi.dog / catfact.ninja).
- Help: Today's heading shows the Today topic, To Do (and Also show) its own To Do topic, Archive Pics its own topic (others checked).
- The breadcrumb's section link scrolls that section to the top of the menu (as far as it can).
- Tests: 136 unit, 43 rules.

### 2026-10-23 (import / export): built and pushed (`1722edd`)
- Import / Export on lists (§10.6). Showing To Do's color key also opens the To Do list (hiding the key leaves it). Pin wording says "only you see it" (pins were already personal). No rules change. Tests: 131 unit.

### 2026-10-23 (decks, Title Case, chess, poker, Mini Philosophy): built and pushed (`70adf8a`)
- `samples/flashcards/`: seven decks (state ↔ capital, country → capital, country → continent, U.S. city → state, world city → country, Texas Hold'em odds) built by `make_decks.py`; `tests/samples/sampleDecks.test.ts` (part of `npm test`) checks they all import.
- Today's headings in Title Case ("Archive Pics" for the archive photos, "To Do", "Won't Do", "Pushed to a Later Day", Daily labels).
- The Daily: chess puzzle and lesson, poker odds, Mini Philosophy video (§10.5). No rules change. Tests: 123 unit.

### 2026-10-23 (The Daily, flashcards, breadcrumb): built and deployed (`bcea1ec`, rules deployed)
- **The Daily** (§10.5) and **Flashcards** (§5.9), sharing `RevealCard`.
- **Breadcrumb** on list pages ("Menu › Links › Art"): Menu opens the ☰ menu, the section name opens it with that section expanded (`openMenu`, `utils/menu.ts` `menuSectionOf`, also used by the menu).
- Measure goals' "better is" now defaults from the unit (lower for lb / kg / $ / calories, else higher); the user's Walking goal was set to "lower" by the old default.
- Rules: kind `cards`, `results` map, and results in the rate / watched update path, plus a test. **Deploy the rules before the web app.** Tests: 121 unit, 43 rules.

### 2026-10-23 ("Align Updates" round 2): built and pushed (`76c698f`)
- No family name in what ships or is public: the manifest, About, setup default and test data say "our family"; the top bar no longer shows the household name; real names in source and tests replaced with Sam / Alex / Lee (the repo is public). Older docs and git history still mention them.
- **New tasks without a date** (list quick add, chat): due the day added, so they show on Today, unless Settings says "no date" (`members[uid].newTaskDue`; rules + test).
- **Goal status** (`goalStatus`): none / "4 to go" / Done / "+3 extra"; lower-is-better single measurements say "1.2 lb to go" / On target / "0.8 lb ahead"; totals "… to go" / Reached. Count-up goals (`accumulates`) get "+ more" and Reset.
- Today: "Also show" lists everyone (with counts, 0 included); To do / Done / Won't do / Pushed fold by tapping their titles (`align-day-hidden`); On this day has an "All" photos shortcut.
- Quick adds take "Title: note" (`splitTitleNote`; a time like 3:30 stays in the title).
- Note boxes in edit forms grow to fit their text (`AutoTextarea`, up to 60% of the screen).
- **Deploy the rules before the web app** (they also include the not-yet-deployed `a296af2` changes). Tests: 115 unit, 43 rules.

### 2026-10-22 (pinned links): built and pushed (`a296af2`), rules NOT yet deployed
- **Pin to my menu** for links (when adding, in Edit, or Pin / Unpin on the link's page): a shortcut in your own ☰ menu, under the blog link, that opens the site in a new tab. Stored per person as `household.members[uid].pinnedLinks` (≤ 30 link ids), so it follows you to every device; links you can no longer see drop out. Rules + test.

### 2026-10-22 (pick lists): built, tested, NOT yet committed
- **Pick lists** (§5.8): a new list kind for shows, movies, theater, music, books, games or other; 1–5 stars per person; Tonight with who's here, top 3, Pick for us, and watched days that rest a title for a month. Menu section "Pick lists"; help topic `picks`.
- Rules: kind `picks`, `pickKind`, `ratings` map, `watched` list, and the rate / mark-watched update path, plus a test. **Deploy the rules before the web app.** Tests: 112 unit, 42 rules. Playwright with three accounts.

### 2026-10-22 (help fixes, timer add, Datatype, who can edit): built, tested, NOT yet committed
- Help page: topic chips scroll to their topic (route changes within Help no longer scroll to the top), the chip row stays pinned under the top bar, and the highlight follows the section in view. Topics added for task views, projects, checklists, notes and links; list pages show their own kind's tip.
- Goal timer: "Add 12.5 min" adds the time to the day's entry and resets, so several walks add up (totals: adds to the running total).
- Settings → Goal mini charts: Lines (default) or the Datatype font (`@fontsource-variable/datatype`, OFL; ~70 KB, downloaded only when used; nothing shows until the font has loaded). Check = bars, tally = bars, progressive / measure = sparkline, total = pie.
- **Who can edit** on lists (`editAudience` / `editors`, copied onto tasks like the other privacy fields): absent = anyone who can see it edits (as before). Rules `canWrite` now checks it (and requires being able to see); only the owner changes it. Today shows what you can edit; "Also show" chips add others' view-only tasks (per person or Everyone, remembered). View-only accounts are unaffected.
- **Deploy the rules before the web app.** Tests: 109 unit, 41 rules. Playwright at 390px with two accounts.

### 2026-10-22 (help): built and pushed (`940d561`)
- Help & about page plus ⓘ tips throughout (§10.4). Settings closes when you go to another page (e.g. "More in Help"). No rules change. Tests: 105 unit.

### 2026-10-22 (passwords): built, tested, NOT yet committed
- **Forgot password?** on the sign-in screen sends Firebase's reset email (free; wording in Firebase console → Authentication → Templates). Same message whether or not the address has an account.
- **Settings → Password → Change password:** current password (checked first, which Firebase needs anyway), new one twice, at least 8 characters.
- No rules change. Tested on the emulators (reset email recorded; wrong current password refused; new password works, old doesn't).

### 2026-10-22 (consistency): built and pushed (`ac61878`)
- Section titles with Show / Hide (Goals, On this day / From the archive) toggle when tapped (`SectionHeader onTitleClick`).
- To do's color key starts shown and remembers being hidden (`align-color-key-shown`).
- No big purple buttons: inline add / send buttons are outline icon buttons (`.icon-button`: chat Send, Add board, Suggest, checklist / notes / links / list quick adds, comment Post); dialog and form actions use the compact size (Save, Create, Publish, Apply, Use picture). The sign-in and first-time setup screens keep their full-size button.
- No rules change. Tests: 103 unit.

### 2026-10-22 ("Align Updates" list): built and pushed (`21d78eb`)
The user's own task list "Align Updates" (in Align) held 8 requests; all were done:
- Top bar: the purple "+" became a plain chat-bubble-plus icon (Quick add in chat), like search and theme.
- Day view To do: "+ Add" in the heading opens the add box (stays open for several adds; Esc closes); its submit is an outline ＋ icon button. A swatch next to the count shows the color key (`ColorKey`, shared with the task views). "Push the rest" is now "Push rest" (full wording on hover) so the heading fits a phone.
- Task editor: "+ New list…" in the List chooser and "+ New checklist…" for Add an item (`NewListInline`; your default who-can-see).
- Goals: a sparkline per goal row (`GoalSparkline`: last 14 days, dashed target, dot on the last value; tap for the chart); number boxes in the goal editor can be cleared and retyped (`NumberField` now takes decimals / negatives); an optional **timer** per number goal (`timer: true`; `GoalTimer`: start / pause / reset, Use puts the time in the entry box, keeps running on the device); shared goals show who else logs them ("(with Linda)", `otherLoggers`) and Today lists your own goals first.
- No rules change. Tests: 103 unit, 40 rules. Playwright at 390px.
- Reading the list used the Firebase CLI's sign-in (the user allowed it); marking the tasks done was blocked by the permission check, so the user ticks them.

### 2026-10-21 (entry views): built and deployed (`d8ac8a5`, rules deployed)
- **Every entry opens as a view, with Edit** (tasks, checklist items, notes, links in the side panel via `EntryPanel`; voting items inline): title, facts (status, when, who, list and who can see it, what it waits on), then the **common block** `EntryExtras`: note (sized to its text), links, pictures, **comments**, **Text about this**. Save returns to the view; Cancel leaves the form. The goal page has the same block (goal comments).
- **Comments on any entry** (`commentThread` in db.ts: boards, voting items, `tasks/{id}/comments`, `goals/{id}/comments`); each comment has a 💬 that opens Text about this with the comment as the message. Rules: whoever can see the task / goal reads; members who can see it write; edit / delete own. Plus a test.
- **Links have a name and an address** (`{ url, label? }`; bare addresses saved earlier still read). Views show the name (opens in a new tab) with Show address(es).
- **Section headings** (`SectionHeader`): icon tile, title, count pill, actions on the right — Goals, On this day / Near this day / From the archive, To do / Not done, Done, Won't do, Pushed, and the voting board's Discussion.
- **Deploy the rules before the web app.** Tests: 101 unit, 40 rules. Playwright at 390px.

### 2026-10-21 (HEIC): built and pushed (`cdb8bf2`)
- Day view: **Goals** has Show / Hide and starts hidden each morning; **On this day** starts shown each morning. A change lasts for the rest of that day on that device (`useDailyFlag`, keys `align-goals-hidden`, `align-on-this-day-hidden`).
- The picture editor converts HEIC photos (the user hit "That file isn't a picture this browser can open" on the live site). No rules change.

### 2026-10-21 (stored pictures): built and deployed (`c709097`, rules deployed)
- **Pictures are stored in Align (Firestore), not Cloudinary** (§5.7): the phone's own picker, a built-in crop / rotate editor, full-screen view, and cleanup when removed or deleted. Blog posts still upload through Cloudinary (its Action copies them to Turbify).
- Menu: **Travelin' On blog** link (opens blog.itsallonesong.com in a new tab) under New blog post and Photos.
- Rules: `images/{id}` (get by id for the household, no list, create own ≤ 1 MB data URL, delete own), plus a test. **Deploy the rules before the web app.**
- Tests: 101 unit, 39 rules. Playwright at 390px: upload + crop + rotate (186 KB stored), another family member sees it, remove deletes it, voting item full-screen view.

### 2026-10-21 (on this day fallback): built, tested, NOT yet committed
- On this day falls back to Near this day, then From the archive (§10.3). No rules change. Tests: 98 unit.

### 2026-10-21 (details): built and deployed (`a556ee7`, rules deployed)
- **The same details on every entry** (`utils/details.ts`, `components/UI/Details.tsx`): a note, up to 10 links ("+ Add link", ✕ each) and up to 10 pictures (Upload / From favorites / paste an address; ✕ each). Used by voting items, goal entries, tasks, checklist items, notes and links. Stored as `links` / `images` arrays; the older single `url` / `imageUrl` on items and goal entries read as the first of each and are cleared on the next save. A task's `url` stays its own address (links-list item, "Read:" task), so its `links` are extras. Rows show link / picture marks (`DetailsMarks`).
- **Text about this everywhere:** voting items (link `#/board/<board>/<item>` opens and scrolls to the item, closed ones too) and goals (`#/goal/<id>`), as tasks, items and photos already had.
- Rules: `links` / `images` lists (≤10) on tasks and voting items, plus a test. **Deploy the rules before the web app.**
- Tests: 97 unit, 38 rules. Playwright at 390px.

### 2026-10-21 (photos): built and pushed (`72b1ab9`; psort `dbd94e2`)
- **Favorite photos from psort in Align** (§10.3): Photos page with Text this photo, On this day on the day view, From favorites in the blog composer and in note/link/picture boxes. No rules change. Blog photo boxes no longer overflow on phones.
- **psort** (separate repo): `publish-browse` writes an `.htaccess` that also lets Align read the manifest. The user needs to run `psort publish-browse` once to upload it; until then Align's photo features stay empty (On this day hides itself).
- Tests: 95 unit, 37 rules. Playwright at 390px with the manifest served by the test.

### 2026-10-21 (later): built and deployed (`b595580`)
- **Five privacy choices everywhere** (§5.2): Only me · Parents · Family · Chosen people · Everyone, through one `AudiencePicker`; default Everyone (lists, goals, Settings "Who can see new things", inbox / reading list, new voting boards). No "grandparents" wording anywhere; boards offer Family / Everyone.
- **Goals: who can view vs who can log** (§5.6): two pickers (view default Everyone, log default Only me); others see progress read-only; menu ▸ Goals groups goals (My / Shared / <Name>'s). Only the owner changes a goal's settings.
- **Progressive toward a goal** (down or up, stops at the goal; the axis doesn't start at 0 for decreasing goals; no suggestion before the start date) and a **Running total** kind (Add amount, several people, stepped chart vs target).
- **Note, link or picture on any goal day** (shared `Details` component, also used by voting items); table column with indicators; view-only people get a "Notes and pictures" list.
- **Icons default to Outline** (Emoji is still a choice). New drawings: parents, everyone (globe), photo.
- **📷 Photos** in the menu opens the blog's photo browser (psort's published favorites, https://blog.itsallonesong.com/browse.html).
- Rules: `total` kind, `editAudience`, `editors`, `canLogGoal`; non-owners may change only `log`; defaultVisibility parents/everyone. **Deploy the rules before the web app.**
- Tests: 92 unit, 37 rules. Playwright at 390px with three accounts (owner, a co-logger, a view-only account).

### 2026-10-21: built and deployed (`201927e`)
- **Faster start:** `index.html` holds a static outline (top bar + placeholder blocks, theme-aware, inline CSS) that shows before any code downloads; `AppSkeleton` reuses it while the session and first data load. Firestore uses a **persistent device cache** (`persistentLocalCache`, multi-tab), so later opens show the last data at once; **Sign out** terminates Firestore and clears the cache, then reloads.
- **Menu sections collapse** (`Sidebar` `Section`): one open at a time, remembered (`align-menu-open`); a collapsed heading shows its count and is highlighted when the current page is inside it.
- **Quick adds clear at once** (`addTaskNow` returns the id immediately; `createTask` still awaits): repeated taps on a slow connection had added one link 6 times. Links also refuse an address already in the list.
- **New pages start at the top** (AppShell scrolls window and main panel on route change).
- **Reading list:** adding a link can also make a "Read: <name>" task (`linkId`, `url`) in the "Reading list" task list (created on first use, default privacy) or any task list; links show 📖 to read / ✓ read; tasks with a `url` show ↗ and "Open the link". Rules + test for `linkId`.
- **Voting items:** editable title plus optional note, link and picture (`note`/`url`/`imageUrl`; pictures via the blog's Cloudinary widget or a pasted address); tap an item for details and **comments**; each board has a **Discussion**. Comments live in `boards/{b}/comments` and `boards/{b}/items/{i}/comments` (members write their own, edit/delete only their own; anyone who can see the board reads). Rules + tests. Phone layout of vote rows fixed (title keeps room; buttons wrap below).
- Tests then: 85 unit, 36 rules. Playwright at 390px, plus the startup outline checked on the production build with the JS held back.
- **Icon styles** (⚙ Settings → Icons, per device, `align-icons`): Emoji, Emoji gray, Outline, Solid, Duotone. `components/UI/Icon.tsx` draws each icon once on a 24×24 grid in three layers (`fill`, `line`, `detail`), so the three flat styles come from one drawing (Solid knocks the detail out in the background color). The top bar, menu, row actions, badges, privacy markers and main buttons use it; option text, chat replies and ✓/✕ glyphs stay text. Isometric was considered and left out (it's an illustration style that doesn't read at 16–20px).
- **Blog nav:** ✍ Post removed (blog repo `1a0b16e`); posting starts in Align.

### 2026-10-20: built, tested, NOT yet deployed (uncommitted until the user asks)
- **Day view** as Today (§8): done / won't do / pushed per day, ⏭ next day, ✕ won't do, Push the rest; `finishedOn` + `pushedFrom` on tasks (rules + tests).
- **🎯 Goals** (§5.6, §10): check / tally / progressive / measure, day strip, Goals page, goal page with chart + table; `goals` collection (rules + tests).
- **Links** lists (§5.2, §10) with a category tree, address/notes switches, sharing the address.
- **✍ New blog post** in Align with Text the link (§10.2); GitHub token per device in Settings. Blog nav **✍ Post** (blog repo commit `bfb15f4`, unpushed).
- **🔍 Search**, keyboard shortcuts, home-screen install (manifest + icons), phone top bar "+".
- Tests: 85 unit, 34 rules, calendar run. Checked with Playwright at 390px (day view, goals incl. charts in light/dark, links, blog posting with GitHub and Cloudinary mocked).
- **Deploy order:** rules first (`npm run deploy:rules`), then the web app (the user runs `deploy:web`).
- **Security fix (2026-10-20):** the old `blogupdate.html` / `image-rotation.html` had a classic GitHub token written into them; the user revoked it. Both pages now ask for a token and keep it in the browser (not in git; the user uploads them to Turbify).

### 2026-10-11 (other agent, deployed): project prerequisites and task editing
- Task-panel prerequisite choices default to the selected project (**Show other tasks** widens it); **Delete** beside Save; quick-add a checklist item from the task panel; project tasks default their start to today; **Next task follows [last task]**; prerequisite / priority / date ordering with **Select order** linking. No new stored fields. This is live (verified 2026-10-20).

### Where things stand (2026-10-11)
- **Everything below is built, tested, committed, pushed and deployed.** `main` = `1595fc9`; the live site (https://align.itsallonesong.com) serves that build, and the Firestore rules from that commit are deployed to `align-a32c1`. The calendar sync script with event links is deployed in Apps Script.
- **In use by:** Steve only so far. Linda's and Camilla's accounts haven't been created (see "Waiting on the user").
- **Tests:** 69 unit (`npm test`), including project linking, date defaults and batched writes; 30 security-rule (`npm run test:rules`), and the calendar script's emulator run (`npm run test:calendar`, 17 checks). Each feature was also checked in a phone-sized browser with Playwright against the emulators (scripts are throwaway, kept outside the repo; see "How to work on it").

### What's built (by area; details in the spec sections)
- **Tasks and lists** (§5, §8, §10): task lists, projects (dependencies, scheduling engine, timeline, shift previews, conflicts), checklists, notes. Statuses To do / Doing / Done / Canceled. Today / Everything / My / Family / Work views with filters, sorts, color key, Ready-to-do filter. Quick add that keeps focus; finished items crossed off with remembered hide toggles.
- **Dependencies you can see:** ⏳ Waiting on / Unblocks N on cards, a confirm before ticking a waiting task, ✓/✕/⏳ prerequisite links and **Needed by** in the panel.
- **Privacy** (§5.2, §11): 🔒 Just me, 👪 Family (+ visible to viewers), 👥 Chosen people (`sharedWith`) with a **Parents** shortcut. Per-person default privacy in Settings (applies to new lists and to adds without a list: Inbox / Family Inbox). Markers, color key and plain sentences everywhere.
- **Chat** (§9): add / done / cancel / move / meet / recalculate / show / vote / text / help, fuzzy matching with pick buttons.
- **Texting:** `text <name> [about <task>:] <message>` and **💬 Text about this** (panels, and a 💬 on task and checklist rows) open Messages filled in, with a `#/task/<id>` link. Numbers come from each person's Settings. No in-app messaging or push (decided 2026-10-11: replies arrive as normal texts, so an Align inbox adds little).
- **Google Calendar** (§5.5): one-way import every 15 minutes into "Family Calendar"; **↻ Refresh calendar** (Apps Script web app, membership-checked, 1-minute cooldown); **📅 Google Calendar ↗** with auto-refresh on return; events open in Google Calendar from their panel.
- **Voting** (§7): boards, weekly rollover tokens, ranking, chosen/archive.
- **Settings:** default privacy, mobile number, Parents, theme. **Dark mode** (per device, no flash).

### Waiting on the user (can't be done by an agent)
0. ~~Adding Linda and Camilla~~ (done 2026-11-02). Anyone else: the README's **Adding a person**.
1. **Set the Parents group now** (⚙ Settings → Parents → tick You). Whoever sets it first controls it; do it before other accounts exist.
2. ~~Create Linda's and Camilla's accounts~~ (done; see the README's **Adding a person** for anyone else).
3. **Each person adds their mobile number** in ⚙ Settings so "text <name>" works; Linda ticks herself under Parents (Steve can also tick her).
4. Optional: grandparents as `viewer` accounts (README → **Adding a person**).

### Next ideas (not started; ask before building)
- Goals: reminders, and a weekly goals summary; recurring *tasks* are still separate from goals.
- Recurring tasks (watering, monthly flea meds) (§3.2).
- Reminders / phone alerts: web push needs a sender; the Apps Script could send via Firebase Cloud Messaging for free, but setup is heavier and iPhones need Align added to the home screen.
- "I'll do it" / claim buttons on family tasks and calendar events (answers "who's picking up Camilla?" in the app).
- Typed "show …" commands still leave the chat open over the page on phones.
- The Firebase SDK makes the JS bundle ~880 KB: code-split if first load feels slow.
- Commit the Playwright smoke checks as real tests.
- Settings for weekly tokens and pets (currently Firestore console).

### How to work on it
- Read CLAUDE.md first (commands, rules for agents). The user asks for "commit and push" explicitly; then usually "deploy the rules"; they run the web upload themselves and ask the agent to verify the live site.
- **Workflow that has worked:** change code → `npx tsc -b`, `npm run lint`, `npm test` → `npm run test:rules` if rules changed → browser check → update this section and CLAUDE.md test counts → commit when asked → `npm run deploy:rules` (if rules changed) → user runs `deploy:web` → verify the live bundle.
- **Browser checks:** install `playwright-core` into a scratch folder (e.g. `/tmp/align-pw`), use the cached headless shell at `~/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`, run against `npm run emulators` + `npm run seed` + `npm run dev -- --port 5199`. Use a 390×800 viewport. Sign in as `steve@`/`wife@`/`daughter@example.com` (password `align-dev`) to test sharing across accounts. To test the Refresh button, point `VITE_CALENDAR_SYNC_URL` at a small local stub that returns `{"ok":true,…}` with `Access-Control-Allow-Origin: *`; `npm run test:calendar` loads real imported events into the emulator.

### Environment
- **WSL Ubuntu 24.04.** Node **v24.21.0** via nvm (`~/.nvm`); load it with `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"`.
- `firebase-tools` 15.31 under nvm, logged in as steve.john.nelson@gmail.com. Java 21 for the emulators.
- **Firebase:** project `align-a32c1` (alias `prod` in `.firebaserc`; default alias `demo-align` for the emulators). Web config and `VITE_CALENDAR_SYNC_URL` are in `.env.production.local` (gitignored).
- **Turbify:** docroot `/align.itsallonesong.com`, explicit FTPS to `cpanel292.turbify.biz` as `sjnelson@itsallonesong.com` (password: the user types it). LiteSpeed, HTTPS forced by `public/.htaccess`.
- **Apps Script:** "Align calendar sync" in the user's Google account; script properties hold the bot login and calendar id; deployed as a web app (execute as me, anyone).
- **Emulator:** project `demo-align`, UI at http://127.0.0.1:4000. Test accounts (password `align-dev`): `steve@`, `wife@`, `daughter@` (members), `grandparent@` (viewer), `calendar-bot@` (bot), all `@example.com`.

### Gotchas
- **Tasks copy their list's `visibility`, `ownerId`, `viewerVisible` and `sharedWith`.** Any code that changes those on a list must update its tasks in the same batch (`updateList`); moving a task re-copies them (`updateTask(…, moveTo)`). `copiedFields` handles all four, including deleting `sharedWith` when a list stops being shared.
- **`sharedWith` must exist only on shared docs** (rules: `sharedOk`). That's what makes the single "shared with me" query provable by the rules.
- **Checklist items and notes are task docs.** `DataProvider` splits them into `listItems`; anything that should treat them as tasks (or not) must pick the right array. List deletion and visibility batches use both.
- **Queries must match the rules** (`visibleQueries`). Viewers must use `where("viewerVisible","==",true)` for family docs.
- **Deploy rules before the web app** whenever the rules changed.
- **The household listener ignores snapshots with `hasPendingWrites`** (otherwise first-time setup raced the rules into "Missing or insufficient permissions"; production-only).
- **TaskDetails is re-keyed on the task's full JSON** so its form never keeps stale dates after a shift.
- **The `#/task/<id>` view is derived, not stored:** AppShell shows the linked task while the hash is a task link; selecting another task or closing the panel moves to `#/list/<id>`.
- **Number inputs** use `NumberField` (clamping on every keystroke made "0" impossible to delete).
- **Controlled checkboxes tick after the database confirms:** in Playwright use `click()` + a short wait, not `check()`. Headless Chrome has no emoji font, so emoji show as boxes in screenshots.
- **Don't `pkill -f <pattern>` / match `ps` output in the same shell command line that contains the pattern:** it kills the calling shell. List PIDs in one command, kill them in the next.
- `vite build` warns that the chunk is over 500 KB (the Firebase SDK); harmless.
- npm skipped the install scripts for `@firebase/util` and `protobufjs`; harmless.
- `firestore.indexes.json` declares the collection-group index on `votes.uid` for the token-balance query; the shared-with-me queries need no composite index.
- No spaces in generated file or folder names (user preference). Pushes go over SSH.

### History
- **2026-09-25/26:** design reviewed; scaffold; security rules.
- **2026-10-07:** MVP (lists/tasks, scheduling engine, timeline, voting, chat, first-time setup); first deploy; Google Calendar import (Apps Script, calendar bot).
- **2026-10-08:** Today fixes (ticked tasks, clock order), quick-add "for" fallback, phone task panel; Canceled status; visible dependencies; menu backdrop; dark mode; 15-minute sync + Refresh button; number boxes.
- **2026-10-09:** checklists and notes; crossed-off finished items with hide toggles; Save at the top of panels; per-person default privacy, markers, color key; chat buttons close the chat.
- **2026-10-10:** Google Calendar link with auto-refresh on return; event links stored by the sync.
- **2026-10-11:** 👥 sharing with chosen people + Parents; texting (chat and panels) with task links; Parents group lock; 💬 on rows; Settings alignment. (Other agent:) project prerequisite ordering and task-panel streamlining.
- **2026-10-20:** day view with day history; Goals with charts; Links; blog posting in Align; search, shortcuts, home-screen install; blog pages' embedded token removed.
