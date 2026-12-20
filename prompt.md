# Build CastContext: Lightweight AI Podcast Player (PWA)

Build a lightweight, mobile-first Progressive Web App (PWA) for listening to podcasts and immediately pausing at any moment to ask questions or debate the episode with an LLM that has the entire transcript in context.

## Tech Stack
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS
- **PWA & Car Controls:** `manifest.json` + Service Worker for installability, and the browser **Media Session API** (`navigator.mediaSession`) so play, pause, and ±15s skip work from lock screens and car Bluetooth steering-wheel controls.
- **Audio:** Native HTML5 `<audio>` element with playback speed controls (1.0x–2.5x), persisted playback position in `localStorage`, and automatic 3–5s rewind when resuming after an AI Q&A turn.

## Core User Flow & UI
1. **Episode Loader:** Allow pasting any podcast RSS feed URL (or selecting from 2–3 preloaded sample episodes with mock transcripts for instant local testing). Parse the feed, check for `<podcast:transcript>` tags, and display the episode list.
2. **Player & Synced Transcript View:**
   - Top/bottom persistent audio bar with Play/Pause, -15s/+15s, speed toggle, and a prominent **"Pause & Argue"** button.
   - Scrollable, timestamped transcript panel that highlights the active segment during playback and lets the user tap any line to seek to that timestamp.
3. **"Pause & Argue" Drawer / Modal:**
   - Clicking **Pause & Argue** immediately pauses the `<audio>` player, captures `currentTimestampMs`, and opens a clean chat drawer.
   - Support both text input and a **Hold/Tap-to-Speak** mic button (using `MediaRecorder` or Web Speech API for quick voice capture).
   - Provide quick-action starter chips like *"Challenge this point"*, *"Steelman their argument"*, and *"Summarize what led up to this"*.
   - Include a **"Resume Episode (Rewind 5s)"** button to jump right back into listening.

## Backend API Routes (Next.js Route Handlers)
1. `POST /api/episodes/ingest`
   - Accepts `{ guid, audioUrl, transcriptUrl? }`.
   - Computes a deterministic hash (`SHA-256` of `guid` or `audioUrl`) to deduplicate episodes so previously seen episodes are returned from cache (use an in-memory/JSON store for local dev, structured cleanly so it can swap to Postgres/Firestore).
   - If `transcriptUrl` is present (`.vtt`, `.srt`, or `.json`), fetch and normalize it into `{ startMs, endMs, speaker?, text }[]`. If missing, return a clear status stub for the Cloud Run Whisper fallback.
2. `POST /api/argue`
   - Accepts `{ episodeId, currentTimestampMs, userMessage, history }`.
   - **Lazy Context Loading:** Do not call the LLM when playback starts—only on the first `/api/argue` call.
   - Extract the **90-second local window** immediately preceding `currentTimestampMs` and pass it alongside the **full episode transcript** (structured with static system prompt + full transcript first to maximize implicit prompt caching on Gemini).
   - Use a sharp, analytical "intellectual sparring partner" system prompt that directly addresses what the host/guest just said at `currentTimestampMs` while drawing on the broader episode context.
   - Stream the response back to the UI (using Server-Sent Events or ReadableStream).

## Deliverables
- Clean project structure with `.env.example` (for `GEMINI_API_KEY`).
- Working local demo mode with sample timestamped transcript data so the Pause & Argue loop can be tested immediately without external API keys if needed.


## changelist 1.1
- add the artwork for the poscast to the Player screen while it is playing. Allow me to choose layouts where I have the artwork, or I have segments of transcription.
- I want to also enable sentiment analysis, and specifically how the sentiment of the show relates to a specific subject.  Add a sentiment analysis page on which I can enter a term, like "Joe Biden" for example. If the sentiment of the transcript is postive toward Jow biden then show the positive parts of the transcript in green. If it is negative then mark it in red.  If it is unrelated then clean, uncolored text is what is needed.  If I am listening to Ezra Kleins episode on animal cruelty I want to see read for the part referring to the bad industrial farming practices, and green for the parts referring to humaning cage-free practices.
 - When I skip forward on the podcast I want the appropriate segment of the transcription to be highlighted. I do not want to have to search for the point I am at in the audio.
 - add a settings page that allows me to setable to choose voices.
 - When I challenge a point, I want the models reponse to be verbal in the voice I choose.  I would like the back and forth to be conversational. 
 - Create a firestore instance for storing the transcript and metadata but not the full text.  The key should be a hash of the title of the podcast and episode.  The document should contain the metadata and a link to document stored in google cloud storage.
 - when the podcast is selected we hash it and check forestore for that hash. If we find it we load the metadata and fetch the transcript from GCS so not transcription is required.
 - create a "next up" page where we can queue up podcasts and proactively transcribe them. The sentiment analysis page must be available to view sentiment as soon as the podcast has been transcribed.


 ## Changelist 1.2
 - create  a button called "show highlights".  The segments of the transcript that are colored green or red in the sentiment analysis page should be shown in the same color in this view.  In addition segments that are particularly insightful or interesting should be highlighted in blue.  If the entire transcript is colored and no segments are highlighted in blue the view should just show the transcript with the colored segments showing their color.
 - Add a toggle button on the player screen that allows the user to choose between the transcript view and the "highlights" view. 
 
