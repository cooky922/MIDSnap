import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Eye,
  FolderCog,
  Frame,
  Images,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  clamp,
  playShutterFx,
  renderStripToCanvas,
} from '../lib/photostrip';
import type {
  FilterPreset,
  FrameItem,
  ParsedFrame,
  PhotoItem,
  StudioSlot,
} from '../types';

type StudioAnchor = 'frame' | 'photos' | 'preview';

interface StudioViewProps {
  frames: FrameItem[];
  photos: PhotoItem[];
  activeFrame: ParsedFrame | null;
  slots: StudioSlot[];
  filterPreset: FilterPreset;
  caption: string;
  stripCode: string;
  editingUid: string | null;
  saving: boolean;
  onSelectFrameById: (id: number) => Promise<void>;
  onGoFramesPage: () => void;
  onSetSlotFile: (slotIdx: number, file: File) => Promise<void>;
  onReusePhotoInSlot: (slotIdx: number, photo: PhotoItem) => Promise<void>;
  onClearSlot: (slotIdx: number) => void;
  onClearAllSlots: () => void;
  onSwapSlots: (a: number, b: number) => void;
  onUpdateSlotCrop: (slotIdx: number, patch: Partial<Pick<StudioSlot, 'z' | 'ox' | 'oy'>>) => void;
  onOpenWebcam: (targetSlotIdx: number | null) => void;
  onSaveStrip: (asNewCopy?: boolean) => Promise<void>;
  onCancelEdit: () => void;
}

