# Smart Focus Companion

A **100% client-side, privacy-first Pomodoro study timer** with real-time, on-device webcam attention tracking, gentle Web Audio alerts, and local session analytics.

> **Privacy guarantee:** All webcam processing happens strictly in browser memory via MediaPipe `FaceLandmarker`. No video frames, images, or personal data ever leave your device, and there is no backend server or database.

---

## Table of Contents

1. [Tech Stack](#tech-stack)
2. [Prerequisites & Browser Requirements](#prerequisites--browser-requirements)
3. [Folder Location Note](#folder-location-note)
4. [Quick Start (Run Next Time)](#quick-start-run-next-time)
5. [All Available Commands](#all-available-commands)
6. [How to Use the App](#how-to-use-the-app)
7. [Focus Detection Thresholds & Scoring](#focus-detection-thresholds--scoring)
8. [Project Structure](#project-structure)
9. [Storage, Network & Configuration Details](#storage-network--configuration-details)
10. [Troubleshooting](#troubleshooting)

---

## Tech Stack

- **Framework:** Next.js `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- **UI & Language:** React `19.3.0`, TypeScript `^5` (`strict: true`), Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`)
- **On-Device Vision:** `@mediapipe/tasks-vision` `^1.2.3` (`FaceLandmarker` with `GPU` delegate and automatic `CPU` fallback)
- **Icons:** `lucide-react` `^1.85.0`
- **Linting:** ESLint `^9` (`eslint-config-next` `16.4.6`)
- **Persistence & Audio:** Browser `localStorage` + Web Audio API (no external dependencies)

---

## Prerequisites & Browser Requirements

1. **Node.js & npm**
   - Verified working with **Node.js `v24.22.1`** and **npm `11.19.1`** (`@types/node` `^20`).
   - Verify installed versions:
     ```powershell
     node --version
     npm --version
     ```
2. **Modern Browser** (Chrome, Edge, Firefox, or Safari)
   - **Use `http://localhost:3000` (or `https://`)**: Browser camera APIs (`navigator.mediaDevices.getUserMedia`) require a secure context. Opening the `Network` IP (e.g. `http://10.x.x.x:3000`) over plain HTTP will block camera access.
   - **Webcam connected & permission granted** when prompted.
   - **Internet connection on page load** (for client-side MediaPipe assets):
     - WASM files: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm`
     - FaceLandmarker model: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`
3. **Environment Variables:** None required (no `.env` file needed).

---

## Folder Location Note

The project has a nested root folder:

```text
c:\Users\ASUS\OneDrive\Desktop\SFMO\
└── SFMO\
    └── smart-focus-companion\   <-- package.json lives here
```

Always `cd` into `SFMO\smart-focus-companion` before running `npm` or `npx` commands.

---

## Quick Start (Run Next Time)

1. **Open PowerShell / Terminal** and navigate to the app folder:
   ```powershell
   cd c:\Users\ASUS\OneDrive\Desktop\SFMO\SFMO\smart-focus-companion
   ```

2. **Install dependencies** *(only needed on a fresh clone, if `node_modules` is missing, or after editing `package.json`)*:
   ```powershell
   npm install
   ```

3. **Start the development server:**
   ```powershell
   npm run dev
   ```

4. **Open the app in your browser:**
   Go to **[http://localhost:3000](http://localhost:3000)** *(do not use the LAN `Network` HTTP URL if you want webcam tracking)*.

5. **Allow permissions & start studying:**
   - Allow **Camera** access when the browser prompts.
   - Wait until the Vision Sensor card reads `Model ready (GPU)` (or `Model ready (CPU)`).
   - Select a preset (`25/5 Pomodoro`, `50/10 Deep Work`, or `Custom`) and click **Start** (clicking **Start** also unlocks browser audio for alert chimes).

6. **Stop the server when done:**
   Press `Ctrl + C` in the terminal running `npm run dev`.

---

## All Available Commands

Run all commands from `c:\Users\ASUS\OneDrive\Desktop\SFMO\SFMO\smart-focus-companion`:

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js Turbopack dev server on `http://localhost:3000` |
| `npm run build` | Build optimized production bundle and run Next.js TypeScript checks |
| `npm run start` | Serve the production build (run `npm run build` first) |
| `npm run lint` | Run ESLint (`eslint-config-next/core-web-vitals` + `typescript`) |
| `npx tsc --noEmit` | Run standalone TypeScript type-checking without emitting files |
| `npx next dev -p 3001` | Run the dev server on an alternate port (`3001`) if `3000` is busy |

### Clean Cache / Fresh Rebuild (Windows PowerShell)

If Next.js / Turbopack cache ever gets stale:

```powershell
Remove-Item -Recurse -Force .next
npm run build
```

---

## How to Use the App

- **Timer Presets:**
  - `25/5 Pomodoro`: 25-minute focus block, 5-minute break.
  - `50/10 Deep Work`: 50-minute focus block, 10-minute break.
  - `Custom`: Focus `1–180` min, Break `1–60` min.
  - *Note:* Presets, phase switching (`Focus` / `Break`), and custom durations are locked while a session is running or has elapsed seconds (`totalElapsedSeconds > 0`). Click **Reset** or **Stop & Save** to edit again.
- **Timer Controls:**
  - **Start / Pause / Resume:** Starts or pauses the countdown and attention tracking. Also primes Web Audio `AudioContext` on user click.
  - **Stop & Save:** Appears during an active/paused `Focus` session once at least 1 second has elapsed; saves the partial session (`completed: false`) to history and resets the timer.
  - **Reset:** Stops the timer and resets live metrics and countdown to the selected block duration without saving.
- **Sound Toggle (`Sound On` / `Muted`):**
  - Mutes or unmutes the gentle two-note chime when transitioning into `DROWSY` or `DISTRACTED`. Visual status tracking continues either way.
- **Vision Sensor Card:**
  - **Hide / Show Camera Preview:** Visually hides the mirrored webcam feed while keeping `<video>` mounted so on-device detection continues uninterrupted during active focus sessions.
  - **Calibration & Live Metrics:** Expandable panel displaying live Eye Closure (`eyeBlinkAvg`), Head Yaw (`°`), and Head Pitch (`°`) sampled at ~10 Hz when tracking is active.
  - **Standby behavior:** Detection (`requestAnimationFrame` + `detectForVideo`) **only runs when `isRunning && phase === "focus"`**. During standby, pause, or breaks, tracking pauses and resets to `FOCUSED`.
- **Recent Study Sessions:**
  - Shows **Today's Focus** total, **Today's Avg** Focus Score, session count, and the last **50** saved sessions.
  - **Clear** removes all saved sessions from `localStorage`.

---

## Focus Detection Thresholds & Scoring

Configured in [`src/hooks/useFocusTracker.ts`](src/hooks/useFocusTracker.ts) and [`src/app/page.tsx`](src/app/page.tsx):

| State | Trigger Condition | Sustained Duration | Audio Chime |
| :--- | :--- | :--- | :--- |
| `FOCUSED` | Face detected within normal thresholds | Immediate on recovery | None |
| `AWAY` | No face landmarks detected | `> 3000 ms` (`3.0s`) | None |
| `DROWSY` | Average blink score `(left + right) / 2 > 0.65` | `> 2500 ms` (`2.5s`) | 440 Hz → 523.25 Hz |
| `DISTRACTED` | `\|yaw\| > 25°` or `pitch < -20°` | `> 4000 ms` (`4.0s`) | 392 Hz → 493.88 Hz |

- **Audio Alert Cooldown:** `10000 ms` (`10s`) minimum between chimes (`ALERT_COOLDOWN_MS`).
- **Camera Stream Settings:** `facingMode: "user"`, ideal resolution `640×480`, `audio: false`.
- **Focus Score Formula:**
  $$\text{Focus Score} = \text{round}\left(\frac{\text{focusedSeconds}}{\text{totalElapsedSeconds}} \times 100\right)$$
- **Session History Score Badges:**
  - `≥ 85%`: Emerald (green)
  - `65% – 84%`: Amber (yellow)
  - `< 65%`: Rose (red)

---

## Project Structure

```text
smart-focus-companion/
├── AGENTS.md                        # Next.js 16 agent rules
├── eslint.config.mjs                # ESLint flat config
├── next.config.ts                   # Next.js config (cacheComponents, partialPrefetching, turbopack)
├── package.json                     # Dependencies and npm scripts
├── tsconfig.json                    # TypeScript config (@/* -> ./src/*)
├── public/                          # Static SVG assets
└── src/
    ├── app/
    │   ├── favicon.ico              # App favicon
    │   ├── globals.css              # Tailwind v4 import & @theme inline tokens
    │   ├── layout.tsx               # Root dark HTML layout & metadata
    │   └── page.tsx                 # Main timer, presets, live analytics & layout
    ├── components/
    │   ├── SessionHistory.tsx       # Daily summary cards & session history table
    │   └── WebcamPreviewCard.tsx    # Mirrored webcam viewport, status overlays & live metrics
    ├── hooks/
    │   └── useFocusTracker.ts       # MediaPipe FaceLandmarker + webcam + focus state machine
    ├── lib/
    │   ├── audioAlert.ts            # Web Audio API sine-chime synthesizer & gesture primer
    │   └── sessionStorage.ts        # localStorage store (useSyncExternalStore) & formatters
    └── types/
        └── focus.ts                 # FocusState, PomodoroPreset, TimerPhase, FocusMetrics, SessionRecord
```

---

## Storage, Network & Configuration Details

- **`localStorage` Key:** `smart-focus-companion:sessions:v1`
  - Stores an array of up to **50** `SessionRecord` items (newest first).
  - Cross-tab and in-tab updates are synchronized via `window` `storage` and custom `smart-focus-sessions-updated` events using `useSyncExternalStore` (hydration-safe).
- **`next.config.ts`:**
  - `cacheComponents: true`
  - `partialPrefetching: true`
  - `turbopack.rules["*.css"]` configured with `@tailwindcss/turbopack`.
- **Fonts (`src/app/globals.css`):**
  - Uses local/system font stacks (`Inter`/`Segoe UI` for sans, `JetBrains Mono`/`Cascadia Mono` for mono) with no external Google Font download required.
- **MediaPipe WASM Diagnostics & StrictMode Safety (`src/hooks/useFocusTracker.ts`):**
  - Pins WASM assets to `@mediapipe/tasks-vision@1.2.3` to match the installed npm package.
  - Serializes `FaceLandmarker` creation across React StrictMode dev double-mounts so duplicate WASM graphs are not created concurrently.
  - Routes MediaPipe/TFLite C++ `INFO:` / `I####` / `W####` stderr diagnostic logs (such as `INFO: Created TensorFlow Lite XNNPACK delegate for CPU.`) to `console.info` / `console.warn` so Next.js Dev Overlay does not treat informational C++ logs as runtime errors.

---

## Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `npm ERR! enoent Could not read package.json` | Running `npm` from `Desktop\SFMO` instead of the app folder | Run `cd c:\Users\ASUS\OneDrive\Desktop\SFMO\SFMO\smart-focus-companion` first |
| `Next.js 16.4.6 (stale)` badge in dev overlay | Next.js detected a newer version on npm | Informational only; safe to ignore, or run `npm install next@latest` if you choose to upgrade |
| **Camera Unavailable** (`getUserMedia` error) | Opened via non-localhost HTTP IP (e.g. `http://10.x.x.x:3000`) or no webcam attached | Open `http://localhost:3000` (or HTTPS) and ensure a webcam is connected |
| **Camera Permission Required** | Browser camera permission blocked/denied | Allow camera access in browser site settings for `localhost:3000`, then click **Retry Camera** |
| **Camera Error** (in use) | Another app (Zoom, Teams, Camera, OBS) holds exclusive webcam lock | Close the other app and click **Retry Camera** |
| **Vision model failed to load** | Offline or firewall/ad-blocker blocking `cdn.jsdelivr.net` or `storage.googleapis.com` | Check internet/blocker settings for those two domains and click **Retry** |
| `Model ready (CPU)` instead of `(GPU)` | Browser/WebGL GPU delegate failed | Expected automatic fallback; tracking still works using CPU |
| **No alert chimes heard** | Sound is muted or browser blocked autoplay before gesture | Click **Sound On** and start/resume via the **Start** / **Resume** button |
| **Port 3000 already in use** | Previous `next dev` process is still running | Run `npx next dev -p 3001`, or stop the existing process on port `3000` (see below) |

### Stopping a Stuck Process on Port 3000 (Windows PowerShell)

```powershell
Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  ForEach-Object { Stop-Process -Id $_ -Force }
```
