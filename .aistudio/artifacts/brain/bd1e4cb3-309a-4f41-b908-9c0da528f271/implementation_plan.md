# MIDSnap Hosting, Gmail SMTP & Offline PWA Outbox Plan

A complete setup and engineering plan to configure Gmail App Password (`SMTP_*`) email delivery, host MIDSnap on the internet at minimal cost, and turn the app into an installable offline-capable Progressive Web App (PWA) with an automatic offline email outbox queue for tablets and PCs.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Confirmed preferences from your setup choices:
> - **Email Provider**: Free Gmail App Password (`smtp.gmail.com`)
> - **Offline & Hosting Target**: Offline-capable browser app (PWA) on tablet or PC + cheap cloud/tunnel deployment
> - **Deliverables**: Production deployment configurations + Offline Email Outbox Queue + SMTP connection check & step-by-step setup guide

- **Confirmed Decision 1 — Gmail App Password (`SMTP_*`)**: All seven `SMTP_*` environment variables are obtained directly from a standard Google Account with 2-Step Verification and a generated 16-character App Password (no paid email API required).
- **Confirmed Decision 2 — Offline Behavior vs. Email Queue**: While offline (or when Offline Mode is toggled on), live email sending and QR code sharing remain disabled as designed; instead, staff can optionally **Queue Email for Later**, saving the rendered 4×6 strip locally in the browser until internet returns.
- **Open Choice — Hosting Path**: The plan generates a single container + PaaS blueprint that works equally well on free/cheap cloud hosts (Fly.io, Render, Railway, Oracle Always Free) **or** on a booth laptop exposed via a free Cloudflare Tunnel (`$0/month`).

---

## 1. Overview & Core Concept

### How to Get Your `SMTP_*` Values (Free Gmail App Password)

You do not need a third-party email API to populate the `.env` email settings. Any standard `@gmail.com` account (up to ~500 emails/day) provides all required credentials for free:

1. Open your Google Account Security settings (`myaccount.google.com/security`) and turn on **2-Step Verification** (required before App Passwords appear).
2. Visit **App Passwords** (`myaccount.google.com/apppasswords`), enter an app name such as `MIDSnap Booth`, and click **Create**.
3. Copy the 16-character code shown (remove spaces when pasting into `.env`).
4. Set your environment variables using those values:

| Variable | Exact Value to Set | Purpose |
| :--- | :--- | :--- |
| `SMTP_HOST` | `smtp.gmail.com` | Google's outbound mail server |
| `SMTP_PORT` | `465` *(recommended)* or `587` | `465` uses implicit SSL/TLS; `587` uses STARTTLS |
| `SMTP_SECURE` | `true` *(for 465)* or `false` *(for 587)* | Matches the port encryption mode |
| `SMTP_USER` | `youremail@gmail.com` | Your full Gmail address |
| `SMTP_PASS` | `abcdabcdabcdabcd` | The 16-char App Password *(never your regular Gmail password)* |
| `SMTP_FROM` | `"MIDSnap Booth <youremail@gmail.com>"` | Display name and sender address guests see |
| `SMTP_URL` | *(leave blank)* | Optional single-string alternative if your host prefers one URL instead of split fields |

> [!NOTE]
> `SMTP_URL` is optional—leaving it blank when `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are set is cleaner and avoids URL-encoding special characters.

### Cheap Ways to Host MIDSnap on the Internet

Because MIDSnap bundles both the React frontend and Express backend into one Node process with file-based persistence (requiring no paid external SQL database), hosting costs stay between **$0 and ~$5/month**:

1. **$0/month — Booth PC + Cloudflare Tunnel *(Best for zero cloud bills)***: Run MIDSnap locally on your laptop/mini-PC and attach a free Cloudflare Tunnel (`cloudflared tunnel`) to get an instant `https://` URL for phones to scan QR codes and access the booth remotely without opening router ports.
2. **$0–$5/month — Low-Cost Container PaaS (Fly.io / Railway / Render)**: Deploy using the planned Docker & PaaS deployment configuration with a small **1 GB persistent volume** mounted to the server's data directory so saved strips, frames, and photo logs survive restarts.
3. **$0/month — Oracle Cloud Always Free ARM VM**: Host Node.js behind Caddy or Nginx for free HTTPS with generous storage and bandwidth.

### Running Without Internet (Tablet / PC PWA + Local Booth)

