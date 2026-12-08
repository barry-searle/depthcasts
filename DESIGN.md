# Depthcasts (`depthcasts.com`) — Project Overview & Design Document

## 1. Project Overview

**Depthcasts** (`depthcasts.com`) is a mobile-first Progressive Web App (PWA) for listening to podcasts and immediately pausing at any moment to debate, interrogate, or explore the episode with an AI sparring partner that has the full episode transcript in context.

### Core Goals
- **Conversational listening:** Pause playback, speak or type a challenge, hear a realistic spoken response (**Google Cloud TTS Chirp 3: HD**), and resume with an automatic 5-second rewind.
- **Hands-free / car-friendly playback:** Full **Media Session API** support (lock screen & Bluetooth steering-wheel play/pause and ±15s skip), installable PWA (`manifest.json` + Service Worker), playback speed (`1.0×–2.5×`), and persistent `localStorage` resume positions.
- **Zero redundant transcription:** Deterministic episode deduplication (`SHA-256(podcastTitle::title)`) backed by **Firestore** (metadata + pointers) and **Google Cloud Storage** (full transcripts + incremental resume checkpoints).
- **Flexible, cost-aware Whisper compute:** Switch dynamically between **Local Apple Silicon GPU** (`mlx-whisper` on Metal, \$0) and **GCP Cloud Run** (CPU or fractional **NVIDIA RTX PRO 6000 `0.5×`** GPU) from an RBAC-protected Admin Console (`/admin`).

---

## 2. System Architecture

```mermaid
flowchart LR
    User["Mobile / Desktop PWA\n(Next.js 15 App Router)"] --> API["Next.js API Routes\n(/api/*)"]
    Admin["Admin Console (/admin)\nGoogle OAuth + RBAC"] --> API

    API --> FS["Cloud Firestore\n(Metadata, Jobs, Logs,\nUsers, Following, Config)"]
    API --> GCS["Cloud Storage (Private)\ngs://intellicast-transcripts-516918\n(Transcripts & Checkpoints)"]
    API --> Gemini["Gemini API\n(gemini-3.5-flash-lite)\nUnpack, Sentiment, Highlights"]
    API --> TTS["Google Cloud TTS\n(Chirp 3: HD Voices)"]

    API -->|"mode: local"| LocalW["Local Whisper (MLX)\n127.0.0.1:8080\nApple M5 Max Metal GPU"]
    API -->|"mode: cloud_run\n(OIDC Bearer Token)"| CloudW["Cloud Run: intellicast-whisper\nus-central1 (--no-allow-unauthenticated)\n0.5x NVIDIA RTX PRO 6000 / CPU"]
```

### Technology Stack
| Layer | Technology |
|---|---|
| **Frontend & API** | Next.js 15 (App Router), React, TypeScript, Tailwind CSS |
| **LLM** | Google Gemini (`gemini-3.5-flash-lite`) with streaming responses & implicit prompt caching |
| **Voice Synthesis** | Google Cloud Text-to-Speech **Chirp 3: HD** (11 US/UK voices) |
| **Database** | Google Cloud Firestore (Native mode, `us-central1`, project `intellicast-516918`) |
| **Object Storage** | Private GCS bucket `gs://intellicast-transcripts-516918` |
| **Transcription (Cloud)** | FastAPI + `faster-whisper` (`ctranslate2>=4.5.0`) on CUDA 12.8 / Cloud Run |
| **Transcription (Local)** | FastAPI + `mlx-whisper` (`float16`) on Apple M5 Max 40-core Metal GPU |
| **Auth (Admin)** | Google OAuth 2.0 + signed HTTP-only session cookie + Firestore `users` RBAC |

---

## 3. Application Surfaces & Core Flows

### Proposed Mobile UI (Google Pixel 11 Pro XL)
![Depthcasts on Google Pixel 11 Pro XL — Split-Mode Player & Unpack Drawer](docs/images/depthcasts-pixel11proxl-mockup.jpg)

