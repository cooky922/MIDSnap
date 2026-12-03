import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { v2 as cloudinary } from 'cloudinary';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import nodemailer from 'nodemailer';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const STAFF_USER = process.env.STAFF_USER || 'staff';
const STAFF_PASSWORD = process.env.STAFF_PASSWORD || '';
const SHARE_TTL_HOURS = Number.parseFloat(process.env.SHARE_TTL_HOURS || '24') || 24;
const SHARE_TTL_MS = SHARE_TTL_HOURS * 3600 * 1000;
const CLOUDINARY_FOLDER = process.env.CLOUDINARY_FOLDER || 'midsnap';
const SHARE_MAX_MB = Number.parseFloat(process.env.SHARE_MAX_MB || '9.5') || 9.5;
const SHARE_MAX_BYTES = Math.floor(SHARE_MAX_MB * 1024 * 1024);

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
} else {
  cloudinary.config({ secure: true });
}

const FORCED = { paper: 'glossy', quality: 'high', borderless: true };
const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const ALLOWED_FILTERS = new Set(['none', 'sunny', 'film', 'bw', 'coral', 'lagoon']);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const SESSION_COOKIE = 'midsnap_sid';

// ---------------------------------------------------------------------------
// Normalized Relational Store (no preset frames; user-uploaded templates only)
// ---------------------------------------------------------------------------
const db = {
  seq: { frame: 1, photo: 1, strip: 1, slot: 1, share: 1, log: 1 },
  sessions: [], // { tokenHash, username, createdAt, expiresAt }
  frames: [], // { id, sha256, name, tag, svgBase64, slotCount, createdAt, updatedAt }
  photos: [], // { id, sha256, name, mime, dataBase64, bytes, createdAt }
  strips: [], // { id, uid, code, title, frameId, filterPreset, caption, thumbBase64, downloadCount, printCount, lastDownloadedAt, lastPrintedAt, createdAt, updatedAt }
  stripSlots: [], // { id, stripId, rowIdx, photoId, zoom, ox, oy }
  shareLinks: [], // { id, stripId, publicId, url, bytes, createdAt, expiresAt }
  photoLog: [], // { id, stripUid, stripCode, stripTitle, shotAt, frameName, frameTag, photoCount, thumbBase64, downloads, prints, downloadTimes, printTimes, printDetails }
};

function saveDb() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed to persist db.json:', err);
  }
}

function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        Object.assign(db.seq, parsed.seq || {});
        if (Array.isArray(parsed.sessions)) db.sessions = parsed.sessions;
        if (Array.isArray(parsed.frames)) db.frames = parsed.frames;
        if (Array.isArray(parsed.photos)) db.photos = parsed.photos;
        if (Array.isArray(parsed.strips)) db.strips = parsed.strips;
        if (Array.isArray(parsed.stripSlots)) db.stripSlots = parsed.stripSlots;
        if (Array.isArray(parsed.shareLinks)) db.shareLinks = parsed.shareLinks;
        if (Array.isArray(parsed.photoLog)) db.photoLog = parsed.photoLog;
      }
    }
  } catch (err) {
    console.warn('Could not load db.json, starting fresh:', err.message);
  }
}

loadDb();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function safeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function pruneExpiredSessions() {
  const now = Date.now();
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => s.expiresAt > now);
  return db.sessions.length !== before;
}

function getRequestSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return null;
  if (pruneExpiredSessions()) saveDb();
  const th = hashToken(rawToken);
  return db.sessions.find((s) => safeEqualStr(s.tokenHash, th) && s.expiresAt > Date.now()) || null;
}

function isSecureRequest(req) {
  if (req.secure) return true;
  const xfProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (xfProto === 'https') return true;
  const origin = String(req.get('origin') || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.get('referer') || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  return false;
}

function sessionCookieAttrs(req) {
  if (isSecureRequest(req)) {
    return 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned';
  }
  return 'Path=/; HttpOnly; SameSite=Lax';
}

function issueSessionCookie(req, res, username) {
  pruneExpiredSessions();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.sessions.push({
    tokenHash: hashToken(rawToken),
    username,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  saveDb();
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}; Max-Age=${maxAgeSec}; ${sessionCookieAttrs(req)}`
  );
}

function clearSessionCookie(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE];
  if (rawToken) {
    const th = hashToken(rawToken);
    db.sessions = db.sessions.filter((s) => !safeEqualStr(s.tokenHash, th));
    saveDb();
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Max-Age=0; ${sessionCookieAttrs(req)}`
  );
}

function sniff(buf) {
  if (!buf || buf.length < 3) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  return null;
}

function clampf(v, lo, hi, def) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(lo, Math.min(hi, n));
}

function countGreenSlots(svgText) {
  const matches = svgText.match(/#00ff00\b|rgb\(\s*0\s*,\s*255\s*,\s*0\s*\)/gi);
  return matches ? Math.max(1, Math.min(12, matches.length)) : 3;
}

function cleanLayout(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 12) {
    throw new HttpError(400, 'Invalid strip layout.');
  }
  return raw.map((r) => {
    const obj = r && typeof r === 'object' ? r : {};
    const photoId = Number.isInteger(obj.photoId) && obj.photoId > 0 ? obj.photoId : null;
    return {
      photoId,
      z: clampf(obj.z, 1, 5, 1),
      ox: clampf(obj.ox, -5, 5, 0),
      oy: clampf(obj.oy, -5, 5, 0),
    };
  });
}

