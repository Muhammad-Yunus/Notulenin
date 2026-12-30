<div align="center">

# Notulenin

**Turn every conversation into clear, structured meeting notes — with real-time on-device transcription, synced speaker playback, cross-meeting AI chat, and a private local workspace.**

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111111" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Express-4.21-1F2937?style=flat-square&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite & Drizzle ORM" />
  <img src="https://img.shields.io/badge/Speech_Engine-TinyASR_WASM-6E63EC?style=flat-square&logo=webassembly&logoColor=white" alt="TinyASR WebAssembly" />
  <img src="https://img.shields.io/badge/AI-Gemini_API-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini API" />
</p>

<p>
  <a href="#screenshots">Screenshots</a> &bull;
  <a href="#key-features">Features</a> &bull;
  <a href="#project-structure">Project Structure</a> &bull;
  <a href="#system-architecture">Architecture</a> &bull;
  <a href="#tech-stack">Tech Stack</a> &bull;
  <a href="#how-to-build">How to Build</a> &bull;
  <a href="#how-to-deploy">How to Deploy</a>
</p>

</div>

---

## Screenshots

<p align="center">
  <img src="docs/live-recording.png" alt="Notulenin Live Recording Studio" width="100%" />
  <br />
  <sub><b>Live Recording Studio</b> — Real-time segmented transcription, live waveform scrubber, red recording state, output format selector, and evolving outline.</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/meeting-document.png" alt="Formatted Meeting Document" width="100%" />
      <br />
      <sub><b>Formatted Meeting Document</b> — Action items, discussion points, open questions, next steps, and one-click format regeneration.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/meeting-transcript.png" alt="Synced Transcript & Dual-Track Player" width="100%" />
      <br />
      <sub><b>Synced Transcript & Waveform Player</b> — Zoomable oscilloscope timeline (30s–Full), click-to-seek segments, speaker renaming, and inline AI diff corrections.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/home-assistant-sessions.png" alt="Multi-Session AI Assistant" width="100%" />
      <br />
      <sub><b>Multi-Session AI Assistant</b> — Manage separate chat sessions, stream answers with cited timestamps, and tag specific meetings with <code>@</code>.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/home-assistant-chat.png" alt="Cross-Meeting Chat" width="100%" />
      <br />
      <sub><b>Cross-Meeting Grounded Q&A</b> — Ask questions across all indexed meetings with inline source references and concise responses.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/meeting-connections.png" alt="Meeting Connections Knowledge Graph" width="100%" />
      <br />
      <sub><b>Meeting Connections (GraphRAG)</b> — Interactive knowledge graph linking shared people, projects, decisions, actions, and topics.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/all-notes.png" alt="All Notes Library" width="100%" />
      <br />
      <sub><b>Notes Library</b> — Browse meetings by folder with duration, segment count, word count, format badge, and graph indexing status.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/writing-styles.png" alt="Writing Styles" width="100%" />
      <br />
      <sub><b>Writing Styles</b> — Switch tone and formatting templates between Executive Formal, Concise Standup, Detailed Notulen, and Warm & Friendly.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/audio-devices.png" alt="Audio Devices" width="100%" />
      <br />
      <sub><b>Audio Devices</b> — Select speaker/microphone inputs and run Zoom-style loopback checks with live level metering.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/speech-languages.png" alt="Speech Language Packs" width="100%" />
      <br />
      <sub><b>Speech Languages</b> — Pre-download lightweight local language packs once for instant transcription across 75+ languages.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/application-settings.png" alt="Application Settings" width="100%" />
      <br />
      <sub><b>Application Settings</b> — Contact spelling dictionary, smart punctuation, filler-word highlighting, and configurable workspace folder path.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/account-profile.png" alt="Account Profile & Security" width="100%" />
      <br />
      <sub><b>Account & Profile</b> — Manage user identity, password updates, and authenticated disk-stored profile photos.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/sign-in.png" alt="Sign In Screen" width="100%" />
      <br />
      <sub><b>Authentication</b> — Clean Fluent-inspired sign-in and account registration screen protecting private meetings and recordings.</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Real-Time Browser Transcription** — Captures microphone or uploaded audio/video, detects speech pauses via Silero VAD, separates speakers, and generates timestamped segments directly in the browser using TinyASR WebAssembly.
- **7 Structured Output Formats** — Turn any conversation into *Meeting Notes*, *To-do List*, *Email*, *Phone Call*, *Podcast / Radio*, *Interview / Q&A*, or *Clean Transcript* — and re-format existing meetings anytime.
- **AI Transcription Correction (Diff Review)** — Detects misheard terms, typos, and contact name mismatches with inline accept/reject visual diffs (individual or bulk).
- **Synced Oscilloscope Audio Player** — Full-track overview bar + zoomed scrollable segment timeline (`30s`, `1m`, `2m`, `5m`, `Full`) synced with auto-scrolling transcript cards.
- **Global Speaker Renaming** — Rename any speaker once (in the header chip or any transcript segment) to update all occurrences, action-item owners, and cleaned transcripts simultaneously.
- **Cross-Meeting AI Assistant & GraphRAG** — Multi-session chat with live iterative progress steps, `@meeting` tagging, timestamped citations, and an interactive entity-relationship graph connecting people, projects, and decisions across meetings.
- **Hybrid Lightweight Workspace Storage** — Keeps SQLite fast and small (auth, metadata, folders, chat sessions, graph index) while storing heavy meeting artifacts (raw audio, `transcript.txt`, `minutes.md`, `segments.json`, `document.json`) in one dedicated folder per meeting outside the repo (`~/notulenin_workspace/` by default, configurable in Settings).