### Listener App
- **Player (`/`)**: HTML5 `<audio>` player, ±15s skip, `1.0×–2.5×` speed, artwork + 3 layout modes (`Split`, `Artwork`, `Transcript`), Top 10 **Up Next** quick-play rail, auto-scrolling synced transcript on seek/skip, and **Highlights** toggle (green/red sentiment + blue insightful moments).
- **Unpack Drawer (`POST /api/unpack`, `POST /api/tts`)**: Pauses audio, captures `currentTimestampMs`, sends the **90-second local window** plus the **full transcript** to Gemini (static prefix first for prompt caching), streams the reply, speaks it in the chosen Chirp 3: HD voice, and rewinds 5s on resume.
- **Search (`/search`, `GET /api/search`)**: Searches local transcripts and the iTunes Search API with one-click `+ Follow` and `+ Next Up`.
- **Following (`/following`, `/api/following`, `/api/following/check`)**: Persists followed RSS feeds in Firestore `followed_podcasts`, polls every 5 minutes, and automatically queues new episodes into **Next Up**.
- **Next Up (`/next-up`, `/api/episodes/transcribe`)**: Proactive background transcription queue with exponential-backoff retries, manual Retry, Remove (with `AbortController`), Clear All, and Delete from Library (persistent tombstones in `.intellicast-deleted.json`).
- **Sentiment Analysis (`/sentiment`, `POST /api/sentiment`)**: Evaluates transcript sentiment toward any user-entered subject (green = positive, red = negative, uncolored = neutral) and feeds the Player's Highlights view (`POST /api/highlights`).
- **Settings (`/settings`)**: Voice selector across 11 Chirp 3: HD voices (including UK accents) with live preview.

### Admin Console (`/admin`)
Protected by Google OAuth + Firestore `users` RBAC (`level === "admin"`, seeded with `barry.searle@gmail.com`) plus a localhost-only `gcloud` dev sign-in helper:
- **Whisper Queue:** Real-time KPIs, cost economics, clickable Job Inspector modal, stale-job detection (>3m without heartbeat), and checkpoint resume.
- **Logs:** Unified viewer merging Firestore `admin_logs`, Cloud Run scaling events (`Starting new instance` / `Shutting down`), and both Local + Cloud Run `whisper_benchmark` runs.
- **Firestore & GCS:** Inspects cached episode metadata and GCS transcript objects.
- **Users:** Provision/remove admin and listener accounts.
- **Whisper Pool:** Live switching between **Local** and **Cloud Run**, L4 vs. **RTX PRO 6000 (`0.5×`/`1.0×`)** cost-per-minute matrix, opt-in **"Ping Live Health"** button (avoids waking scaled-to-zero GPUs), and one-click **"Release Cloud Run Pool"** button.
- **Voice Setup:** Global voice configuration (`config/voice_setup`).

---

## 4. Data Model & Persistence

### Firestore Collections (`intellicast-516918`, `(default)`)
| Collection / Doc | Purpose |
|---|---|
| `episodes/<sha256>` | Episode metadata + `gcsUri` pointer (no full transcript text). Keyed by `SHA-256(normalized(podcastTitle::title))`. |
| `followed_podcasts/<id>` | Followed podcast RSS feeds, artwork, and last-checked timestamps. |
| `transcription_jobs/<episodeId>` | Live queue state, progress %, checkpoint metadata, events timeline, benchmark metrics, and cost. |
| `admin_logs/<id>` | Audit events (`job_started`, `job_completed`, `job_failed`, `pool_config_changed`, `pool_scale_down`, `whisper_benchmark`). |
| `users/<email>` | RBAC records (`level: "admin" \| "user"`). |
| `config/whisper_pool` | Active transcription routing (`mode`, URLs, desired hardware shape, `minInstances`, `maxInstances`). |
| `config/voice_setup` | Default TTS voice configuration. |

### Google Cloud Storage (`gs://intellicast-transcripts-516918`)
- `transcripts/<titleHash>.json`: Final normalized transcript (`{ startMs, endMs, speaker?, text }[]`).
- `checkpoints/<episodeId>.json`: Incremental segment checkpoints saved periodically during long NDJSON streaming transcriptions so interrupted jobs resume from `startOffsetSec` instead of restarting from `0:00`.

---

## 5. Hybrid Whisper Transcription Pool