function newCode() {
  let s = '';
  for (let i = 0; i < 8; i++) {
    s += CODE_ALPHA[crypto.randomInt(CODE_ALPHA.length)];
  }
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

function uniqueCode(wanted) {
  const exists = (c) => db.strips.some((s) => s.code === c);
  let code = typeof wanted === 'string' && CODE_RE.test(wanted) ? wanted : newCode();
  while (exists(code)) {
    code = newCode();
  }
  return code;
}

function frameRefCount(frameId) {
  return db.strips.filter((s) => s.frameId === frameId).length;
}

function photoRefCount(photoId) {
  return db.stripSlots.filter((sl) => sl.photoId === photoId).length;
}

function frameDto(f) {
  const bytes = Buffer.byteLength(f.svgBase64, 'base64');
  return {
    id: f.id,
    name: f.name,
    tag: f.tag || '',
    slotCount: f.slotCount,
    bytes,
    refCount: frameRefCount(f.id),
    svgUrl: `/api/frames/${f.id}/svg?v=${f.updatedAt}`,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

function photoDto(p) {
  return {
    id: p.id,
    name: p.name,
    mime: p.mime,
    bytes: p.bytes,
    refCount: photoRefCount(p.id),
    url: `/api/photos/${p.id}/data`,
    createdAt: p.createdAt,
  };
}

function stripDto(s) {
  const now = Date.now();
  const frame = db.frames.find((f) => f.id === s.frameId);
  const slots = db.stripSlots
    .filter((sl) => sl.stripId === s.id)
    .sort((a, b) => a.rowIdx - b.rowIdx)
    .map((sl) => ({
      rowIdx: sl.rowIdx,
      photoId: sl.photoId,
      photoUrl: sl.photoId ? `/api/photos/${sl.photoId}/data` : null,
      z: sl.zoom,
      ox: sl.ox,
      oy: sl.oy,
    }));
  const lk = db.shareLinks.find((l) => l.stripId === s.id && l.expiresAt > now);
  return {
    id: s.uid,
    dbId: s.id,
    code: s.code,
    title: s.code,
    frameId: s.frameId,
    frameName: frame ? frame.name : 'Unknown frame',
    frameTag: frame ? frame.tag || '' : '',
    frameSvgUrl: frame ? `/api/frames/${frame.id}/svg?v=${frame.updatedAt}` : null,
    filterPreset: s.filterPreset || 'none',
    caption: s.caption || '',
    photoCount: slots.filter((sl) => sl.photoId !== null).length,
    slots,
    thumbUrl: `/api/snaps/${s.uid}/thumb?v=${s.updatedAt}`,
    dl: s.downloadCount,
    pr: s.printCount,
    em: Number.isFinite(Number(s.emailCount)) ? Math.max(0, Math.round(Number(s.emailCount))) : 0,
    done: Boolean(s.done),
    requestedCopies:
      s.requestedCopies !== null &&
      s.requestedCopies !== undefined &&
      Number.isFinite(Number(s.requestedCopies))
        ? Math.max(0, Math.min(99, Math.round(Number(s.requestedCopies))))
        : 1,
    lastDl: s.lastDownloadedAt,
    lastPr: s.lastPrintedAt,
    link: lk ? lk.url : null,
    linkExp: lk ? lk.expiresAt : null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

function logDto(r) {
  const strip = db.strips.find((s) => s.uid === r.stripUid);
  const reqCopiesRaw =
    r.requestedCopies !== undefined && r.requestedCopies !== null
      ? r.requestedCopies
      : strip?.requestedCopies;
  const reqCopies =
    reqCopiesRaw !== undefined && reqCopiesRaw !== null && Number.isFinite(Number(reqCopiesRaw))
      ? Math.max(0, Math.min(99, Math.round(Number(reqCopiesRaw))))
      : 1;
  return {
    id: r.id,
    stripUid: r.stripUid,
    code: r.stripCode,
    title: r.stripCode,
    ts: r.shotAt,
    frameName: r.frameName,
    frameTag: r.frameTag || '',
    photoCount: r.photoCount,
    downloads: r.downloads,
    prints: r.prints,
    requestedCopies: reqCopies,
    done: r.done !== undefined ? Boolean(r.done) : Boolean(strip?.done),
    downloadTimes: r.downloadTimes,
    printTimes: r.printTimes,
    printDetails: r.printDetails,
    thumbUrl: `/api/log/${r.id}/thumb?v=${r.updatedAt || r.shotAt}`,
  };
}

function cacheStats() {
  const now = Date.now();
  const frameDtos = db.frames.map(frameDto);
  const photoDtos = db.photos.map(photoDto);
  const expiredLinks = db.shareLinks.filter((l) => l.expiresAt <= now);

  const unrefFrames = frameDtos.filter((f) => f.refCount === 0);
  const unrefPhotos = photoDtos.filter((p) => p.refCount === 0);

  return {
    frames: {
      total: frameDtos.length,
      referenced: frameDtos.length - unrefFrames.length,
      unreferenced: unrefFrames.length,
      totalBytes: frameDtos.reduce((s, f) => s + f.bytes, 0),
      unreferencedBytes: unrefFrames.reduce((s, f) => s + f.bytes, 0),
    },
    photos: {
      total: photoDtos.length,
      referenced: photoDtos.length - unrefPhotos.length,
      unreferenced: unrefPhotos.length,
      totalBytes: photoDtos.reduce((s, p) => s + p.bytes, 0),
      unreferencedBytes: unrefPhotos.reduce((s, p) => s + p.bytes, 0),
    },
    strips: { total: db.strips.length },
    slots: { total: db.stripSlots.length },
    shareLinks: {
      active: db.shareLinks.length - expiredLinks.length,
      expired: expiredLinks.length,
    },
    photoLog: { total: db.photoLog.length },
  };
}

function upsertPhotoBuffer(buf, mime, name) {
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const existing = db.photos.find((p) => p.sha256 === sha);
  if (existing) return existing;
  const photo = {
    id: db.seq.photo++,
    sha256: sha,
    name: (String(name || '').trim() || 'photo').slice(0, 255),
    mime,
    dataBase64: buf.toString('base64'),
    bytes: buf.length,
    createdAt: Date.now(),
  };
  db.photos.push(photo);
  return photo;
}

function upsertFrameBuffer(buf, name, tag = '') {
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const existing = db.frames.find((f) => f.sha256 === sha);
  if (existing) {
    if (tag && !existing.tag) {
      existing.tag = String(tag).trim().slice(0, 64);
      existing.name = existing.tag;
      existing.updatedAt = Date.now();
    }
    return existing;
  }
  const now = Date.now();
  const text = buf.toString('utf8');
  const frame = {
    id: db.seq.frame++,
    sha256: sha,
    name: (String(name || '').trim() || 'frame.svg').slice(0, 255),
    tag: String(tag || '').trim().slice(0, 64),
    svgBase64: buf.toString('base64'),
    slotCount: countGreenSlots(text),
    createdAt: now,
    updatedAt: now,
  };
  db.frames.push(frame);
  return frame;
}

// ---------------------------------------------------------------------------
// Cloudinary
// ---------------------------------------------------------------------------
const ENV_FILE = path.join(__dirname, '.env');
let lastEnvMtimeMs = -1;

function cleanEnv(name) {
  let v = String(process.env[name] || '').trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

function refreshEnvFromDotEnv() {
  try {
    if (!fs.existsSync(ENV_FILE)) return;
    const stat = fs.statSync(ENV_FILE);
    if (stat.mtimeMs === lastEnvMtimeMs) return;
    lastEnvMtimeMs = stat.mtimeMs;
    const parsed = dotenv.parse(fs.readFileSync(ENV_FILE, 'utf8'));
    for (const [key, rawVal] of Object.entries(parsed)) {
      const val = String(rawVal ?? '').trim();
      if (val !== '') {
        process.env[key] = val;
      }
    }
    const cloudName = cleanEnv('CLOUDINARY_CLOUD_NAME');
    const apiKey = cleanEnv('CLOUDINARY_API_KEY');
    const apiSecret = cleanEnv('CLOUDINARY_API_SECRET');
    if (cloudName && apiKey && apiSecret) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
    }
  } catch (err) {
    console.warn('Could not refresh .env:', err?.message || err);
  }
}

function cloudReady() {
  refreshEnvFromDotEnv();
  const c = cloudinary.config();
  return Boolean(c.cloud_name && c.api_key && c.api_secret);
}

function resolveSmtpConfig() {
  refreshEnvFromDotEnv();
  const url = cleanEnv('SMTP_URL');
  const host = cleanEnv('SMTP_HOST');
  const port = Number.parseInt(cleanEnv('SMTP_PORT') || '587', 10) || 587;
  const user = cleanEnv('SMTP_USER');
  let pass = cleanEnv('SMTP_PASS');

  // Gmail App Passwords are often pasted with 4-char spaces ("abcd efgh ijkl mnop")
  if (host.toLowerCase().includes('gmail') && pass.replace(/\s+/g, '').length === 16) {
    pass = pass.replace(/\s+/g, '');
  }

  const secureEnv = cleanEnv('SMTP_SECURE').toLowerCase();
  const explicitSecure = ['true', '1', 'yes', 'on'].includes(secureEnv);
  // Port 465 uses implicit TLS; port 587 uses STARTTLS (secure=false) to avoid SSL wrong-version errors
  const secure = port === 465 ? true : port === 587 ? false : explicitSecure;
  const requireTLS = port === 587 ? true : undefined;
  const from = cleanEnv('SMTP_FROM') || user || 'MIDSnap <noreply@localhost>';

  return { url, host, port, user, pass, secure, requireTLS, from };
}

function smtpReady() {
  const cfg = resolveSmtpConfig();
  if (cfg.url) return true;
  return Boolean(cfg.host && cfg.user && cfg.pass);
}

function createMailer() {
  const cfg = resolveSmtpConfig();
  if (cfg.url) {
    return {
      cfg,
      transporter: nodemailer.createTransport(cfg.url, {
        connectionTimeout: 12000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
      }),
    };
  }
  return {
    cfg,
    transporter: nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      ...(cfg.requireTLS ? { requireTLS: true } : {}),
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 12000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    }),
  };
}

function formatSmtpError(err, cfg) {
  const code = String(err?.code || '').toUpperCase();
  const respCode = Number(err?.responseCode || 0);
  let detail = String(err?.response || err?.message || 'Unknown SMTP error')
    .replace(/\s+/g, ' ')
    .trim();

  if (cfg?.pass) {
    detail = detail.split(cfg.pass).join('[REDACTED]');
  }
  if (detail.length > 260) {
    detail = `${detail.slice(0, 257)}...`;
  }

  const target = cfg?.url ? 'SMTP_URL server' : `${cfg?.host || 'SMTP'}:${cfg?.port || 587}`;

  if (code === 'EAUTH' || respCode === 535 || respCode === 534) {
    return `SMTP authentication failed (${respCode || 'EAUTH'}): ${detail}. For Gmail, verify 2-Step Verification is on and SMTP_PASS is a 16-character App Password.`;
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `SMTP host not found (${target}): ${detail}. Check SMTP_HOST and your internet connection.`;
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNECTION' ||
    code === 'ESOCKET' ||
    code === 'ECONNRESET'
  ) {
    return `Could not connect to ${target} (${code}): ${detail}. Verify SMTP_HOST, SMTP_PORT, and firewall settings.`;
  }
  if (/wrong version number|ssl|tls|cert|handshake/i.test(detail)) {
    return `SMTP TLS/SSL error on ${target}: ${detail}. Use SMTP_PORT=587 with SMTP_SECURE=false, or SMTP_PORT=465 with SMTP_SECURE=true.`;
  }
  if (code === 'EENVELOPE' || respCode === 550 || respCode === 553 || respCode === 554) {
    return `SMTP rejected sender or recipient (${respCode || code}): ${detail}. Check SMTP_FROM and the recipient email.`;
  }
  return `Email delivery failed${code ? ` (${code})` : ''}: ${detail}`;
}

async function cloudDelete(publicIds) {
  const gone = [];
  for (const pid of publicIds) {
    if (!pid) continue;
    try {
      const r = await cloudinary.uploader.destroy(pid, { resource_type: 'image', invalidate: true });
      if (r && (r.result === 'ok' || r.result === 'not found')) {
        gone.push(pid);
      }
    } catch (err) {
      console.error('Cloudinary delete failed for', pid, err);
    }
  }
  return gone;
}

function cloudUploadPng(buffer, token, expDate) {
  const tag = 'expires-' + expDate.toISOString().replace(/[-:T]/g, '').slice(0, 12);
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: token,
        folder: CLOUDINARY_FOLDER,
        resource_type: 'image',
        type: 'upload',
        overwrite: false,
        unique_filename: false,
        use_filename: false,
        tags: ['midsnap', tag],
        context: `expires_at=${expDate.toISOString()}`,
      },
      (err, result) => {
        if (err) reject(err);
        else resolve(result);
      }
    );
    stream.end(buffer);
  });
}