---

## Project Structure

```text
notulenin/
├── docs/                          # Application screenshots for documentation
│   ├── live-recording.png         # Hero screenshot (full width)
│   └── *.png                      # Feature screenshots (2-column gallery)
├── public/
│   └── tinyasr/                   # Client-side speech recognition assets
│       ├── silero_vad.onnx.gz     # Voice activity detection model
│       ├── tinyasr.wasm           # WebAssembly ASR runtime
│       └── tinypar.tpar.gz        # Acoustic/decoder parameter pack
├── src/
│   ├── components/
│   │   ├── AppIcons.tsx           # Fluent-styled category & folder glyphs
│   │   ├── AuthScreen.tsx         # Sign-in & registration UI
│   │   ├── DocumentModal.tsx      # Formatted document, transcript & diff editor
│   │   ├── GraphRagView.tsx       # Interactive Meeting Connections canvas
│   │   ├── HomeChatView.tsx       # Multi-session assistant & prompt composer
│   │   ├── RightPanel.tsx         # Output mode selector & live outline panel
│   │   ├── SecondaryViews.tsx     # Notes, Styles, Devices, Languages, Account, Settings
│   │   ├── SegmentedAudioPlayer.tsx # Dual-track zoomed waveform player
│   │   ├── Sidebar.tsx            # Navigation rail, folders, profile menu
│   │   ├── UserAvatar.tsx         # Authenticated avatar display
│   │   └── WaveformVisualizer.tsx # Live animated dashed audio wave
│   ├── data/
│   │   └── tinyasrModels.ts       # Language packs, writing styles & time helpers
│   ├── db/
│   │   ├── index.ts               # SQLite connection, WAL setup & schema migrations
│   │   └── schema.ts              # Drizzle ORM table definitions
│   ├── lib/
│   │   ├── gemini.ts              # Gemini Interactions wrapper with rate-limit fallback
│   │   ├── graphRag.ts            # Entity extraction, indexing & cross-meeting retrieval
│   │   ├── speakerDiarization.ts  # Pause-based & acoustic speaker segmentation
│   │   ├── tinyasrEngine.ts       # Browser TinyASR WASM + Silero VAD runner
│   │   └── workspace.ts           # Confined per-meeting filesystem storage helpers
│   ├── App.tsx                    # Main app shell, recording pipeline & state wiring
│   ├── index.css                  # Tailwind v4 imports & Fluent Mica design tokens
│   ├── main.tsx                   # React root mount
│   └── types.ts                   # Shared TypeScript interfaces
├── server.ts                      # Express API server + Vite dev / static prod host
├── index.html                     # HTML entry point
├── metadata.json                  # App metadata & permissions manifest
├── package.json                   # Scripts & dependencies
├── tsconfig.json                  # TypeScript configuration
├── vite.config.ts                 # Vite bundler configuration
└── .env.example                   # Environment variable template
```

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Browser Client (React 19 + Vite + Tailwind v4)"]
        UI["Fluent Mica UI<br/>Recording Studio · Document Modal · Chat · GraphRAG"]
        ASR["TinyASR WASM Engine<br/>(Silero VAD + Speaker Diarization)"]
        Audio["Web Audio API<br/>(Mic / File Input & Synced Waveform Player)"]
        Audio --> ASR
        ASR -->|Timestamped Segments| UI
    end

    subgraph Server["Backend API Server (Express + TypeScript)"]
        Auth["Session Auth & Avatar Guard<br/>(Bearer Token + Scrypt Password Hash)"]
        API["REST & NDJSON Streaming API<br/>(/api/notes, /api/chat, /api/graph, /api/preferences)"]
        AI["Gemini Client Wrapper<br/>(Fallback & Concise Error Mapping)"]
        RAG["GraphRAG Indexer & Retriever"]
        FS["Workspace Storage Manager<br/>(Path-Confined I/O)"]
        API --> Auth
        API --> AI
        API --> RAG
        API --> FS
    end

    subgraph External["AI Provider"]
        Gemini["Google Gemini API<br/>(Summarization · Correction · Graph Extraction · Chat)"]
    end

    subgraph Storage["Hybrid Local Storage"]
        DB[("SQLite (Drizzle ORM)<br/>Users · Sessions · Folders · Contacts<br/>Chat Sessions/History · Graph Index<br/>Lightweight Note Index")]
        WS[("Per-Meeting Workspace Folder<br/>~/notulenin_workspace/&lt;date_slug_id&gt;/<br/>audio.* · transcript.txt · minutes.md<br/>segments.json · document.json · metadata.json")]
        Avatars[("data/avatars/<br/>Authenticated Profile Photos")]
    end

    UI <-->|HTTPS / JSON & NDJSON| API
    AI <-->|Server-side GEMINI_API_KEY| Gemini
    RAG <--> DB
    RAG <--> WS
    API <--> DB
    Auth <--> Avatars
    FS <--> WS