export function StudioView({
  frames,
  photos,
  activeFrame,
  slots,
  filterPreset,
  caption,
  stripCode,
  editingUid,
  saving,
  onSelectFrameById,
  onGoFramesPage,
  onSetSlotFile,
  onReusePhotoInSlot,
  onClearSlot,
  onClearAllSlots,
  onSwapSlots,
  onUpdateSlotCrop,
  onOpenWebcam,
  onSaveStrip,
  onCancelEdit,
}: StudioViewProps) {
  const [tagFilter, setTagFilter] = useState<string>('ALL');
  const [reuseTargetSlot, setReuseTargetSlot] = useState<number | null>(null);
  const [dragRowIdx, setDragRowIdx] = useState<number | null>(null);
  const [fileDropRowIdx, setFileDropRowIdx] = useState<number | null>(null);
  const [snapAnimating, setSnapAnimating] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<StudioAnchor>('frame');
  const [hoverSlotRow, setHoverSlotRow] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const step1Ref = useRef<HTMLElement | null>(null);
  const step2Ref = useRef<HTMLElement | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const dragStateRef = useRef<{ row: number; x: number; y: number; w: number; h: number } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    row: number;
    dist: number;
    z0: number;
    ox0: number;
    oy0: number;
    w: number;
    h: number;
    X: number;
    Y: number;
    midX: number;
    midY: number;
  } | null>(null);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const activeFrameRef = useRef(activeFrame);
  activeFrameRef.current = activeFrame;
  const updateSlotCropRef = useRef(onUpdateSlotCrop);
  updateSlotCropRef.current = onUpdateSlotCrop;
  const scrollLockRef = useRef<{ lockedUntil: number; timerId: number | null }>({
    lockedUntil: 0,
    timerId: null,
  });

  const filledCount = slots.filter((s) => Boolean(s.img)).length;
  const canSave = Boolean(activeFrame && filledCount > 0 && !saving);

  const tags = useMemo(() => {
    const set = new Set<string>();
    frames.forEach((f) => {
      const label = (f.tag || f.name).trim();
      if (label) set.add(label);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [frames]);

  const visibleFrames = useMemo(() => {
    if (tagFilter === 'ALL') return frames;
    return frames.filter((f) => (f.tag || f.name).trim() === tagFilter);
  }, [frames, tagFilter]);

  // Track visible Studio anchor on manual scroll (skipped during programmatic button jumps so active yellow never flickers)
  useEffect(() => {
    function updateAnchorFromScroll() {
      if (Date.now() < scrollLockRef.current.lockedUntil) return;
      const pTop = previewRef.current?.getBoundingClientRect().top ?? Infinity;
      const s2Top = step2Ref.current?.getBoundingClientRect().top ?? Infinity;
      const threshold = 230;
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;

      if (nearBottom || pTop <= threshold) {
        setActiveAnchor('preview');
      } else if (s2Top <= threshold) {
        setActiveAnchor('photos');
      } else {
        setActiveAnchor('frame');
      }
    }

    function releaseScrollLock() {
      scrollLockRef.current.lockedUntil = 0;
      if (scrollLockRef.current.timerId !== null) {
        window.clearTimeout(scrollLockRef.current.timerId);
        scrollLockRef.current.timerId = null;
      }
    }

    updateAnchorFromScroll();
    window.addEventListener('scroll', updateAnchorFromScroll, { passive: true });
    window.addEventListener('wheel', releaseScrollLock, { passive: true });
    window.addEventListener('touchstart', releaseScrollLock, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateAnchorFromScroll);
      window.removeEventListener('wheel', releaseScrollLock);
      window.removeEventListener('touchstart', releaseScrollLock);
      releaseScrollLock();
    };
  }, []);

  // Render live preview canvas inside D
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const id = requestAnimationFrame(() => {
      renderStripToCanvas(c, {
        frame: activeFrame,
        slots,
        filterPreset,
        caption,
        preview: true,
      });
    });
    return () => cancelAnimationFrame(id);
  }, [activeFrame, slots, filterPreset, caption]);

  function jumpToAnchor(anchor: 'frame' | 'photos' | 'preview') {
    const target =
      anchor === 'frame'
        ? step1Ref.current
        : anchor === 'photos'
        ? step2Ref.current
        : previewRef.current;
    if (scrollLockRef.current.timerId !== null) {
      window.clearTimeout(scrollLockRef.current.timerId);
    }
    scrollLockRef.current.lockedUntil = Date.now() + 900;
    scrollLockRef.current.timerId = window.setTimeout(() => {
      scrollLockRef.current.lockedUntil = 0;
      scrollLockRef.current.timerId = null;
    }, 900);
    setActiveAnchor(anchor);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleRowFileDrop(slotIdx: number, files: FileList) {
    const valid = Array.from(files).filter(
      (f) => /^image\/(png|jpeg)$/.test(f.type) || /\.(png|jpe?g)$/i.test(f.name)
    );
    if (!valid.length) return;
    for (let k = 0; k < valid.length && slotIdx + k < slots.length; k++) {
      await onSetSlotFile(slotIdx + k, valid[k]);
    }
  }

  function getCanvasPoint(
    target: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ) {
    const b = target.getBoundingClientRect();
    return {
      x: ((clientX - b.left) * target.width) / b.width,
      y: ((clientY - b.top) * target.height) / b.height,
    };
  }

  function hitSlotRect(pt: { x: number; y: number }, frame = activeFrameRef.current) {
    if (!frame) return null;
    return (
      frame.rects.find(
        (r) =>
          r.px &&
          pt.x >= r.px.X &&
          pt.x <= r.px.X + r.px.w &&
          pt.y >= r.px.Y &&
          pt.y <= r.px.Y + r.px.h
      ) || null
    );
  }

  function zoomSlotAtPoint(
    row: number,
    pxRect: { X: number; Y: number; w: number; h: number },
    pt: { x: number; y: number },
    nextZ: number
  ) {
    const cur = slotsRef.current[row];
    if (!cur?.img) return;
    const clampedZ = clamp(nextZ, 1, 5);
    const ratio = clampedZ / (cur.z || 1);
    const w = pxRect.w;
    const h = pxRect.h;
    const baseScale = Math.max(w / cur.img.width, h / cur.img.height);
    const dw = cur.img.width * baseScale * clampedZ;
    const dh = cur.img.height * baseScale * clampedZ;
    const mx = Math.max(0, (dw - w) / 2);
    const my = Math.max(0, (dh - h) / 2);
    const rawOx = cur.ox * ratio + ((pt.x - (pxRect.X + w / 2)) / w) * (1 - ratio);
    const rawOy = cur.oy * ratio + ((pt.y - (pxRect.Y + h / 2)) / h) * (1 - ratio);
    const nextOx = mx > 0 ? clamp(rawOx * w, -mx, mx) / w : 0;
    const nextOy = my > 0 ? clamp(rawOy * h, -my, my) / h : 0;
    updateSlotCropRef.current(row, {
      z: clampedZ,
      ox: nextOx,
      oy: nextOy,
    });
  }

  // Non-passive wheel listener so scrolling over a photo slot zooms ONLY that slot without scrolling the page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function onNativeWheel(e: WheelEvent) {
      const target = canvasRef.current;
      if (!target) return;
      const pt = getCanvasPoint(target, e.clientX, e.clientY);
      const hit = hitSlotRect(pt);
      const cur = hit ? slotsRef.current[hit.row] : undefined;
      if (!hit || !hit.px || !cur?.img) return;

      e.preventDefault();
      e.stopPropagation();

      const dy =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
          ? e.deltaY * 400
          : e.deltaY;
      const nextZ = clamp(cur.z * Math.exp(-dy * 0.0018), 1, 5);
      zoomSlotAtPoint(hit.row, hit.px, pt, nextZ);
    }

    canvas.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onNativeWheel);
    };
  }, []);

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasPoint(e.currentTarget, e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const hit = hitSlotRect(mid) || hitSlotRect(pts[0]) || hitSlotRect(pts[1]);
      const cur = hit ? slots[hit.row] : undefined;
      if (hit && hit.px && cur?.img) {
        dragStateRef.current = null;
        pinchStateRef.current = {
          row: hit.row,
          dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          z0: cur.z,
          ox0: cur.ox,
          oy0: cur.oy,
          w: hit.px.w,
          h: hit.px.h,
          X: hit.px.X,
          Y: hit.px.Y,
          midX: mid.x,
          midY: mid.y,
        };
      }
      return;
    }

    const hit = hitSlotRect(pt);
    if (hit && slots[hit.row]?.img && hit.px) {
      dragStateRef.current = { row: hit.row, x: pt.x, y: pt.y, w: hit.px.w, h: hit.px.h };
    }
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasPoint(e.currentTarget, e.clientX, e.clientY);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, pt);
    }

    const ps = pinchStateRef.current;
    if (ps && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const newDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const cur = slots[ps.row];
      if (cur?.img) {
        const nextZ = clamp(ps.z0 * (newDist / ps.dist), 1, 5);
        const ratio = nextZ / (ps.z0 || 1);
        const baseScale = Math.max(ps.w / cur.img.width, ps.h / cur.img.height);
        const dw = cur.img.width * baseScale * nextZ;
        const dh = cur.img.height * baseScale * nextZ;
        const mx = Math.max(0, (dw - ps.w) / 2);
        const my = Math.max(0, (dh - ps.h) / 2);
        const rawOx = ps.ox0 * ratio + ((ps.midX - (ps.X + ps.w / 2)) / ps.w) * (1 - ratio);
        const rawOy = ps.oy0 * ratio + ((ps.midY - (ps.Y + ps.h / 2)) / ps.h) * (1 - ratio);
        onUpdateSlotCrop(ps.row, {
          z: nextZ,
          ox: mx > 0 ? clamp(rawOx * ps.w, -mx, mx) / ps.w : 0,
          oy: my > 0 ? clamp(rawOy * ps.h, -my, my) / ps.h : 0,
        });
      }
      return;
    }

    const ds = dragStateRef.current;
    if (ds) {
      const cur = slots[ds.row];
      if (!cur) return;
      onUpdateSlotCrop(ds.row, {
        ox: cur.ox + (pt.x - ds.x) / ds.w,
        oy: cur.oy + (pt.y - ds.y) / ds.h,
      });
      ds.x = pt.x;
      ds.y = pt.y;
      return;
    }

    const hit = hitSlotRect(pt);
    const nextHover = hit && slots[hit.row]?.img ? hit.row : null;
    if (nextHover !== hoverSlotRow) {
      setHoverSlotRow(nextHover);
    }
  }

  function handleCanvasPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    dragStateRef.current = null;
  }

  function handleCanvasDoubleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const pt = getCanvasPoint(e.currentTarget, e.clientX, e.clientY);
    const hit = hitSlotRect(pt);
    if (hit && slots[hit.row]?.img) {
      onUpdateSlotCrop(hit.row, { z: 1, ox: 0, oy: 0 });
    }
  }

  async function triggerMidSnap(asNewCopy = false) {
    if (!canSave) return;
    setSnapAnimating(true);
    playShutterFx();
    setTimeout(() => setSnapAnimating(false), 550);
    await onSaveStrip(asNewCopy);
  }

  const frameFigure = activeFrame ? '1/1' : '0/1';
  const photosFigure = activeFrame ? `${filledCount}/${slots.length}` : '0/0';
  const photosComplete = Boolean(activeFrame && slots.length > 0 && filledCount === slots.length);

  return (
    <div className="pb-24 md:pb-0">
      {/* Content Area C: B (Floating Toolbar) | D (Content Sections) */}
      <div className="grid gap-5 lg:gap-6 md:grid-cols-[auto_minmax(0,1fr)] items-start">
        {/* B: FLOATING STICKY TOOLBAR (no grouped background) */}
        <aside
          className="hidden md:flex sticky top-20 self-start z-20"
          aria-label="Studio floating toolbar"
        >
          {/* Floating Toolbar Buttons (no outer grouped box/background) */}
          <div className="flex w-44 lg:w-48 flex-col gap-2.5">
            {/* L1 - Frame */}
            <button
              type="button"
              onClick={() => jumpToAnchor('frame')}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-left text-xs font-bold shadow-[0_4px_0_#0f2942] cursor-pointer ${
                activeAnchor === 'frame'
                  ? 'sponge-btn-yellow text-[#0f2942]'
                  : 'sponge-btn-ocean text-white'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Frame className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Frame</span>
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] font-extrabold shrink-0 ${
                  activeFrame
                    ? 'border-[#0f2942] bg-[#16a34a] text-white'
                    : activeAnchor === 'frame'
                    ? 'border-[#0f2942] bg-white text-[#0f2942]'
                    : 'border-white/30 bg-[#0f2942]/40 text-[#e0f2fe]'
                }`}
                aria-label={`${frameFigure} frame selected`}
              >
                {frameFigure}
              </span>
            </button>

            {/* L2 - Photos */}
            <button
              type="button"
              onClick={() => jumpToAnchor('photos')}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-left text-xs font-bold shadow-[0_4px_0_#0f2942] cursor-pointer ${
                activeAnchor === 'photos'
                  ? 'sponge-btn-yellow text-[#0f2942]'
                  : 'sponge-btn-ocean text-white'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Images className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Photos</span>
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] font-extrabold shrink-0 ${
                  photosComplete
                    ? 'border-[#0f2942] bg-[#16a34a] text-white'
                    : activeAnchor === 'photos'
                    ? 'border-[#0f2942] bg-white text-[#0f2942]'
                    : 'border-white/30 bg-[#0f2942]/40 text-[#fde047]'
                }`}
                aria-label={`${photosFigure} photos ready`}
              >
                {photosFigure}
              </span>
            </button>

            {/* P - Preview */}
            <button
              type="button"
              onClick={() => jumpToAnchor('preview')}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-left text-xs font-bold shadow-[0_4px_0_#0f2942] cursor-pointer ${
                activeAnchor === 'preview'
                  ? 'sponge-btn-yellow text-[#0f2942]'
                  : 'sponge-btn-ocean text-white'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Preview</span>
              </span>
            </button>

            {/* S - MIDSnap-it! (directly executes MIDSnap) */}
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void triggerMidSnap(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-3 py-3 font-sponge text-base tracking-wide text-[#0f2942] shadow-[0_4px_0_#0f2942] disabled:opacity-45 disabled:shadow-none cursor-pointer"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{editingUid ? (saving ? 'Saving...' : 'Update!') : 'MIDSnap-it!'}</span>
            </button>

            {editingUid && (
              <button
                type="button"
                disabled={!canSave}
                onClick={() => void triggerMidSnap(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-ocean px-3 py-2 text-xs font-bold text-white shadow-[0_3px_0_#0f2942] disabled:opacity-45 disabled:shadow-none cursor-pointer"
              >
                <span>Save Copy</span>
              </button>
            )}
          </div>
        </aside>

        {/* D: DYNAMIC CONTENT (Frame Step, Photos Step, Preview Section) */}
        <div className="min-w-0 space-y-6">
          {/* Studio Title Card (Bikini Bottom patterned banner) */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bikini-banner-bg px-6 py-4 text-white shadow-[0_5px_0_#0f2942]">
            <div>
              <h1 className="sponge-title text-3xl sm:text-4xl">PHOTOSTRIP STUDIO</h1>
              <p className="mt-0.5 text-sm font-semibold text-[#e0f2fe]">
                Select a frame · Upload photos · Preview
              </p>
            </div>

            {editingUid && (
              <div className="flex items-center gap-3 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-3.5 py-2 text-[#0f2942]">
                <span className="text-xs font-bold">
                  Editing <span className="font-mono-num">{stripCode}</span>
                </span>
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* SECTION 1 (L1): SELECT FRAME */}
          <section
            id="studio-frame"
            ref={step1Ref}
            className="scroll-mt-20 rounded-2xl border-2 border-[#0f2942] bg-white/95 p-5 shadow-[0_5px_0_#0f2942] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#bae6fd] pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0f2942]">
                  1. Select Frame
                </h2>
                {frames.length > 0 && (
                  <p className="text-xs font-semibold text-[#335573]">
                    Pick one of your uploaded SVG templates. Manage or upload templates in Frames.
                  </p>
                )}
              </div>
              {frames.length > 0 && (
                <button
                  type="button"
                  onClick={onGoFramesPage}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-3.5 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] whitespace-nowrap cursor-pointer"
                >
                  <FolderCog className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Manage Frames</span>
                </button>
              )}
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[#335573]">Tag:</span>
                <button
                  type="button"
                  onClick={() => setTagFilter('ALL')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    tagFilter === 'ALL'
                      ? 'sponge-btn-ocean text-white border border-[#0f2942]'
                      : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
                  }`}
                >
                  All
                </button>
                {tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTagFilter(t)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors ${
                      tagFilter === t
                        ? 'sponge-btn-yellow text-[#0f2942] border border-[#0f2942]'
                        : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}

            {frames.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-[#0891b2] bg-[#f0f9ff] p-6 text-center space-y-3">
                <p className="text-sm font-bold text-[#0f2942]">
                  No frames uploaded yet. Open Frames to upload your SVG strip template.
                </p>
                <button
                  type="button"
                  onClick={onGoFramesPage}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] cursor-pointer"
                >
                  <FolderCog className="h-4 w-4" aria-hidden="true" />
                  <span>Go to Frames</span>
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {visibleFrames.map((f) => {
                  const selected = activeFrame?.frameId === f.id;
                  const label = f.tag || f.name;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => void onSelectFrameById(f.id)}
                      className={`flex items-center gap-3 rounded-xl border-2 p-2.5 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#0891b2] bg-[#e0f2fe] ring-2 ring-[#facc15]'
                          : 'border-[#bae6fd] bg-[#f0f9ff]/60 hover:border-[#0891b2]'
                      }`}
                    >
                      <img
                        src={f.svgUrl}
                        alt={label}
                        className="h-16 w-12 rounded border border-[#0f2942]/20 bg-white object-contain p-0.5 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-bold text-[#0f2942] truncate">
                            {label}
                          </span>
                          {selected && (
                            <Check className="h-4 w-4 text-[#0891b2] shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-[#335573] truncate">
                          {f.slotCount} slots
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION 2 (L2): UPLOAD PHOTOS */}
          <section
            id="studio-photos"
            ref={step2Ref}
            className="scroll-mt-20 rounded-2xl border-2 border-[#0f2942] bg-white/95 p-5 shadow-[0_5px_0_#0f2942] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#bae6fd] pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0f2942]">
                  2. Upload Photos
                </h2>
                {activeFrame && (
                  <p className="text-xs font-semibold text-[#335573]">
                    Drag &amp; drop PNG/JPG files onto any row slot, snap with your camera, or reuse cached photos.
                  </p>
                )}
              </div>
              {activeFrame && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenWebcam(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-3.5 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Camera Booth</span>
                  </button>
                  {filledCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearAllSlots}
                      className="rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] whitespace-nowrap cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              )}
            </div>

            {!activeFrame ? (
              <p className="text-sm font-semibold text-[#335573]">
                Photo slots will appear here after you select an uploaded frame above.
              </p>
            ) : (
              <>
                {/* Slot Rows — Direct File Drag-and-Drop & Click Upload per Row */}
                <div className="space-y-2.5">
                  {slots.map((st, idx) => (
                    <div
                      key={idx}
                      draggable
                      onDragStart={() => setDragRowIdx(idx)}
                      onDragEnd={() => {
                        setDragRowIdx(null);
                        setFileDropRowIdx(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.types.includes('Files')) {
                          setFileDropRowIdx(idx);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setFileDropRowIdx((cur) => (cur === idx ? null : cur));
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setFileDropRowIdx(null);
                        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                          setDragRowIdx(null);
                          void handleRowFileDrop(idx, e.dataTransfer.files);
                          return;
                        }
                        if (dragRowIdx !== null && dragRowIdx !== idx) {
                          onSwapSlots(dragRowIdx, idx);
                        }
                        setDragRowIdx(null);
                      }}
                      className={`flex items-center gap-3 rounded-xl border-2 p-2.5 transition-colors ${
                        fileDropRowIdx === idx
                          ? 'border-[#0f2942] sponge-yellow-soft ring-2 ring-[#facc15]'
                          : 'border-[#bae6fd] bg-[#f0f9ff]/70'
                      }`}
                    >
                      <label className="relative h-18 w-22 shrink-0 overflow-hidden rounded-lg border-2 border-dashed border-[#0891b2] bg-white cursor-pointer flex flex-col items-center justify-center text-center px-1 hover:bg-[#f0f9ff]">
                        {st.url ? (
                          <img src={st.url} alt={`Slot ${idx + 1}`} className="h-full w-full object-cover" />
                        ) : (
                          <>
                            <span className="text-xs font-bold text-[#0891b2]">Slot {idx + 1}</span>
                            <span className="text-[10px] font-semibold text-[#335573]">Drop / Click</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void onSetSlotFile(idx, f);
                          }}
                        />
                      </label>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold text-[#0f2942]">
                          <span>Row {idx + 1}</span>
                          {st.img ? (
                            <span className="font-mono-num text-[#0891b2]">{st.z.toFixed(1)}×</span>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#335573]">
                              Drop image here or click slot
                            </span>
                          )}
                        </div>

                        {st.img && (
                          <input
                            type="range"
                            min={1}
                            max={5}
                            step={0.05}
                            value={st.z}
                            onChange={(e) => onUpdateSlotCrop(idx, { z: Number(e.target.value) })}
                            aria-label={`Zoom slot ${idx + 1}`}
                            className="w-full accent-[#0891b2] cursor-pointer"
                          />
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenWebcam(idx)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/25 bg-white px-2.5 py-1 text-xs font-bold text-[#0f2942] hover-sponge-yellow cursor-pointer"
                          >
                            <Camera className="h-3 w-3" aria-hidden="true" />
                            <span>{st.img ? 'Retake' : 'Camera'}</span>
                          </button>
                          {photos.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setReuseTargetSlot(reuseTargetSlot === idx ? null : idx)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/25 bg-white px-2.5 py-1 text-xs font-bold text-[#0891b2] hover:bg-[#e0f2fe] cursor-pointer"
                            >
                              <Images className="h-3 w-3" aria-hidden="true" />
                              <span>Reuse</span>
                            </button>
                          )}
                          {st.img && (
                            <>
                              <button
                                type="button"
                                onClick={() => onUpdateSlotCrop(idx, { z: 1, ox: 0, oy: 0 })}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/25 bg-white px-2.5 py-1 text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                <span>Reset</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onClearSlot(idx)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-2.5 py-1 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Remove</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onSwapSlots(idx, idx - 1)}
                          aria-label={`Move row ${idx + 1} up`}
                          className="rounded-lg border border-[#0f2942]/25 bg-white p-1 text-[#0f2942] hover:bg-[#e0f2fe] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === slots.length - 1}
                          onClick={() => onSwapSlots(idx, idx + 1)}
                          aria-label={`Move row ${idx + 1} down`}
                          className="rounded-lg border border-[#0f2942]/25 bg-white p-1 text-[#0f2942] hover:bg-[#e0f2fe] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Reusable Photo Cache Drawer */}
                {reuseTargetSlot !== null && photos.length > 0 && (
                  <div className="rounded-xl border-2 border-[#0891b2] bg-[#e0f2fe] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0f2942]">
                        Pick a cached photo for Row {reuseTargetSlot + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReuseTargetSlot(null)}
                        className="text-xs font-bold text-[#0369a1] hover:underline cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 max-h-40 overflow-y-auto">
                      {photos.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            const target = reuseTargetSlot;
                            setReuseTargetSlot(null);
                            void onReusePhotoInSlot(target, p);
                          }}
                          className="aspect-square overflow-hidden rounded-lg border-2 border-white bg-white hover:border-[#0f2942] cursor-pointer"
                          title={p.name}
                        >
                          <img src={p.url} alt={p.name} className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* SECTION 3 (P): LIVE PREVIEW */}
          <section
            id="studio-preview"
            ref={previewRef}
            className={`scroll-mt-20 overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white/95 shadow-[0_5px_0_#0f2942] ${
              snapAnimating ? 'animate-snap-bounce' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0f2942] bikini-banner-bg px-5 py-3 text-white">
              <h2 className="font-display text-lg font-bold text-[#fde047]">
                3. Strip Preview
              </h2>
              <span className="font-mono-num text-xs font-bold text-[#e0f2fe]">
                ID {stripCode}
              </span>
            </div>

            <div className="bg-[#e0f2fe]/85 p-5 flex flex-col items-center gap-3">
              <div className="relative flex flex-col items-center">
                {hoverSlotRow !== null && slots[hoverSlotRow]?.img && (
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-[#0f2942] sponge-btn-yellow px-2.5 py-0.5 font-mono-num text-[11px] font-extrabold text-[#0f2942] shadow-[0_2px_0_#0f2942]">
                    <span>Slot {hoverSlotRow + 1}</span>
                    <span>·</span>
                    <span>{slots[hoverSlotRow].z.toFixed(2)}×</span>
                  </div>
                )}
                <canvas
                  ref={canvasRef}
                  width={714}
                  height={1064}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  onPointerLeave={() => setHoverSlotRow(null)}
                  onDoubleClick={handleCanvasDoubleClick}
                  aria-label="Live photostrip preview canvas"
                  className={`w-full max-w-[260px] sm:max-w-[290px] h-auto rounded-xl border-2 border-[#0f2942] bg-white shadow-md touch-none ${
                    hoverSlotRow !== null ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                  }`}
                />
              </div>
              <p className="text-xs font-semibold text-[#335573] text-center">
                Hover over any photo and scroll (or pinch) to zoom just that photo · Drag to reposition · Double-click to reset.
              </p>
            </div>
          </section>
        </div>
      </div>

      {/* PHONE BOTTOM FIXED TOOLBAR (Bikini Bottom patterned background + individual buttons) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#0f2942] bikini-banner-bg px-2.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,41,66,0.35)]">
            <div className="grid grid-cols-4 gap-1.5">
              {/* L1 - Frame */}
              <button
                type="button"
                onClick={() => jumpToAnchor('frame')}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-[#0f2942] px-1.5 py-2 text-[11px] font-bold shadow-[0_3px_0_#0f2942] cursor-pointer ${
                  activeAnchor === 'frame'
                    ? 'sponge-btn-yellow text-[#0f2942]'
                    : 'sponge-btn-ocean text-white'
                }`}
              >
                <span
                  className={`absolute top-1 right-1 rounded px-1 font-mono-num text-[9px] font-extrabold leading-tight ${
                    activeFrame
                      ? 'bg-[#16a34a] text-white'
                      : activeAnchor === 'frame'
                      ? 'bg-white text-[#0f2942]'
                      : 'bg-[#0f2942]/60 text-[#e0f2fe]'
                  }`}
                >
                  {frameFigure}
                </span>
                <Frame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Frame</span>
              </button>

              {/* L2 - Photos */}
              <button
                type="button"
                onClick={() => jumpToAnchor('photos')}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-[#0f2942] px-1.5 py-2 text-[11px] font-bold shadow-[0_3px_0_#0f2942] cursor-pointer ${
                  activeAnchor === 'photos'
                    ? 'sponge-btn-yellow text-[#0f2942]'
                    : 'sponge-btn-ocean text-white'
                }`}
              >
                <span
                  className={`absolute top-1 right-1 rounded px-1 font-mono-num text-[9px] font-extrabold leading-tight ${
                    photosComplete
                      ? 'bg-[#16a34a] text-white'
                      : activeAnchor === 'photos'
                      ? 'bg-white text-[#0f2942]'
                      : 'bg-[#0f2942]/60 text-[#fde047]'
                  }`}
                >
                  {photosFigure}
                </span>
                <Images className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Photos</span>
              </button>

              {/* P - Preview */}
              <button
                type="button"
                onClick={() => jumpToAnchor('preview')}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-[#0f2942] px-1.5 py-2 text-[11px] font-bold shadow-[0_3px_0_#0f2942] cursor-pointer ${
                  activeAnchor === 'preview'
                    ? 'sponge-btn-yellow text-[#0f2942]'
                    : 'sponge-btn-ocean text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Preview</span>
              </button>

              {/* S - MIDSnap-it! */}
              <button
                type="button"
                disabled={!canSave}
                onClick={() => void triggerMidSnap(false)}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-1.5 py-2 font-sponge text-xs tracking-wide text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-45 disabled:shadow-none cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{editingUid ? 'Update!' : 'MIDSnap!'}</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Full-Screen Snapshot Flash Effect */}
      {snapAnimating && (
        <div
          className="animate-shutter pointer-events-none fixed inset-0 z-[100] bg-white"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
