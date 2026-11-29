import type { FilterPreset, ParsedFrame, ParsedRect, StudioSlot } from '../types';

export const MM_W = 101.6; // 4 in
export const MM_H = 152.4; // 6 in

export const FILTER_PRESETS: { id: FilterPreset; label: string; cssFilter: string }[] = [
  { id: 'none', label: 'Original', cssFilter: 'none' },
  { id: 'sunny', label: 'Bikini Sunny', cssFilter: 'brightness(1.08) saturate(1.24) contrast(1.04)' },
  { id: 'film', label: 'Retro Film', cssFilter: 'contrast(1.08) sepia(0.18) saturate(1.12)' },
  { id: 'bw', label: 'B&W Noir', cssFilter: 'grayscale(1) contrast(1.16)' },
  { id: 'coral', label: 'Coral Warm', cssFilter: 'sepia(0.12) hue-rotate(-8deg) saturate(1.22) brightness(1.04)' },
  { id: 'lagoon', label: 'Lagoon Cool', cssFilter: 'hue-rotate(10deg) saturate(1.14) contrast(1.06)' },
];

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

export function generateStripCode(): string {
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  const chars = Array.from(arr, (v) => alpha[v % alpha.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function groupRows(rects: { x: number; y: number; w: number; h: number }[]) {
  const sorted = [...rects].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const groups: { c: number; items: typeof rects }[] = [];
  for (const r of sorted) {
    const c = r.y + r.h / 2;
    const found = groups.find((g) => Math.abs(g.c - c) < r.h * 0.5);
    if (found) {
      found.items.push(r);
    } else {
      groups.push({ c, items: [r] });
    }
  }
  return groups.map((g) => g.items.sort((a, b) => a.x - b.x));
}

export function findGreenWindows(
  img: HTMLImageElement,
  vw: number,
  vh: number
): { x: number; y: number; w: number; h: number }[] {
  const k = Math.min(2, 1400 / Math.max(vw, vh));
  const w = Math.max(1, Math.round(vw * k));
  const h = Math.max(1, Math.round(vh * k));
  const N = w * h;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const m = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    const a = d[i * 4 + 3];
    m[i] = g > 200 && r < 90 && b < 90 && a > 200 ? 1 : 0;
  }

  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let s = 0; s < N; s++) {
    if (m[s] !== 1) continue;
    const st = [s];
    let n = 0;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    m[s] = 2;
    while (st.length) {
      const p = st.pop()!;
      const px = p % w;
      const py = (p / w) | 0;
      n++;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      const go = (q: number) => {
        if (m[q] === 1) {
          m[q] = 2;
          st.push(q);
        }
      };
      if (px > 0) go(p - 1);
      if (px < w - 1) go(p + 1);
      if (py > 0) go(p - w);
      if (py < h - 1) go(p + w);
    }
    if (n > N * 0.002) {
      out.push({
        x: (x0 - 1.5) / k,
        y: (y0 - 1.5) / k,
        w: (x1 - x0 + 4) / k,
        h: (y1 - y0 + 4) / k,
      });
    }
  }

  const hit = (a: (typeof out)[0], b: (typeof out)[0]) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (hit(out[i], out[j])) {
          const a = out[i];
          const b = out[j];
          const x0 = Math.min(a.x, b.x);
          const y0 = Math.min(a.y, b.y);
          out[i] = {
            x: x0,
            y: y0,
            w: Math.max(a.x + a.w, b.x + b.w) - x0,
            h: Math.max(a.y + a.h, b.y + b.h) - y0,
          };
          out.splice(j, 1);
          changed = true;
          j--;
        }
      }
    }
  }
  return out;
}