## Changelist 1.3
-  create a separate admin site
- the admin site allows me to view all the transcripts in GCS, and metadata in firestore
- the admin site allows me to provision new users, who are authticated with google oauth and authorized from a users table in firestore.  Any use with a level of 'admin" has access to the admin site.  barry.searle@gmail.com is the forst admin.
- admin site allows me to configure the whisper pool, and set up if it is local or cloud run based, and if it uses GPU or CPU.


## Changelist 1.4
- I dont like this voice you have selected for output. It doesnt sound very realistic. How can we can a more realistic human voice? 

## Changelist 1.5
- Add a "Following Page" allow me to follow a podcast and automatically transcribe new episodes as they become available, and add them to my "Next Up" page. 

## Changelist 1.6
- When I try to queue a new episode from a mobile device I just get network errors. It tries 3 times for 15s and fails.
- When I move from one device to another, by queue seems to get lost. The queue should remain in place. The position in the current episode should also be the same, or close.
- on the mobile app (web app) sentiment, feeds and voices should be under advanced.


## Changelist 1.7
- make the interface more like pocketcasts (https://www.appsntips.com/home/pocket-casts-review-7/). "Podcasts" comntains podcasts I am following, or subscribe to.  Playlists allows me to group them. Downloaded is a playlist containing all the downloaded podcasts. Discover is like the current "Search". It allows the user to enter an rss feed or search based on categories, genre, tags, and trending.  "Up Next" shows the Queue. Whats currently playing and what is queued up to play next.  Profile shows the logged on users login, number of podcasts they have "Followed", and analystics. We will add to analytics over time.
- switch to just having clear square icons for the various functions rather than a text descrption on every button.


## Changelist 1.8
- I found that when a different user logs in they get my queue and podcasts. This is not the intention. Every new user has their own queue. Their own statistics and listening time.  Change it so every new user starts with a sample podcast.

- move the "Mark as Played" button to the right. I want it slightly separated from the skip forward and play/pause.

- by default do not show the transcription. Default to artwork and play controls.  Have an unpack button to the right of the play controls though, so the user can pause to unpack something.  For some reason on the webapp in player mode on android there is no unpack bitton the the right of the controls.  The unpack button should always be there.


## Changelist 1.9
- dont show the transcript on the player page by default.  I want it to be clean. Have a "View" dropdown button that allows the user to choose between "Artwork", "Transcript", "Highlights", and split which gives the user the option to view the artwork and transcription side by side.  Artwork should be the default.  It should show the artwork and the play controls with the skip forward and skip back buttons, the play pause button, and the mark as played button.  The player is centered on the page.  When the user clicks on "Transcript" it shows the transcript of the current episode.  The player moves to the bottom of the screen and slides under the transcript.  When the user clicks on "Highlights" it shows the highlights of the current episode.  The player moves to the bottom of the screen and slides under the highlights. 
- The player page must not have "Up next" on it.  This is a distraction.  The up next page is available from the navigation menu.  We should add a "cast" icon to the bottom bar, next to the search icon.  When clicked it allows you to cast what is playing to a cast enabled device on the network.




## Changelist 2.0
- When in transcript mode, ensure the default on the transcript is not autoscroll.  Persist the users settings. If they turn on out-scroll then persist it, but if they do not turn on autoscroll do not default it on.

- when transcript is on and autoscroll is on, the button to trun autoscroll off, must always be available without having to scroll to the start of the transcript. Freeze the view dropdown, show highlights, and autoscroll buttons.


## Changelist 2.1
- for every user, I want to keep the questions asked of the agent, and the responses given. For now, during the test phase we can keep the actual user id, but ultimately we will need to ensure the users privacy by logging questions and answers under a deterministic hash of the users logon.

- add the ability to add a bookmark to a specific part of a podcast. Add a button the user can click. and a Bookmark "Pill" appears on that segment.  All bookmarks get saved to the users firestore object.  Dtore bookmarks in a new collection in firestore that clearly reference the parent user, and podcast. I want to be able to view a heirarchy of user-->Podcast-->bookmark. I also want to see podcast-->bookmark, so I can see highly bookmarked locations.

- when the user clicks "Unpack" to ask a question, that location must automatically be bookmarked. The "Unpack" bookmark must have a specifica attribute of "Unpack", and must have the question and the response.

- after listening to a podcast I want the user to be able to review a summary of the podcast, that includes the perspective they shifted to with their questions and answers.

- add a section to the queue page that is the "Listened to" section.  This contains all the podcasts you have listened to and on the right-hand side is a button that takes you to the "listening Summary". The Listening Summary page pops up when you click it and tells you when you listened, how long it took you, how many questions you asked, what are the associated bookmarks. When you click on a bookmark with "Unpack" Q&A I want you to display the question and answer.  At the bottom should be a summarize button that explains the thesis of the podcast, and what you discovered with your Q&A. Did you validate the thesis, or did poke holes in it, and where.



## ChangeList 2.2
- when I go into the discover page the default input boc should be ready to seach by name rather than expect an rss feed. Most podcast listeners have no idea what an rss feed is.
- on the "Following" page, when I click on a podcast I must be taken to that podcasts specific page.  This page should display all the episodes of the podcast in reverse chronological order, with the most recent episode at the top.  On the top of the page should be a button to "Follow" or "Unfollow" the podcast. I also need to be able to see the show notes.
- on the player page I should be able to see the show notes for the episode I am currently listening to in a collapsible section below the podcast player.  
- when I click unpack, the microphone shoud open. I should not have to click to open the mic.


## Changelist 3.0

You are a senior full-stack and PWA engineer working in `~/development/depthcasts/`.
Your goal is to refactor Depthcasts so its everyday listening UX, information architecture, and queue mechanics feel as crisp and intuitive as **Pocket Casts**, while elevating **Transcripts & "Unpack"** (pausing an episode to search, question, fact-check, or debate what was said using full-transcript LLM context) as a first-class workflow.

Keep the stack lightweight, fast, and aligned with our Cloud Run deployment (`depthcasts.com`).

### Step 1: Codebase Audit & Route Mapping
1. Inspect the repository structure, frontend framework, state management, service worker setup, and backend transcript/Whisper endpoints.
2. Map all existing routes, components, and state stores to Pocket Casts' core surfaces:
   - `Podcasts` (subscriptions grid, unplayed badges, show detail, smart filters)
   - `Up Next` (active queue + collapsible Recently Finished tray)
   - `Discover / Search` (shows, episodes, and full-text transcript search)
   - `Profile / History` (full listening history, storage/cache management, Unpack logs)
   - `Now Playing` (persistent mini-player + expandable full-screen player + Unpack drawer)

### Step 2: Refactor `Up Next` & Listening History to Match Pocket Casts
1. Update `Up Next` to support:
   - Drag-and-drop (and accessible keyboard/button) queue reordering.
   - Quick actions on every episode: `Play Next`, `Play Last`, `Remove from Queue`.
   - Automatic removal from `Up Next` when an episode finishes, appending it to Listening History.
   - A persistent pinned mini-player anchored above the primary navigation bar.
2. Keep the last 10 completed episodes on the `Up Next` screen inside a compact, **collapsible "Recently Finished" tray** (collapsed or compact by default so `Up Next` stays focused, while allowing one-tap undo or immediate **Unpack** review).
3. Move unbounded chronological listening history to the `Profile / History` view with search and filter support.

### Step 3: Lightweight PWA Offline Caching (Audio + Transcripts)
1. Implement/update the Service Worker + Cache API + IndexedDB layer:
   - Request persistent storage (`navigator.storage.persist()`) where supported.
   - When the app is open, automatically pre-cache both the **audio file** and **structured transcript** for the **next 1–2 episodes** in `Up Next`.
   - Automatically evict unpinned completed episodes from the offline cache to stay well within mobile browser storage quotas.
   - Preserve a manual **"Keep Offline"** toggle per episode that pins both audio and transcript until unpinned.

### Step 4: Elevate Transcripts & "Unpack" as First-Class Primitives
1. **Transcript Status Badges:** Display clear, subtle metadata badges on every episode row (`Unpack Ready`, `Transcribing…`, or `Transcribe`) wired to the existing pre-ingested transcript store and async Cloud Run Whisper pipeline (preserving audio-hash deduplication).
2. **Cross-Episode Transcript Search:** Ensure `Discover / Search` queries indexed transcripts so users can search exact phrases ("find what was said") and jump straight to that timestamp.
3. **Now Playing + Unpack Loop:**
   - Mirror Pocket Casts' clean `Now Playing` layout (artwork, scrubber, 15s/30s skip, speed, sleep timer, Up Next drawer).
   - Add a live, clickable timestamp-synced **Transcript** view and a prominent one-tap (and optional voice-triggered) **Unpack** button on both the `Now Playing` screen and mini-player.
   - Tapping **Unpack** should smoothly pause playback, open the Unpack Q&A/debate drawer, and seed the LLM context with the full episode transcript, speaker/timestamp metadata, and the user's exact playback timestamp.

### Step 5: Deliverable & Verification
After making the changes, output:
1. A concise **Diff Summary** grouped by architectural area (`Navigation`, `Up Next & History`, `Offline PWA Cache`, `Transcripts & Unpack`).
2. A **Verification Checklist** covering queue reordering, history rollover, offline cache behavior, transcript badge states, and end-to-end Unpack context injection.

