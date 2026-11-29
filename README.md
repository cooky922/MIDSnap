# MIDSnap — Bikini Bottom Photostrip Studio

A React + Vite + Express photostrip maker inspired by Bikini Bottom. It includes a live countdown webcam photobooth, reusable SVG frames with `#00FF00` chroma-key windows, photo filters, 4 × 6 in borderless printing, QR sharing via Cloudinary, a simplified Photo Log for finished strips, and normalized asset caching with cleanup controls.

---

## Architecture & Database ERD

MIDSnap uses a normalized relational schema (documented in `schema.sql` and stored in `data/db.json` by default):

- **`frames`**: Deduplicated by SHA-256 (`id`, `sha256`, `name`, `tag`, `svg`, `slot_count`). User-uploaded SVG strip templates with optional tags (e.g. `GAAP`, `Event`) and full upload/edit/delete CRUD.
- **`photos`**: Deduplicated by SHA-256 (`id`, `sha256`, `name`, `mime`, `data`, `bytes`). Photos can be reused across multiple photostrips without duplicating storage.
- **`midsnapped_strips`**: Saved strips referencing `frame_id` (`id`, `uid`, `code`, `title`, `frame_id`, `filter_preset`, `caption`, `thumb`, `download_count`, `print_count`).
- **`strip_slots`**: Junction rows linking each slot of a strip (`strip_id`, `row_idx`) to a reusable `photo_id` with crop settings (`zoom`, `offset_x`, `offset_y`).
- **`share_links`**: Optional 24-hour Cloudinary QR links linked to `strip_id`.
- **`photo_log`**: Simplified log recording **only finished (MIDSnapped)** photostrips.

### Cache Cleanup
Because `midsnapped_strips` and `strip_slots` reference `frames` and `photos` by ID, deleting a strip leaves unreferenced assets eligible for cleanup. Open **Settings** in the sidebar to inspect referenced vs. unreferenced counts and safely clear unreferenced photos, frames, or expired share links.

---

## Building and Running on Your Own Server (Without AI Studio)

### Prerequisites
- **Node.js** `20+` (tested on Node `22`)
- **npm** `10+`

### 1. Clone and Install Dependencies
```bash
git clone <your-repo-url> midsnap
cd midsnap
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in optional values:
```bash
cp .env.example .env
```

Available variables in `.env`:
| Variable | Default | Description |
|---|---|---|
| `STAFF_USER` | `staff` | Single staff account username for the Sign-In page |
| `STAFF_PASSWORD` | _(required)_ | Staff account password verified on the Sign-In page |
| `CLOUDINARY_URL` | _(empty)_ | `cloudinary://KEY:SECRET@CLOUD` for QR code uploads |
| `CLOUDINARY_FOLDER` | `midsnap` | Folder inside Cloudinary |
| `SHARE_TTL_HOURS` | `24` | Expiration hours for uploaded QR strips |
| `SHARE_MAX_MB` | `9.5` | Max PNG size before falling back to 300 DPI |

### 3. Build for Production
```bash
npm run build
```
This runs TypeScript type-checking (`tsc --noEmit`) and bundles the React + Vite frontend into `dist/`.

### 4. Start the Production Server
```bash
npm start
```
The Express server listens on `0.0.0.0:3000`, serves the built `dist/` SPA, handles all `/api/*` endpoints, and persists data to `./data/db.json`.

### Development Mode (Hot Reload)
```bash
npm run dev
```
Runs Express with Vite dev middleware on `http://localhost:3000`.

### Optional: Running Behind Nginx + PM2
```bash
npm install -g pm2
npm run build
pm2 start server.js --name midsnap --env production
pm2 save
```
Ensure your reverse proxy (`nginx` / `caddy`) proxies port `80`/`443` to `http://127.0.0.1:3000` and sets `client_max_body_size 100M;` for high-resolution photo uploads.

---

## Custom SVG Frames

Any `.svg` file with solid `#00FF00` shapes works as a photostrip frame:
1. Design your frame in Figma, Illustrator, or Inkscape with a `2:3` (4 × 6 in) `viewBox` (e.g., `0 0 1200 1800`).
2. Place `#00FF00` rectangles or shapes wherever photos should appear.
3. Upload the `.svg` in the **Frames** tab.