export async function parseSvgFrame(
  svgBlob: Blob,
  name: string,
  frameId: number | null,
  frameTag = ''
): Promise<ParsedFrame> {
  const head = await svgBlob.slice(0, 4000).text();
  const tag = (head.match(/<svg[^>]*>/i) || [''])[0];
  const vb = tag.match(/viewBox="([^"]+)"/i);
  let vw = 0;
  let vh = 0;
  if (vb) {
    const parts = vb[1].trim().split(/[\s,]+/).map(Number);
    vw = parts[2] || 0;
    vh = parts[3] || 0;
  } else {
    vw = parseFloat((tag.match(/\swidth="([\d.]+)/i) || [])[1] || '0');
    vh = parseFloat((tag.match(/\sheight="([\d.]+)/i) || [])[1] || '0');
  }
  if (!(vw > 0 && vh > 0)) {
    throw new Error('SVG is missing a valid viewBox or width/height.');
  }

  const url = URL.createObjectURL(new Blob([svgBlob], { type: 'image/svg+xml' }));
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode SVG frame.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }

  const rawRects = findGreenWindows(img, vw, vh);
  if (!rawRects.length) {
    throw new Error('No #00FF00 green photo placeholders found in this SVG.');
  }

  const groups = groupRows(rawRects);
  const rects: ParsedRect[] = groups.flatMap((grp, rowIdx) =>
    grp.map((o) => ({ ...o, row: rowIdx }))
  );

  return {
    frameId,
    name,
    tag: frameTag,
    svgBlob,
    img,
    vw,
    vh,
    rects,
    rowCount: groups.length,
  };
}

const keyedCache = new Map<string, HTMLCanvasElement>();

function getKeyedCanvas(
  frame: ParsedFrame,
  w: number,
  h: number,
  useCache: boolean
): HTMLCanvasElement {
  const key = `${frame.frameId ?? frame.name}|${w}x${h}`;
  if (useCache && keyedCache.has(key)) {
    return keyedCache.get(key)!;
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(frame.img, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i], d[i + 2]);
    const g = d[i + 1];
    // Key out chroma green (#00FF00 and anti-aliased edges) while keeping decorative teals intact
    if (g > m + 28 && g > 120) {
      d[i + 3] *= 1 - Math.min(1, ((g - m) / 255) * 1.8);
    }
  }
  ctx.putImageData(im, 0, 0);
  if (useCache) {
    if (keyedCache.size > 12) keyedCache.clear();
    keyedCache.set(key, c);
  }
  return c;
}

export function renderStripToCanvas(
  canvas: HTMLCanvasElement,
  options: {
    frame: ParsedFrame | null;
    slots: StudioSlot[];
    filterPreset: FilterPreset;
    caption?: string;
    preview: boolean;
  }
): void {
  const { frame, slots, filterPreset, caption, preview } = options;
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  if (!frame) {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#06b6d4');
    grad.addColorStop(0.5, '#0891b2');
    grad.addColorStop(1, '#0ea5e9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Vertical Bikini Bottom stripes
    for (let x = 0; x < W; x += 64) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(x, 0, 44, H);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.1)';
      ctx.fillRect(x + 44, 0, 10, H);
    }

    // Sea-flower outlines
    const drawFlower = (cx: number, cy: number, r: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, r * 0.16);
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.25);
        ctx.bezierCurveTo(-r * 0.45, -r * 0.95, r * 0.45, -r * 0.95, 0, -r * 0.25);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const flowerSpots: [number, number, number, string][] = [
      [W * 0.18, H * 0.14, 34, 'rgba(253, 224, 71, 0.26)'],
      [W * 0.82, H * 0.2, 28, 'rgba(244, 114, 182, 0.24)'],
      [W * 0.22, H * 0.78, 30, 'rgba(244, 114, 182, 0.22)'],
      [W * 0.78, H * 0.84, 38, 'rgba(253, 224, 71, 0.25)'],
      [W * 0.5, H * 0.28, 22, 'rgba(255, 255, 255, 0.2)'],
    ];
    for (const [fx, fy, fr, fc] of flowerSpots) {
      drawFlower(fx, fy, fr, fc);
    }

    // Floating bubbles
    const bubbles: [number, number, number][] = [
      [W * 0.14, H * 0.34, 14],
      [W * 0.86, H * 0.4, 18],
      [W * 0.32, H * 0.18, 9],
      [W * 0.7, H * 0.68, 12],
      [W * 0.16, H * 0.62, 8],
      [W * 0.84, H * 0.1, 10],
      [W * 0.48, H * 0.86, 15],
    ];
    for (const [bx, by, br] of bubbles) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0f2942';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.font = '700 32px Fredoka, sans-serif';
    ctx.strokeText('Select or upload an SVG frame', W / 2, H / 2 - 14);
    ctx.fillStyle = '#fde047';
    ctx.fillText('Select or upload an SVG frame', W / 2, H / 2 - 14);

    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeText('Green (#00FF00) areas become photo windows', W / 2, H / 2 + 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Green (#00FF00) areas become photo windows', W / 2, H / 2 + 24);
    return;
  }

  const sx = Math.max(W / frame.vw, H / frame.vh);
  const ox = (W - frame.vw * sx) / 2;
  const oy = (H - frame.vh * sx) / 2;
  const filterDef = FILTER_PRESETS.find((f) => f.id === filterPreset)?.cssFilter || 'none';

  for (const r of frame.rects) {
    const X = ox + r.x * sx;
    const Y = oy + r.y * sx;
    const w = r.w * sx;
    const h = r.h * sx;
    const st = slots[r.row] || { img: null, z: 1, ox: 0, oy: 0 };
    if (preview) {
      r.px = { X, Y, w, h };
    }

    if (st.img) {
      const iw = st.img.width;
      const ih = st.img.height;
      const s = Math.max(w / iw, h / ih) * st.z;
      const dw = iw * s;
      const dh = ih * s;
      const mx = (dw - w) / 2;
      const my = (dh - h) / 2;
      st.ox = clamp(st.ox * w, -mx, mx) / w;
      st.oy = clamp(st.oy * h, -my, my) / h;

      ctx.save();
      ctx.beginPath();
      ctx.rect(X, Y, w, h);
      ctx.clip();
      ctx.filter = filterDef;
      ctx.drawImage(st.img, X + (w - dw) / 2 + st.ox * w, Y + (h - dh) / 2 + st.oy * h, dw, dh);
      ctx.restore();
    } else if (preview) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(X, Y, w, h);
    }
  }

  const keyed = getKeyedCanvas(frame, Math.round(frame.vw * sx), Math.round(frame.vh * sx), preview);
  ctx.drawImage(keyed, ox, oy);

  if (caption && caption.trim()) {
    const padX = Math.round(W * 0.06);
    const pillH = Math.round(H * 0.038);
    const pillY = H - pillH - Math.round(H * 0.014);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeStyle = '#0f2942';
    ctx.lineWidth = Math.max(2, Math.round(W * 0.004));
    ctx.beginPath();
    ctx.roundRect(padX * 3, pillY, W - padX * 6, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f2942';
    ctx.font = `700 ${Math.round(H * 0.019)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.trim().slice(0, 60), W / 2, pillY + pillH / 2);
    ctx.restore();
  }

  if (preview) {
    for (const r of frame.rects) {
      const st = slots[r.row];
      if (!(st && st.img) && r.px) {
        ctx.fillStyle = '#0369a1';
        ctx.font = '700 24px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Slot ${r.row + 1}`, r.px.X + r.px.w / 2, r.px.Y + r.px.h / 2);
      }
    }
  }
}