- **Installable PWA**: Once loaded once over `https://` (or `http://localhost`), Chrome, Edge, and iPad/iOS Safari install MIDSnap as a standalone desktop/tablet app whose UI, SpongeBob fonts, backgrounds, and cached templates load instantly with zero internet.
- **Local Network Booth**: When running the Node server on a booth laptop connected to a hotspot or travel router with no internet uplink, tablets on the same Wi-Fi run the full studio, webcam capture, 4×6 printing, and local downloads—while queued guest emails wait safely in the browser until internet is restored.

---

## 2. User Experience & Visual Design

### Visual Identity & Mobile/Tablet Touch Ergonomics

- **Consistent Bikini Bottom Aesthetic**: All new PWA install prompts, offline indicators, SMTP test cards, and Email Outbox queue controls inherit the existing SpongeBob porous yellow (`sponge-btn-yellow`), ocean bubble (`sponge-btn-ocean`), `#0f2942` cartoon ink borders, tactile button depression physics, and bubbly enter/exit toasts.
- **Tablet & Touch Ergonomics**:
  - Minimum **$44 \times 44\text{px}$** touch targets across the PWA install button, outbox retry/delete buttons, and offline queue triggers.
  - Combined height of fixed top bar and any bottom toast/offline indicator stays well within the **15% mobile viewport cap**, leaving at least 85% scrollable workspace.
  - No `window.alert`, no broken images, and clear icon + text pairing for online/offline/queued states (never color alone).

### Key User Flows

1. **Install as App on Tablet or PC**:
   - In the sidebar / Settings header area, an unobtrusive **"Install App"** button appears when the browser supports installation (or opens a concise 2-step "Share → Add to Home Screen" sheet on iPad/iOS Safari) and automatically hides once running in standalone installed mode.
2. **Verify Gmail SMTP Before an Event**:
   - Inside **Settings → Print & Share Configurations**, staff see a live Gmail/SMTP readiness summary and can click **"Verify SMTP"** to test the live server connection with `transporter.verify()` before opening the booth.
3. **Working Offline & Queuing Guest Emails**:
   - When the tablet/PC loses internet (or Offline Mode is active), QR Share remains hidden and direct email delivery pauses.
   - Inside the Strip details modal, staff get an optional **"Queue Email for Later"** action that accepts the guest's email + message, renders the crisp 4×6 PNG/JPG strip on-device, and stores it in the browser's persistent IndexedDB Outbox.
4. **Automatic Outbox Sync When Internet Returns**:
   - The moment `isOnline` becomes `true` (browser reconnects and Online Mode is enabled), the app automatically dispatches pending queued emails one by one through the authenticated backend email endpoint, updates counts in Settings, and triggers a SpongeBob bubbly toast summary (`"Sent 3 queued photostrips!"`). Staff can also manually click **Send Queued Now**, **Retry**, or **Remove** per item in Settings.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Browser IndexedDB Outbox + Service Worker Precaching**
  - *Chosen Approach*: Use `vite-plugin-pwa` (Workbox) for static shell/asset precaching and a lightweight native IndexedDB store for offline email queue payloads (blobs + recipient metadata).
  - *Why*: `localStorage` is capped at ~5 MB and cannot cleanly store multi-megabyte 4×6 high-DPI strip images; IndexedDB easily holds dozens of queued 4×6 attachments offline without crashing the tab.
  - *Alternatives Considered*: Server-only disk email queue—rejected because if the user runs the installed PWA on an iPad away from a live backend connection, browser-local IndexedDB still captures the queue safely.

- **Decision 2 — Single-Container Production Build (`Dockerfile` + PaaS Manifests)**
  - *Chosen Approach*: Package the Express + Vite production build into a lean Node 22 Alpine container with health checks, persistent `/app/data` mount, and zero-config templates (`Dockerfile`, `.dockerignore`, and cloud deploy specs + `DEPLOYMENT.md` setup instructions).
  - *Why*: Keeps hosting portable across Fly.io, Render, Railway, or a local mini-PC/VPS with identical environment variable configuration and automatic persistent volume support.
  - *Alternatives Considered*: Serverless functions (Vercel/Netlify)—rejected because serverless runtimes lack writable persistent storage for `db.json` and limit multipart email attachments / long-lived SMTP sockets.

- **Decision 3 — Compliant PWA Icons Generated Locally**
  - *Chosen Approach*: Generate proper square `192x192`, `512x512`, `maskable-512x512` (with 12–15% safe padding), and `180x180` iOS `apple-touch-icon.png` assets from the existing brand logo so every tablet/desktop browser accepts PWA installation cleanly.
  - *Why*: Android clips unpadded maskable icons and iOS Safari refuses SVG touch icons.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Tablet / PC Browser (Installed PWA)                  │