async function purgeExpiredShares() {
  const now = Date.now();
  const expired = db.shareLinks.filter((l) => l.expiresAt <= now);
  if (!expired.length) return 0;
  const pids = expired.map((r) => r.publicId).filter(Boolean);
  const gone = new Set(cloudReady() ? await cloudDelete(pids) : []);
  db.shareLinks = db.shareLinks.filter(
    (l) => l.expiresAt > now || (l.publicId && !gone.has(l.publicId))
  );
  saveDb();
  return expired.length;
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 20 },
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.get('/healthz', (req, res) => {
  res.json({ ok: true });
});

// CSRF / Origin & custom header check for state-changing API requests
app.use((req, res, next) => {
  if (req.path.startsWith('/api') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (req.get('X-MIDSnap') !== '1') {
      return next(new HttpError(400, 'Bad request.'));
    }
    const origin = req.get('origin');
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return next(new HttpError(403, 'Cross-origin request blocked.'));
        }
      } catch {
        return next(new HttpError(403, 'Invalid request origin.'));
      }
    }
  }
  return next();
});

// ---- Single Staff Account Session Authentication
app.get('/api/auth/status', (req, res) => {
  refreshEnvFromDotEnv();
  const staffPass = cleanEnv('STAFF_PASSWORD') || STAFF_PASSWORD;
  res.setHeader('Cache-Control', 'no-store');
  const session = getRequestSession(req);
  res.json({
    authenticated: Boolean(session),
    user: session ? { username: session.username } : null,
    configured: Boolean(staffPass),
  });
});