// CRC32 + Physical DPI metadata (4x6 in)
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const v of b) c = CRC_TABLE[(c ^ v) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

function setPngPhys(b: Uint8Array, ppmX: number, ppmY: number): Uint8Array {
  const k = new Uint8Array(21);
  const d = new DataView(k.buffer);
  d.setUint32(0, 9);
  k.set([112, 72, 89, 115], 4); // pHYs
  d.setUint32(8, ppmX);
  d.setUint32(12, ppmY);
  k[16] = 1;
  d.setUint32(17, crc32(k.subarray(4, 17)));
  const out = new Uint8Array(b.length + 21);
  out.set(b.subarray(0, 33));
  out.set(k, 33);
  out.set(b.subarray(33), 54);
  return out;
}

function setJfifDpi(b: Uint8Array, dpi: number): Uint8Array {
  if (b[2] === 255 && b[3] === 224 && b[6] === 74 && b[7] === 70) {
    b[13] = 1;
    b[14] = dpi >> 8;
    b[15] = dpi & 255;
    b[16] = dpi >> 8;
    b[17] = dpi & 255;
  }
  return b;
}

export async function exportStripImage(
  options: {
    frame: ParsedFrame;
    slots: StudioSlot[];
    filterPreset: FilterPreset;
    caption?: string;
  },
  fmt: 'png' | 'jpg',
  dpiList: number[] = [600, 300]
): Promise<{ blob: Blob; w: number; h: number; dpi: number } | null> {
  for (const dpi of dpiList) {
    const w = Math.round((MM_W / 25.4) * dpi);
    const h = Math.round((MM_H / 25.4) * dpi);
    let c: HTMLCanvasElement | null = null;
    try {
      c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      renderStripToCanvas(c, { ...options, preview: false });

      const t = document.createElement('canvas');
      t.width = 16;
      t.height = 24;
      const tx = t.getContext('2d')!;
      tx.drawImage(c, 0, 0, 16, 24);
      const px = tx.getImageData(0, 0, 16, 24).data;
      let blank = true;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] < 250 || px[i + 1] < 250 || px[i + 2] < 250) {
          blank = false;
          break;
        }
      }
      if (blank) throw new Error('Blank render');

      const bl = await new Promise<Blob | null>((r) =>
        c!.toBlob(r, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.95)
      );
      if (!bl) throw new Error('toBlob failed');
      c.width = c.height = 0;
      const buf = new Uint8Array(await bl.arrayBuffer());
      const stamped =
        fmt === 'jpg'
          ? setJfifDpi(buf, Math.round(w / (MM_W / 25.4)))
          : setPngPhys(buf, Math.round(w / (MM_W / 1000)), Math.round(h / (MM_H / 1000)));
      const copy = new Uint8Array(stamped.length);
      copy.set(stamped);
      return {
        blob: new Blob([copy.buffer], { type: fmt === 'jpg' ? 'image/jpeg' : 'image/png' }),
        w,
        h,
        dpi,
      };
    } catch {
      if (c) c.width = c.height = 0;
    }
  }
  return null;
}