│                                                                         │
│  ┌───────────────────────┐    ┌──────────────────────────────────────┐  │
│  │ Service Worker (PWA)  │    │ Studio / Strips / Settings UI        │  │
│  │ • Precaches App Shell │    │ • Online/Offline Mode + PWA Install  │  │
│  │ • Caches Fonts & SVGs │    │ • Live Email OR Queue Email Outbox   │  │
│  └──────────┬────────────┘    └──────────────────┬───────────────────┘  │
│             │                                    │                      │
│             │ offline fallback                   ▼                      │
│             │                       ┌────────────────────────────────┐  │
│             │                       │ IndexedDB Outbox Queue         │  │
│             │                       │ • Blob + recipient + retries   │  │
│             │                       │ • Auto-flushes when online     │  │
│             │                       └────────────────┬───────────────┘  │
└─────────────┼────────────────────────────────────────┼──────────────────┘
              │                                        │ HTTPS / LAN Wi-Fi
              ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             Node.js / Express Server (Port 3000 / Docker / VPS)         │
│                                                                         │
│  ┌─────────────────────┐   ┌──────────────────┐   ┌──────────────────┐  │
│  │ Persistent Store    │   │ Auth & Validation│   │ Nodemailer SMTP  │  │
│  │ • Mounted /app/data │   │ • Session Cookie │   │ • smtp.gmail.com │  │
│  │ • db.json atomic I/O│   │ • Attachment Sniff│  │ • /verify & send │  │
│  └─────────────────────┘   └──────────────────┘   └──────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Data Model & Outbox Lifecycle

1. **Offline Email Queue Entry (`QueuedEmailItem`)**:
   - Stored in IndexedDB object store `outbox` keyed by `id` (UUID).
   - Fields: `id`, `stripUid`, `stripCode`, `to`, `message`, `ext` (`'png' | 'jpg'`), `imageBlob`, `thumbDataUrl`, `createdAt`, `status` (`'pending' | 'sending' | 'failed'`), `attempts`, `lastError`.
2. **State & Sync Transitions**:
   - **Online & Ready**: `StripModal` posts directly to `/api/midsnapped/:uid/email`. If the request fails due to an unexpected network drop (`Failed to fetch` / offline), the modal offers a 1-tap fallback to move it into the IndexedDB Outbox instead of losing the guest's email.
   - **Offline**: Live `Send Email` is suppressed; `Queue Email` renders the 4×6 strip image locally and persists it into IndexedDB with `status: 'pending'`.
   - **Reconnect Event (`isOnline` transitions to `true`)**: An outbox coordinator processes `pending` entries sequentially, removes successfully sent items, marks server/credential errors as `failed` with clear actionable error messages (without infinite retry loops), and surfaces live status in **Settings → Email Outbox Queue**.
3. **Server Verification & Health Endpoints**:
   - Add an authenticated `POST /api/email/verify` endpoint calling `nodemailer`'s `transporter.verify()` so staff can confirm Gmail App Password connectivity before an event without sending a dummy email.
   - Add an unauthenticated lightweight `GET /api/health` endpoint (`200 OK`) for Docker, Fly.io, Render, and Railway uptime probes.

### PWA & Deployment Configuration Strategy

- **Vite + PWA Integration**: Install `vite-plugin-pwa`, configure `VitePWA` with `registerType: 'autoUpdate'`, `devOptions: { enabled: true }`, full manifest metadata, Google Fonts runtime caching, and Workbox `navigateFallback` exclusions for `/api/*` and `/s/*` routes so server API/share routes are never hijacked by the service worker.
- **TypeScript Support**: Register `vite-plugin-pwa/client` types cleanly in the TypeScript client declarations and generate compliant 192×192, 512×512, maskable 512×512, and 180×180 Apple touch icons in public static assets.
- **Production Deployment Package**:
  - Container build definition with multi-stage or clean production `npm run build` + `npm start`, non-root user execution, persistent `/app/data` volume directory, and `/api/health` health check.
  - Ready-to-use PaaS deployment templates (e.g., Render / Fly.io) plus a concise `SETUP_AND_HOSTING.md` reference covering exact Gmail App Password setup, Cloudflare Tunnel `$0` self-hosting, low-cost VPS/PaaS setup, and offline iPad/PC PWA booth workflow.