### Security & Networking
- The Cloud Run service (`intellicast-whisper` in `us-central1`) is deployed with **`--no-allow-unauthenticated`**.
- `roles/run.invoker` is restricted to `intellicast-whisper-invoker@intellicast-516918.iam.gserviceaccount.com` and `user:barry.searle@gmail.com`.
- `src/lib/whisper-client.ts` obtains audience-scoped OIDC identity tokens via `google-auth-library` (in GCP) or `gcloud auth print-identity-token --impersonate-service-account=...` (local dev), and streams NDJSON segments from `POST /v1/transcribe/stream`.

### Container Stacks
1. **Cloud Run GPU (`services/whisper-gpu/`):**
   - Base image: `nvidia/cuda:12.8.1-cudnn-runtime-ubuntu22.04` (required for Blackwell `sm_120` support on RTX PRO 6000).
   - Engine: `faster-whisper==1.1.1` + `ctranslate2>=4.5.0` + `av<14`, `WHISPER_DEVICE=cuda`, `WHISPER_COMPUTE_TYPE=float16`.
   - Cloud Run shape: `--gpu=0.5 --gpu-type=nvidia-rtx-pro-6000 --no-gpu-zonal-redundancy --cpu=10 --memory=40Gi --min-instances=0 --max=2 --max-instances=2 --concurrency=1 --timeout=900`.
   - Approved GCP quota (`us-central1`): `1000` milli-GPUs on `NvidiaRtxPro6000GpuAllocNoZonalRedundancyPerProjectRegion` (`2 × 500` milli-GPU slices).
2. **Local Mac GPU (`services/whisper/`):**
   - Engine: `mlx-whisper==0.4.3` on Apple M5 Max 40-core Metal GPU (`WHISPER_BACKEND=mlx`, `float16`) at `http://127.0.0.1:8080`.

### Operational Controls
- **Dynamic Routing:** Clicking **Save Whisper Pool Config** in `/admin` immediately routes upcoming transcriptions to `local` or `cloud_run` without restarting Next.js. (Hardware/model changes on Cloud Run require redeploying the revision.)
- **Opt-In Health Check:** **Ping Live Health** (`GET /api/admin/whisper-pool?ping=true`) is strictly manual so opening `/admin` never wakes a scaled-to-zero Cloud Run GPU or resets its idle timer.
- **Immediate Pool Release:** **Release Cloud Run Pool** (`POST /api/admin/whisper-pool/release`) runs `gcloud beta run services update --scaling=0` to immediately terminate warm GPU instances, then restores `--scaling=auto --min=0 --max=<maxInstances>` without starting a new instance.

---

## 6. Transcription Performance, Cost & Scale-to-Zero Analysis

### Measured Benchmarks (`base.en`, Real Podcast Runs)

| Hardware | Real Run(s) | Speed (`s / 1k words`) | Realtime Factor | Active Compute Cost / 1k Words | Active Cost (1-hr / ~10k words) |
|---|---|---:|---:|---:|---:|
| **Cloud Run CPU** (`8 vCPU / 8 GiB`, `int8`) | 51.5m episode (`9,837` words in `404.9s`) | `41.16s` | `7.6×` | **\$0.00897** | **~\$0.090** (~7 min) |
| **Cloud Run RTX PRO 6000 `0.5×`** (`10 vCPU / 40 GiB`, `float16`, no zonal redundancy) | All-In E299 (`15,643` words in `38.4s`) & JRE #2592 (`31,054` words in `89.0s`) | `2.46s – 2.87s` | `121× – 135×` | **\$0.00134 – \$0.00158** | **~\$0.015** (~27 sec) |
| **Local Mac M5 Max (CPU)** (`int8`) | Lex Fridman #506 (`42,529` words in `216.2s`) | `4.98s` | `63×` | **\$0.00** | **\$0.00** (~50 sec) |

### Per-Second Cloud Run Burn Rates (`us-central1`, No Zonal Redundancy)
- **Cloud Run CPU (`8 vCPU / 8 GiB`):** `8 × $0.000024 + 8 × $0.0000025` = **`$0.000212 / sec`** (\$0.0127 / min) — **request-based billing** (\$0 idle cost).
- **Cloud Run RTX PRO 6000 `0.5×` (`10 vCPU / 40 GiB`):** `10 × $0.000024 + 40 × $0.0000025 + 0.5 × $0.00036522` = **`$0.00052261 / sec`** (\$0.0314 / min) — **instance-based billing** (required for all Cloud Run GPU services).