export async function makeThumbnailBlob(options: {
  frame: ParsedFrame;
  slots: StudioSlot[];
  filterPreset: FilterPreset;
  caption?: string;
}): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 360;
  renderStripToCanvas(c, { ...options, preview: false });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.72));
  c.width = c.height = 0;
  if (!blob) throw new Error('Could not generate thumbnail.');
  return blob;
}

// Pure-JS QR code matrix & canvas renderer (byte mode, EC level M, versions 1-9)
function qrMatrix(text: string): number[][] | null {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const gen = (n: number) => {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const h = new Array<number>(g.length + 1).fill(0);
      g.forEach((c, j) => {
        h[j] ^= c;
        h[j + 1] ^= mul(c, EXP[i]);
      });
      g = h;
    }
    return g;
  };
  const rs = (d: number[], n: number) => {
    const g = gen(n);
    const r = new Array<number>(n).fill(0);
    d.forEach((b) => {
      const f = b ^ r[0];
      r.shift();
      r.push(0);
      if (f) for (let i = 0; i < n; i++) r[i] ^= mul(g[i + 1], f);
    });
    return r;
  };
  const EC: number[][] = [
    [0],
    [10, 1, 16],
    [16, 1, 28],
    [26, 1, 44],
    [18, 2, 32],
    [24, 2, 43],
    [16, 4, 27],
    [18, 4, 31],
    [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37],
  ];
  const AP: number[][] = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
  ];
  const bytes = [...new TextEncoder().encode(text)];
  const cap = (e: number[]) => e[1] * e[2] + (e[3] || 0) * (e[4] || 0);
  let v = 1;
  for (; v <= 9; v++) if (4 + 8 + 8 * bytes.length <= 8 * cap(EC[v])) break;
  if (v > 9) return null;

  const e = EC[v];
  const total = cap(e);
  const bits: number[] = [];
  const put = (val: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, 8);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, total * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  for (let p = 0xec; data.length < total; p ^= 0xec ^ 0x11) data.push(p);

  const blocks: number[][] = [];
  let o = 0;
  for (let g = 0; g < 2; g++) {
    const nb = g ? e[3] || 0 : e[1];
    const d = g ? e[4] : e[2];
    for (let k = 0; k < nb; k++) {
      blocks.push(data.slice(o, o + d));
      o += d;
    }
  }
  const ecs = blocks.map((b) => rs(b, e[0]));
  const out: number[] = [];
  const md = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < md; i++) blocks.forEach((b) => { if (i < b.length) out.push(b[i]); });
  for (let i = 0; i < e[0]; i++) ecs.forEach((b) => out.push(b[i]));

  const n = 17 + 4 * v;
  const M = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const F = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const set = (xx: number, yy: number, val: number | boolean) => {
    if (xx >= 0 && yy >= 0 && xx < n && yy < n) {
      M[yy][xx] = val ? 1 : 0;
      F[yy][xx] = true;
    }
  };
  [
    [3, 3],
    [n - 4, 3],
    [3, n - 4],
  ].forEach(([cx, cy]) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 4 && dist !== 2);
      }
  });
  for (let i = 8; i < n - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  const ap = AP[v];
  ap.forEach((a, i) =>
    ap.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    })
  );
  for (let i = 0; i < 9; i++) {
    if (!F[8][i]) set(i, 8, 0);
    if (!F[i][8]) set(8, i, 0);
  }
  for (let i = 0; i < 8; i++) {
    set(n - 1 - i, 8, 0);
    set(8, n - 1 - i, 0);
  }
  set(8, n - 8, 1);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const bv = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const bit = (bv >>> i) & 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, bit);
      set(b, a, bit);
    }
  }
  let k = 0;
  const nb = out.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++)
      for (let j = 0; j < 2; j++) {
        const xx = right - j;
        const up = ((right + 1) & 2) === 0;
        const yy = up ? n - 1 - vert : vert;
        if (!F[yy][xx] && k < nb) {
          M[yy][xx] = (out[k >>> 3] >>> (7 - (k & 7))) & 1;
          k++;
        }
      }
  }
  const MF = [
    (xx: number, yy: number) => (xx + yy) % 2 === 0,
    (_xx: number, yy: number) => yy % 2 === 0,
    (xx: number) => xx % 3 === 0,
    (xx: number, yy: number) => (xx + yy) % 3 === 0,
    (xx: number, yy: number) => (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0,
    (xx: number, yy: number) => ((xx * yy) % 2) + ((xx * yy) % 3) === 0,
    (xx: number, yy: number) => (((xx * yy) % 2) + ((xx * yy) % 3)) % 2 === 0,
    (xx: number, yy: number) => (((xx + yy) % 2) + ((xx * yy) % 3)) % 2 === 0,
  ];
  const build = (mk: number) => {
    const Q = M.map((r) => r.slice());
    for (let yy = 0; yy < n; yy++)
      for (let xx = 0; xx < n; xx++) if (!F[yy][xx] && MF[mk](xx, yy)) Q[yy][xx] ^= 1;
    let r = mk;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const fb = ((mk << 10) | r) ^ 0x5412;
    const g = (i: number) => (fb >>> i) & 1;
    const sq = (xx: number, yy: number, b: number) => {
      Q[yy][xx] = b;
    };
    for (let i = 0; i <= 5; i++) sq(8, i, g(i));
    sq(8, 7, g(6));
    sq(8, 8, g(7));
    sq(7, 8, g(8));
    for (let i = 9; i < 15; i++) sq(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) sq(n - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) sq(8, n - 15 + i, g(i));
    sq(8, n - 8, 1);
    return Q;
  };
  const pen = (Q: number[][]) => {
    let p = 0;
    for (let a = 0; a < 2; a++)
      for (let yy = 0; yy < n; yy++) {
        let run = 1;
        for (let xx = 1; xx < n; xx++) {
          const c = a ? Q[xx][yy] : Q[yy][xx];
          const q = a ? Q[xx - 1][yy] : Q[yy][xx - 1];
          if (c === q) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else run = 1;
        }
      }
    for (let yy = 0; yy < n - 1; yy++)
      for (let xx = 0; xx < n - 1; xx++)
        if (Q[yy][xx] === Q[yy][xx + 1] && Q[yy][xx] === Q[yy + 1][xx] && Q[yy][xx] === Q[yy + 1][xx + 1]) p += 3;
    const dk = Q.flat().filter(Boolean).length;
    return p + Math.floor(Math.abs(dk * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best: number[][] | null = null;
  let bp = 1e9;
  for (let mk = 0; mk < 8; mk++) {
    const Q = build(mk);
    const p = pen(Q);
    if (p < bp) {
      bp = p;
      best = Q;
    }
  }
  return best;
}

export function drawQRToCanvas(c: HTMLCanvasElement, text: string): void {
  const Q = qrMatrix(text);
  const ctx = c.getContext('2d');
  if (!ctx) return;
  if (!Q) {
    c.width = c.height = 200;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = '#0f2942';
    ctx.font = '14px sans-serif';
    ctx.fillText('Link too long', 50, 100);
    return;
  }
  const n = Q.length;
  const qz = 4;
  const sc = Math.max(4, Math.floor(480 / (n + 2 * qz)));
  c.width = c.height = (n + 2 * qz) * sc;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#0f2942';
  for (let y = 0; y < n; y++) {
    for (let xx = 0; xx < n; xx++) {
      if (Q[y][xx]) ctx.fillRect((xx + qz) * sc, (y + qz) * sc, sc, sc);
    }
  }
}

// Gentle Web Audio FX for photobooth countdown & shutter
let audioCtx: AudioContext | null = null;
function getAudio() {
  if (!audioCtx && typeof window !== 'undefined') {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  return audioCtx;
}

export function playTone(freq: number, durationMs: number, type: OscillatorType = 'sine'): void {
  try {
    const ctx = getAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // ignore audio errors
  }
}

export function playShutterFx(): void {
  playTone(880, 70, 'triangle');
  setTimeout(() => playTone(1174, 110, 'sine'), 55);
}