```

### Why Hybrid Storage?
- **SQLite stays fast and lightweight** — holds accounts, chat sessions/messages, folder hierarchy, contacts, knowledge graph nodes/edges, and slim meeting index pointers (`workspace_folder`, `summary_preview`).
- **Workspace folders keep media portable & clean** — each meeting creates its own folder under `~/notulenin_workspace/` (or any custom path configured in **Settings**):
  ```text
  ~/notulenin_workspace/
  └── 2026-12-30_weekly-sync_a1b2c3d4/
      ├── audio.wav          # Original recording
      ├── transcript.txt     # Plain timestamped transcript
      ├── minutes.md         # Export-ready Markdown minutes
      ├── segments.json      # Speaker segments & timings
      ├── document.json      # Structured summary, decisions, action items
      └── metadata.json      # Meeting metadata snapshot
  ```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Fluent-inspired Mica theme |
| **Audio & Speech** | Web Audio API, MediaRecorder, TinyASR (WebAssembly), Silero VAD (`.onnx.gz`), pause & acoustic speaker diarization |
| **AI & Retrieval** | `@google/genai` (Gemini Interactions API) with automatic rate-limit fallback, GraphRAG entity-relationship index, NDJSON streaming progress |
| **Backend** | Express 4, Node.js, TypeScript (`tsx` in dev), Bearer token auth with scrypt hashing, path-confined filesystem API |
| **Persistence** | SQLite (`better-sqlite3`, WAL mode), Drizzle ORM, per-meeting workspace folders on disk |

---

## How to Build

### Prerequisites
- **Node.js** `22.x` or newer (recommended for ESM + native TypeScript compatibility)
- **npm** `10+`
- A valid **Google Gemini API Key**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
```bash
cp .env.example .env
```
Update `.env` with your credentials:
```env
GEMINI_API_KEY="your_gemini_api_key"
APP_URL="http://localhost:3000"
PORT="3000"
```

### 3. Run in Development
```bash
npm run dev
```
The Express server mounts Vite middleware automatically and serves the app at `http://localhost:3000`.

### 4. Type-Check & Build for Production
```bash
npm run lint    # Runs TypeScript check (tsc --noEmit)
npm run build   # Builds optimized frontend bundle into dist/
```

---

## How to Deploy

### Environment Variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Yes | Server-side API key for summarization, correction diffs, graph extraction, and chat |
| `NODE_ENV` | Yes (prod) | Set to `production` so Express serves the static `dist/` bundle |
| `PORT` | No | Listening port (defaults to `3000`) |
| `APP_URL` | No | Public origin URL of your deployment |

### Option 1: Node.js / VPS Deployment

```bash
# 1. Build frontend assets
npm ci
npm run build

# 2. Start the production server
NODE_ENV=production PORT=3000 GEMINI_API_KEY="your_key" npx tsx server.ts
```

> **Note:** If you use Node 22.6+ with native TypeScript execution, `NODE_ENV=production npm start` also runs `node server.ts` directly.

### Option 2: Docker Deployment

```dockerfile
FROM node:22-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npx", "tsx", "server.ts"]
```

Build and run with persistent volumes for both the SQLite database/avatars (`data/`) and the meeting workspace folder:

```bash
docker build -t notulenin .
docker run -d \
  --name notulenin \
  -p 3000:3000 \
  -e GEMINI_API_KEY="your_key" \
  -e APP_URL="https://notulenin.example.com" \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/notulenin_workspace:/root/notulenin_workspace \
  notulenin
```

### Option 3: Google Cloud Run
1. Build and push the Docker image above to Artifact Registry (or deploy straight from source with `gcloud run deploy`).
2. Configure `GEMINI_API_KEY` as a secret environment variable and set `NODE_ENV=production`.
3. Mount a persistent volume (e.g., GCS FUSE) if you need recordings and SQLite data to persist across container restarts.

### Production Checklist
- **Serve over HTTPS** — Browsers block `navigator.mediaDevices.getUserMedia` (microphone recording) on non-localhost HTTP origins. Place the app behind Nginx, Caddy, Cloudflare, or a managed load balancer with TLS enabled.
- **Back up both storage locations** — Back up `data/` (database + profile avatars) and the configured workspace directory (default `~/notulenin_workspace/`).
- **Reverse-proxy buffering** — Disable response buffering (e.g., `proxy_buffering off;` in Nginx) so `/api/chat` NDJSON streaming steps appear immediately in the UI.