### The 15-Minute Scale-to-Zero Idle Tail Catch
- Cloud Run manages scale-to-zero automatically and typically keeps a warm instance alive for **~10–15 minutes** after the last request (observed in `intellicast-whisper` logs: `15m 4s` from last request to `Shutting down`).
- Because **CPU** uses request-based billing, that 15-minute warm window costs **\$0.00**.
- Because **GPU** enforces instance-based billing, a full **15-minute idle tail costs `900s × $0.00052261` ≈ \$0.47** per wake-up session unless the pool is explicitly released.

### Real Total Cost Comparison (Including the 15-Minute GPU Idle Tail)
Assuming ~10,000 words per 1-hour podcast episode:

| Session Workload | Cloud Run CPU (`8 vCPU / 8 GiB`, \$0 idle) | Cloud Run GPU (`0.5×` RTX PRO 6000 + **15m idle tail**) | Cloud Run GPU + **Release Pool** (~15s tail) | Winner (with 15m tail) |
|---|---:|---:|---:|---|
| **1 hour** (1 episode) | **\$0.09** (~7 min) | \$0.49 (~27s) | **\$0.02** (~27s) | **CPU** (5.4× cheaper) |
| **3 hours** (e.g. 1 JRE) | **\$0.27** (~21 min) | \$0.52 (~1.5 min) | **\$0.05** (~1.5 min) | **CPU** (1.9× cheaper) |
| **6.3 hours** (~63k words) | **\$0.57** (~44 min) | **\$0.57** (~2.8 min) | **\$0.10** (~2.8 min) | **Break-even** |
| **10 hours** (10 episodes) | \$0.90 (~70 min) | **\$0.62** (~4.5 min) | **\$0.16** (~4.5 min) | **GPU** (31% cheaper) |
| **20 hours** (20 episodes) | \$1.80 (~2.3 hrs) | **\$0.77** (~9 min) | **\$0.31** (~9 min) | **GPU** (57% cheaper) |

### Design Recommendations & Trade-offs
1. **Isolated single episodes (without releasing):** Cloud Run **CPU** is cheaper for 1–6 hours of audio per session because it avoids the \$0.47 GPU idle tail, though it is ~15× slower.
2. **Batched or multi-user workloads (≥6.3 hours/session):** Cloud Run **RTX PRO 6000 `0.5×`** is both **~15× faster** and **cheaper**, scaling down to ~\$0.015/hr of audio at high utilization.
3. **Eliminating the idle tail:** Using the **Release Cloud Run Pool** button (or adding an automatic release timer ~60s after the queue drains, costing ~\$0.03) makes **GPU strictly cheaper than CPU on every single episode** (~\$0.02–\$0.05 vs. \$0.09 for a 1-hour podcast).
4. **Local development / personal use:** Keeping **Local Apple M5 Max Metal GPU** active gives fast transcription at **\$0** cloud cost, with Cloud Run RTX PRO 6000 ready on standby when mobile/cloud processing is needed.

---

## 7. Deployment & Local Operations

### Local Development
- **Next.js App:** `npm run build && npm run start -- -p 3000` (`http://localhost:3000`, Admin at `http://localhost:3000/admin`).
- **Local Mac Metal GPU Whisper:**
  ```bash
  cd services/whisper && \
  WHISPER_BACKEND=mlx WHISPER_MODEL_SIZE=base.en WHISPER_DEVICE=metal \
  WHISPER_COMPUTE_TYPE=float16 WHISPER_GPU_TYPE=apple-m5-max-40core \
  WHISPER_CPU_COUNT=18 WHISPER_MEMORY_GI=48 CLOUD_RUN_REGION=apple-m5-max \
  .venv/bin/uvicorn app:app --host 127.0.0.1 --port 8080 --workers 1
  ```