app.post('/api/auth/login', (req, res, next) => {
  try {
    refreshEnvFromDotEnv();
    const staffUser = cleanEnv('STAFF_USER') || STAFF_USER;
    const staffPass = cleanEnv('STAFF_PASSWORD') || STAFF_PASSWORD;
    if (!staffPass) {
      throw new HttpError(
        412,
        'Staff password is not configured yet. Set STAFF_PASSWORD (and optional STAFF_USER) in Settings -> Secrets or .env.'
      );
    }

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) {
      throw new HttpError(400, 'Please enter both username and password.');
    }

    const userOk = safeEqualStr(username, staffUser);
    const passOk = safeEqualStr(password, staffPass);

    if (!userOk || !passOk) {
      throw new HttpError(401, 'Invalid username or password.');
    }

    issueSessionCookie(req, res, staffUser);
    res.json({ user: { username: staffUser } });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.status(204).end();
});

app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/auth/')) return next();
  const session = getRequestSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  req.staffUser = session.username;
  return next();
});

// ---- Bootstrap
app.get('/api/bootstrap', async (req, res, next) => {
  try {
    await purgeExpiredShares();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      midsnapped: db.strips
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
        .map(stripDto),
      log: db.photoLog
        .slice()
        .sort((a, b) => b.shotAt - a.shotAt || b.id - a.id)
        .map(logDto),
      cache: cacheStats(),
      share: {
        ready: cloudReady(),
        emailReady: smtpReady(),
        hours: SHARE_TTL_HOURS,
        max: SHARE_MAX_BYTES,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---- Frames CRUD (with tags)
app.get('/api/frames', (req, res) => {
  res.json(db.frames.map(frameDto));
});

app.get('/api/frames/:id/svg', (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10);
  const f = db.frames.find((x) => x.id === id);
  if (!f) return next(new HttpError(404, 'Frame not found.'));
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  return res.send(Buffer.from(f.svgBase64, 'base64'));
});

app.post('/api/frames', upload.single('frame'), (req, res, next) => {
  try {
    const file = req.file;
    if (!file) throw new HttpError(400, 'Please select an SVG frame file.');
    if (file.buffer.length > 25 * 1024 * 1024) throw new HttpError(413, 'Frame SVG is too large.');
    const head = file.buffer.subarray(0, 4000).toString('utf8');
    if (!/<svg[\s>]/i.test(head)) throw new HttpError(400, 'The uploaded file is not a valid SVG.');
    const tag = String(req.body?.tag || '').trim().slice(0, 64);
    const name =
      tag || String(req.body?.name || file.originalname || 'custom-frame').replace(/\.svg$/i, '');
    const frame = upsertFrameBuffer(file.buffer, name, tag);
    saveDb();
    res.status(201).json(frameDto(frame));
  } catch (err) {
    next(err);
  }
});

app.patch('/api/frames/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const f = db.frames.find((x) => x.id === id);
    if (!f) throw new HttpError(404, 'Frame not found.');
    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim().slice(0, 255);
      if (!name) throw new HttpError(400, 'Frame name cannot be empty.');
      f.name = name;
    }
    if (req.body?.tag !== undefined) {
      f.tag = String(req.body.tag || '').trim().slice(0, 64);
    }
    f.updatedAt = Date.now();
    saveDb();
    res.json(frameDto(f));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/frames/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const idx = db.frames.findIndex((x) => x.id === id);
    if (idx === -1) throw new HttpError(404, 'Frame not found.');
    const refs = frameRefCount(id);
    if (refs > 0) {
      throw new HttpError(
        409,
        `Cannot delete frame: it is referenced by ${refs} saved strip(s).`
      );
    }
    db.frames.splice(idx, 1);
    saveDb();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ---- Photos CRUD
app.get('/api/photos', (req, res) => {
  res.json(db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt));
});

app.get('/api/photos/:id/data', (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10);
  const p = db.photos.find((x) => x.id === id);
  if (!p) return next(new HttpError(404, 'Photo not found.'));
  res.setHeader('Content-Type', p.mime);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(Buffer.from(p.dataBase64, 'base64'));
});

app.post('/api/photos', upload.single('photo'), (req, res, next) => {
  try {
    const file = req.file;
    if (!file) throw new HttpError(400, 'No photo uploaded.');
    const mime = sniff(file.buffer);
    if (!mime) throw new HttpError(400, 'Photo must be a PNG or JPG.');
    const name = req.body?.name || file.originalname || 'booth-photo.jpg';
    const photo = upsertPhotoBuffer(file.buffer, mime, name);
    saveDb();
    res.status(201).json(photoDto(photo));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/photos/:id', (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const idx = db.photos.findIndex((x) => x.id === id);
    if (idx === -1) throw new HttpError(404, 'Photo not found.');
    const refs = photoRefCount(id);
    if (refs > 0) {
      throw new HttpError(409, `Photo is used in ${refs} saved strip slot(s).`);
    }
    db.photos.splice(idx, 1);
    saveDb();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ---- MIDSnapped Strips CRUD
function resolveStripPayload(req, existingStrip = null) {
  let meta;
  try {
    meta = JSON.parse(req.body?.meta || '');
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error();
  } catch {
    throw new HttpError(400, 'Invalid request metadata.');
  }

  const layout = cleanLayout(meta.layout);
  const filesByField = new Map();
  for (const f of req.files || []) {
    if (!filesByField.has(f.fieldname)) filesByField.set(f.fieldname, f);
  }

  let frame;
  if (meta.frameId) {
    frame = db.frames.find((f) => f.id === Number(meta.frameId));
    if (!frame) throw new HttpError(404, 'Selected frame was not found.');
  } else {
    const frameFile = filesByField.get('frame');
    if (!frameFile) throw new HttpError(400, 'Frame is required.');
    if (!/<svg[\s>]/i.test(frameFile.buffer.subarray(0, 4000).toString('utf8'))) {
      throw new HttpError(400, 'The frame is not a valid SVG.');
    }
    frame = upsertFrameBuffer(
      frameFile.buffer,
      meta.frameName || frameFile.originalname,
      meta.frameTag || ''
    );
  }

  const thumbFile = filesByField.get('thumb');
  if (!thumbFile || sniff(thumbFile.buffer) !== 'image/jpeg') {
    throw new HttpError(400, 'Strip JPEG thumbnail is required.');
  }

  const resolvedSlots = [];
  let filledCount = 0;
  for (let i = 0; i < layout.length; i++) {
    const slotMeta = layout[i];
    let photoId = null;
    const uploaded = filesByField.get(`photo${i}`);
    if (uploaded) {
      const mime = sniff(uploaded.buffer);
      if (!mime) throw new HttpError(400, `Photo ${i + 1} must be a PNG or JPG.`);
      const p = upsertPhotoBuffer(uploaded.buffer, mime, uploaded.originalname || `slot-${i + 1}`);
      photoId = p.id;
    } else if (slotMeta.photoId) {
      const existingPhoto = db.photos.find((p) => p.id === slotMeta.photoId);
      if (!existingPhoto) throw new HttpError(404, `Referenced photo for slot ${i + 1} was not found.`);
      photoId = existingPhoto.id;
    }
    if (photoId !== null) filledCount += 1;
    resolvedSlots.push({
      rowIdx: i,
      photoId,
      zoom: slotMeta.z,
      ox: slotMeta.ox,
      oy: slotMeta.oy,
    });
  }

  if (filledCount === 0) {
    throw new HttpError(400, 'Add at least one photo first.');
  }

  const filterPreset = ALLOWED_FILTERS.has(meta.filterPreset) ? meta.filterPreset : 'none';
  const caption = String(meta.caption || '').trim().slice(0, 120);
  const title = existingStrip ? existingStrip.code : String(meta.code || '').trim() || `${frame.name} Strip`;

  return { frame, thumbBuf: thumbFile.buffer, resolvedSlots, filterPreset, caption, title, codeWanted: meta.code, filledCount };
}

app.get('/api/midsnapped', (req, res) => {
  res.json(
    db.strips
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
      .map(stripDto)
  );
});

app.get('/api/snaps/:uid/thumb', (req, res, next) => {
  const s = db.strips.find((x) => x.uid === req.params.uid);
  if (!s) return next(new HttpError(404, 'Strip not found.'));
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(Buffer.from(s.thumbBase64, 'base64'));
});

app.post('/api/snaps', upload.any(), (req, res, next) => {
  try {
    const { frame, thumbBuf, resolvedSlots, filterPreset, caption, title, codeWanted, filledCount } =
      resolveStripPayload(req);
    const now = Date.now();
    const uid = crypto.randomBytes(8).toString('hex');
    const code = uniqueCode(codeWanted);
    const stripId = db.seq.strip++;

    const strip = {
      id: stripId,
      uid,
      code,
      title: code,
      frameId: frame.id,
      filterPreset,
      caption,
      thumbBase64: thumbBuf.toString('base64'),
      downloadCount: 0,
      printCount: 0,
      emailCount: 0,
      done: false,
      requestedCopies: 1,
      lastDownloadedAt: null,
      lastPrintedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    db.strips.push(strip);

    for (const sl of resolvedSlots) {
      db.stripSlots.push({
        id: db.seq.slot++,
        stripId,
        rowIdx: sl.rowIdx,
        photoId: sl.photoId,
        zoom: sl.zoom,
        ox: sl.ox,
        oy: sl.oy,
      });
    }

    const logEntry = {
      id: db.seq.log++,
      stripUid: uid,
      stripCode: code,
      stripTitle: code,
      shotAt: now,
      frameName: frame.name,
      frameTag: frame.tag || '',
      photoCount: filledCount,
      thumbBase64: thumbBuf.toString('base64'),
      downloads: 0,
      prints: 0,
      requestedCopies: 1,
      done: false,
      downloadTimes: [],
      printTimes: [],
      printDetails: null,
    };
    db.photoLog.push(logEntry);

    saveDb();
    res.status(201).json({
      strip: stripDto(strip),
      log: logDto(logEntry),
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      cache: cacheStats(),
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/snaps/:uid', upload.any(), (req, res, next) => {
  try {
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (!strip) throw new HttpError(404, 'Strip not found.');

    const { frame, thumbBuf, resolvedSlots, filterPreset, caption, title, filledCount } =
      resolveStripPayload(req, strip);

    const now = Date.now();
    strip.frameId = frame.id;
    strip.title = title;
    strip.filterPreset = filterPreset;
    strip.caption = caption;
    strip.thumbBase64 = thumbBuf.toString('base64');
    strip.updatedAt = now;

    db.stripSlots = db.stripSlots.filter((sl) => sl.stripId !== strip.id);
    for (const sl of resolvedSlots) {
      db.stripSlots.push({
        id: db.seq.slot++,
        stripId: strip.id,
        rowIdx: sl.rowIdx,
        photoId: sl.photoId,
        zoom: sl.zoom,
        ox: sl.ox,
        oy: sl.oy,
      });
    }

    const logEntry = db.photoLog.find((l) => l.stripUid === strip.uid);
    if (logEntry) {
      logEntry.stripTitle = title;
      logEntry.frameName = frame.name;
      logEntry.frameTag = frame.tag || '';
      logEntry.photoCount = filledCount;
      logEntry.thumbBase64 = thumbBuf.toString('base64');
      logEntry.updatedAt = now;
    }

    saveDb();
    res.json({
      strip: stripDto(strip),
      log: logEntry ? logDto(logEntry) : null,
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      cache: cacheStats(),
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/midsnapped/:uid', (req, res, next) => {
  try {
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (!strip) throw new HttpError(404, 'Strip not found.');

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let hasChange = false;
    let visualChanged = false;

    if (typeof body.title === 'string') {
      const title = body.title.trim().slice(0, 255);
      if (title) {
        strip.title = title;
        visualChanged = true;
        hasChange = true;
      }
    }

    const nextDone = body.done !== undefined ? Boolean(body.done) : Boolean(strip.done);

    if (body.requestedCopies !== undefined) {
      if (strip.done && nextDone) {
        throw new HttpError(
          409,
          'Requested copies cannot be edited after the strip is marked as done.'
        );
      }
      const n = Number(body.requestedCopies);
      if (!Number.isFinite(n)) throw new HttpError(400, 'Requested copies must be a number.');
      strip.requestedCopies = Math.max(0, Math.min(99, Math.round(n)));
      hasChange = true;
    }

    if (body.done !== undefined) {
      strip.done = Boolean(body.done);
      hasChange = true;
    }

    if (!hasChange) {
      throw new HttpError(400, 'No valid fields provided to update.');
    }

    if (visualChanged) {
      strip.updatedAt = Date.now();
    }

    const logEntry = db.photoLog.find((l) => l.stripUid === strip.uid);
    if (logEntry) {
      if (visualChanged) logEntry.stripTitle = strip.title;
      logEntry.requestedCopies = strip.requestedCopies;
      logEntry.done = Boolean(strip.done);
    }
    saveDb();
    res.json({ strip: stripDto(strip), log: logEntry ? logDto(logEntry) : null });
  } catch (err) {
    next(err);
  }
});

app.post('/api/midsnapped/:uid/duplicate', (req, res, next) => {
  try {
    const src = db.strips.find((x) => x.uid === req.params.uid);
    if (!src) throw new HttpError(404, 'Strip not found.');
    const now = Date.now();
    const uid = crypto.randomBytes(8).toString('hex');
    const code = uniqueCode(null);
    const stripId = db.seq.strip++;
    const copy = {
      ...src,
      id: stripId,
      uid,
      code,
      title: code,
      downloadCount: 0,
      printCount: 0,
      emailCount: 0,
      done: false,
      requestedCopies:
        Number.isFinite(Number(src.requestedCopies))
          ? Math.max(0, Math.min(99, Math.round(Number(src.requestedCopies))))
          : 1,
      lastDownloadedAt: null,
      lastPrintedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    db.strips.push(copy);

    const srcSlots = db.stripSlots.filter((sl) => sl.stripId === src.id);
    for (const sl of srcSlots) {
      db.stripSlots.push({
        id: db.seq.slot++,
        stripId,
        rowIdx: sl.rowIdx,
        photoId: sl.photoId,
        zoom: sl.zoom,
        ox: sl.ox,
        oy: sl.oy,
      });
    }

    const frame = db.frames.find((f) => f.id === copy.frameId);
    const logEntry = {
      id: db.seq.log++,
      stripUid: uid,
      stripCode: code,
      stripTitle: copy.title,
      shotAt: now,
      frameName: frame ? frame.name : 'Frame',
      frameTag: frame ? frame.tag || '' : '',
      photoCount: srcSlots.filter((sl) => sl.photoId !== null).length,
      thumbBase64: copy.thumbBase64,
      downloads: 0,
      prints: 0,
      requestedCopies: copy.requestedCopies,
      done: false,
      downloadTimes: [],
      printTimes: [],
      printDetails: null,
    };
    db.photoLog.push(logEntry);

    saveDb();
    res.status(201).json({
      strip: stripDto(copy),
      log: logDto(logEntry),
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      cache: cacheStats(),
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/midsnapped/:uid', async (req, res, next) => {
  try {
    const idx = db.strips.findIndex((x) => x.uid === req.params.uid);
    if (idx === -1) throw new HttpError(404, 'That strip is already gone.');
    const strip = db.strips[idx];

    const lk = db.shareLinks.find((l) => l.stripId === strip.id);
    if (lk && lk.publicId && cloudReady()) {
      await cloudDelete([lk.publicId]);
    }
    db.shareLinks = db.shareLinks.filter((l) => l.stripId !== strip.id);
    db.stripSlots = db.stripSlots.filter((sl) => sl.stripId !== strip.id);
    db.strips.splice(idx, 1);

    saveDb();
    res.json({
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      cache: cacheStats(),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/midsnapped/:uid/events', (req, res, next) => {
  try {
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (!strip) throw new HttpError(404, 'That strip is no longer in MIDSnapped.');
    const kind = req.body?.kind;
    if (kind !== 'download' && kind !== 'print') throw new HttpError(400, 'Unknown event.');
    let copies = Number.parseInt(req.body?.copies ?? 1, 10);
    if (!Number.isFinite(copies)) copies = 1;
    copies = Math.max(1, Math.min(99, copies));
    const effCopies = kind === 'print' ? copies : 1;

    const now = Date.now();
    const details = kind === 'print' ? { ...FORCED, fmt: 'png', copies: effCopies } : null;

    if (kind === 'download') {
      strip.downloadCount += 1;
      strip.lastDownloadedAt = now;
    } else {
      strip.printCount += effCopies;
      strip.lastPrintedAt = now;
    }

    const logEntry = db.photoLog.find((l) => l.stripUid === strip.uid);
    if (logEntry) {
      if (kind === 'download') {
        logEntry.downloads += 1;
        logEntry.downloadTimes.push(now);
      } else {
        logEntry.prints += effCopies;
        for (let i = 0; i < effCopies; i++) logEntry.printTimes.push(now);
        logEntry.printDetails = details;
      }
    }

    saveDb();
    res.json({ strip: stripDto(strip), log: logEntry ? logDto(logEntry) : null });
  } catch (err) {
    next(err);
  }
});

// ---- Share / Cloudinary QR
app.post('/api/midsnapped/:uid/share', upload.single('image'), async (req, res, next) => {
  try {
    await purgeExpiredShares();
    if (!cloudReady()) {
      throw new HttpError(503, 'Cloudinary is not configured. Add CLOUDINARY_URL in .env to enable QR sharing.');
    }
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (!strip) throw new HttpError(404, 'Strip not found.');
    const data = req.file ? req.file.buffer : Buffer.alloc(0);
    if (sniff(data) !== 'image/png') throw new HttpError(400, 'Strip PNG image is missing.');
    if (data.length > SHARE_MAX_BYTES) {
      throw new HttpError(413, 'Strip image exceeds Cloudinary upload size limit.');
    }

    const old = db.shareLinks.find((l) => l.stripId === strip.id);
    const token = crypto.randomBytes(24).toString('base64url');
    const now = Date.now();
    const exp = now + SHARE_TTL_MS;

    let up;
    try {
      up = await cloudUploadPng(data, token, new Date(exp));
    } catch (err) {
      throw new HttpError(502, 'Cloudinary refused upload: ' + String(err?.message || err).slice(0, 180));
    }

    if (old && old.publicId) await cloudDelete([old.publicId]);
    db.shareLinks = db.shareLinks.filter((l) => l.stripId !== strip.id);
    db.shareLinks.push({
      id: db.seq.share++,
      stripId: strip.id,
      publicId: up.public_id,
      url: up.secure_url,
      bytes: data.length,
      createdAt: now,
      expiresAt: exp,
    });
    saveDb();
    res.json({ url: up.secure_url, expires: exp });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/midsnapped/:uid/share', async (req, res, next) => {
  try {
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (strip) {
      const lk = db.shareLinks.find((l) => l.stripId === strip.id);
      if (lk && lk.publicId && cloudReady()) {
        await cloudDelete([lk.publicId]);
      }
      db.shareLinks = db.shareLinks.filter((l) => l.stripId !== strip.id);
      saveDb();
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ---- Send Photostrip via Email (Online Mode)
const EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]{2,}$/;
app.post('/api/midsnapped/:uid/email', upload.single('image'), async (req, res, next) => {
  try {
    if (!smtpReady()) {
      throw new HttpError(
        503,
        'Email delivery is not configured yet. Add SMTP_HOST, SMTP_USER, and SMTP_PASS (or SMTP_URL) in .env.'
      );
    }
    const strip = db.strips.find((x) => x.uid === req.params.uid);
    if (!strip) throw new HttpError(404, 'Strip not found.');

    const to = String(req.body?.to || '').trim();
    if (!to || to.length > 254 || /[\r\n,;]/.test(to) || !EMAIL_RE.test(to)) {
      throw new HttpError(400, 'Please enter a valid recipient email address.');
    }

    const data = req.file ? req.file.buffer : Buffer.alloc(0);
    const mime = sniff(data);
    if (!mime) {
      throw new HttpError(400, 'Photostrip attachment must be a PNG or JPG image.');
    }
    if (data.length > 15 * 1024 * 1024) {
      throw new HttpError(413, 'Photostrip attachment exceeds 15 MB limit.');
    }

    const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
    const rawMsg = String(req.body?.message || '').trim();
    const defaultMessage = `Good day, Ka-MIDSA!\n\nAttached is the soft copy of your photobooth strip (Strip ID: ${strip.code}). You may also claim the hard copy at the MIDSA Office (Entrance of the SET Building) on Thursday and Friday, between 9:00 AM – 11:00 AM and 1:00 PM – 4:00 PM, while officers are on duty. Please make sure to present your Strip ID to claim your print.\n\nThank you for snapping with us!`;
    const message = (rawMsg || defaultMessage).slice(0, 2000);

    let cfg;
    try {
      const mailer = createMailer();
      cfg = mailer.cfg;
      await mailer.transporter.sendMail({
        from: cfg.from,
        to,
        subject: 'Your MIDSnap Photobooth Strip is Ready!',
        text: message,
        attachments: [
          {
            filename: `midsnap-${strip.code}-4x6.${ext}`,
            content: data,
            contentType: mime,
          },
        ],
      });
    } catch (smtpErr) {
      const specificMsg = formatSmtpError(smtpErr, cfg);
      console.error('SMTP email send failed:', smtpErr?.code || '', smtpErr?.message || smtpErr);
      throw new HttpError(502, specificMsg);
    }

    strip.emailCount = (Number(strip.emailCount) || 0) + 1;
    saveDb();
    res.json({ ok: true, to, strip: stripDto(strip) });
  } catch (err) {
    next(err);
  }
});

// ---- Simplified Photo Log
app.get('/api/log', (req, res) => {
  res.json(
    db.photoLog
      .slice()
      .sort((a, b) => b.shotAt - a.shotAt || b.id - a.id)
      .map(logDto)
  );
});

app.get('/api/log/:lid/thumb', (req, res, next) => {
  const lid = Number.parseInt(req.params.lid, 10);
  const r = db.photoLog.find((x) => x.id === lid);
  if (!r) return next(new HttpError(404, 'Log entry not found.'));
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(Buffer.from(r.thumbBase64, 'base64'));
});

app.delete('/api/log/:lid', (req, res) => {
  const lid = Number.parseInt(req.params.lid, 10);
  db.photoLog = db.photoLog.filter((x) => x.id !== lid);
  saveDb();
  res.status(204).end();
});

app.delete('/api/log', (req, res) => {
  db.photoLog = [];
  saveDb();
  res.status(204).end();
});

// ---- Cache & Storage Management
app.get('/api/cache', (req, res) => {
  res.json(cacheStats());
});

app.post('/api/cache/clear', async (req, res, next) => {
  try {
    const scope = req.body?.scope || 'all';
    let removedPhotos = 0;
    let removedFrames = 0;
    let freedBytes = 0;

    if (scope === 'photos' || scope === 'all') {
      const kept = [];
      for (const p of db.photos) {
        if (photoRefCount(p.id) === 0) {
          removedPhotos += 1;
          freedBytes += p.bytes;
        } else {
          kept.push(p);
        }
      }
      db.photos = kept;
    }

    if (scope === 'frames' || scope === 'all') {
      const kept = [];
      for (const f of db.frames) {
        if (frameRefCount(f.id) === 0) {
          removedFrames += 1;
          freedBytes += Buffer.byteLength(f.svgBase64, 'base64');
        } else {
          kept.push(f);
        }
      }
      db.frames = kept;
    }

    let removedExpiredLinks = 0;
    if (scope === 'expired_links' || scope === 'all') {
      removedExpiredLinks = await purgeExpiredShares();
    }

    saveDb();
    res.json({
      removedPhotos,
      removedFrames,
      removedExpiredLinks,
      freedBytes,
      frames: db.frames.map(frameDto),
      photos: db.photos.map(photoDto).sort((a, b) => b.createdAt - a.createdAt),
      cache: cacheStats(),
    });
  } catch (err) {
    next(err);
  }
});

// ---- API 404 Catch-All (never fall through to SPA HTML)
app.use('/api', (req, res) => {
  res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
});

// ---- Error handler
app.use((err, req, res, next) => {
  const isApi = req.path.startsWith('/api') || req.originalUrl.startsWith('/api');
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large.' : err.message;
    if (isApi) return res.status(status).json({ error: msg });
    return res.status(status).send(msg);
  }
  const status = err instanceof HttpError ? err.status : (typeof err?.status === 'number' ? err.status : 500);
  if (!(err instanceof HttpError) && status >= 500) console.error(err);
  const msg = err instanceof HttpError ? err.message : (status === 400 ? 'Invalid request body.' : 'Server error. Check the server log.');
  if (isApi) return res.status(status).json({ error: msg });
  return res.status(status).send(msg);
});

// ---- Frontend Serving
if (IS_PROD) {
  const distDir = path.join(__dirname, 'dist');
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, HOST, () => {
  console.log(`MIDSnap running on http://${HOST}:${PORT}`);
});