### Cloud Run GPU Deployment (`us-central1`)
```bash
CLOUDSDK_BILLING_QUOTA_PROJECT=intellicast-516918 \
gcloud beta run deploy intellicast-whisper \
  --project=intellicast-516918 \
  --region=us-central1 \
  --source=./services/whisper-gpu \
  --gpu=0.5 \
  --gpu-type=nvidia-rtx-pro-6000 \
  --no-gpu-zonal-redundancy \
  --cpu=10 \
  --memory=40Gi \
  --min-instances=0 \
  --max-instances=2 \
  --max=2 \
  --concurrency=1 \
  --timeout=900 \
  --no-allow-unauthenticated \
  --set-env-vars="WHISPER_MODEL_SIZE=base.en,WHISPER_DEVICE=cuda,WHISPER_COMPUTE_TYPE=float16,WHISPER_CPU_THREADS=10,WHISPER_CPU_COUNT=10,WHISPER_MEMORY_GI=40,WHISPER_GPU_TYPE=nvidia-rtx-pro-6000,WHISPER_GPU_COUNT=0.5,CLOUD_RUN_REGION=us-central1"
```

### Cloud Run Web App & Admin Console Deployment (`us-central1`)
- **Service URL:** `https://depthcasts-105501986583.us-central1.run.app` (Admin Console at `/admin`).
- **Auth & RBAC:** Protected end-to-end by Google OAuth 2.0 + Edge Middleware (`src/middleware.ts`) + Firestore `users` allowlist (`barry.searle@gmail.com` as `admin`, `gabriela.searle@gmail.com` as `user`). Users can access the listener app and APIs, and are blocked (`403` / redirect) from `/admin` and `/api/admin/*`.
- **Persistence:** `episodeStore` (`src/lib/store.ts`) automatically hydrates episodes and transcripts from Firestore `episodes` + GCS on Cloud Run cold start.

---

## 8. Native Android Client (`android/`, Jetpack Compose + Media3)

Because both initial listeners are on **Google Pixel**, Depthcasts includes a native **Kotlin + Jetpack Compose** client (`com.depthcasts.app`, `minSdk 29`, `targetSdk 37`) inside `android/` that talks directly to the Cloud Run backend (`https://depthcasts-105501986583.us-central1.run.app`).

### Why Native Android
- **Background Playback & Car Integration:** AndroidX **Media3 (`ExoPlayer` + `MediaSessionService`)** handles lock-screen controls, Pixel Buds / Bluetooth media buttons, speech audio focus (`USAGE_MEDIA` / `CONTENT_TYPE_SPEECH`), audio becoming noisy pause, and Android Auto readiness.
- **Seamless Voice "Unpack" Loop:** Native speech recognition (`RecognizerIntent`) captures spoken questions, streams SSE replies from `POST /api/unpack`, plays Google Cloud **Chirp 3: HD** audio via `POST /api/tts`, and automatically rewinds 5 seconds on resume.
- **Thin Client Architecture:** All transcription, Firestore metadata, GCS transcripts, Gemini context caching, and RBAC live on Cloud Run, keeping the Android client lightweight and always in sync with the web PWA.

### Android Tech Stack & Modules
| Component | Implementation |
|---|---|
| **UI & Theme** | Jetpack Compose + Material 3 (`Obsidian` dark theme matching the Pixel 11 Pro XL spec), `PlayerScreen.kt` (`Split \| Art \| Text` modes, synced transcript, `Unpack` CTA), `UnpackBottomSheet.kt` |
| **Audio Engine** | AndroidX Media3 `1.6.1` (`media3-exoplayer`, `media3-session`, `media3-ui`) via `PlaybackService.kt` |
| **Authentication** | **Android Credential Manager** (`GetGoogleIdOption`) → exchanges Google ID token at `POST /api/admin/auth/mobile` for a 7-day HMAC-signed Bearer token (`Authorization: Bearer <token>`) verified against Firestore `users` RBAC |
| **Networking & Media** | OkHttp `4.12.0` (REST + SSE streaming), `kotlinx.serialization`, Coil `2.7.0` artwork loading |
| **Build & Tooling** | Gradle 9.1 / AGP 9.0.1 / Kotlin 2.3.20; open `/android` in Android Studio or build with `./gradlew assembleDebug` |
