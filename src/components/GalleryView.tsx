import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Frame,
  Layers,
  LayoutGrid,
  List,
  Mail,
  Minus,
  MoreHorizontal,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimeAgo } from '../lib/api';
import { exportStripImage, parseSvgFrame } from '../lib/photostrip';
import type { StripItem, StudioSlot } from '../types';
import { ZoomableStripPreview } from './ZoomableStripPreview';

interface GalleryViewProps {
  strips: StripItem[];
  onOpenStrip: (strip: StripItem) => void;
  onEditStrip: (strip: StripItem) => void;
  onDuplicateStrip: (strip: StripItem) => Promise<void>;
  onDeleteStrip: (strip: StripItem) => Promise<void>;
  onUpdateStripMeta: (
    uid: string,
    patch: { done?: boolean; requestedCopies?: number }
  ) => Promise<void>;
  onGoStudio: () => void;
}

const VIEW_MODE_KEY = 'midsnap.stripsViewMode';

export function GalleryView({
  strips,
  onOpenStrip,
  onEditStrip,
  onDuplicateStrip,
  onDeleteStrip,
  onUpdateStripMeta,
  onGoStudio,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [openMenuUid, setOpenMenuUid] = useState<string | null>(null);
  const [modalMoreOpen, setModalMoreOpen] = useState(false);
  const [previewStripId, setPreviewStripId] = useState<string | null>(null);
  const [fullPreviewUrl, setFullPreviewUrl] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const renderedPreviewKeyRef = useRef<string | null>(null);

  const previewStrip = useMemo(
    () => (previewStripId ? strips.find((s) => s.id === previewStripId) || null : null),
    [previewStripId, strips]
  );

  const doneCount = useMemo(() => strips.filter((s) => s.done).length, [strips]);
  const pendingCount = strips.length - doneCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return strips.filter((s) => {
      if (statusFilter === 'done' && !s.done) return false;
      if (statusFilter === 'pending' && s.done) return false;
      if (!q) return true;
      return (
        s.code.toLowerCase().includes(q) ||
        s.frameName.toLowerCase().includes(q) ||
        s.frameTag.toLowerCase().includes(q)
      );
    });
  }, [strips, query, statusFilter]);

  function changeViewMode(next: 'grid' | 'list') {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      // ignore storage failure
    }
  }

  // Close open "More" dropdowns on outside pointerdown or Escape
  useEffect(() => {
    if (!openMenuUid && !modalMoreOpen) return;
    function handlePointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-strip-menu-root="true"]')) return;
      setOpenMenuUid(null);
      setModalMoreOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenuUid(null);
        setModalMoreOpen(false);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuUid, modalMoreOpen]);

  useEffect(() => {
    if (!previewStripId) {
      setModalMoreOpen(false);
    }
  }, [previewStripId]);

  // Render crisp full-resolution preview when a strip preview is opened or visually edited
  useEffect(() => {
    if (!previewStrip) {
      renderedPreviewKeyRef.current = null;
      setFullPreviewUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const renderKey = `${previewStrip.id}|${previewStrip.updatedAt}|${previewStrip.frameSvgUrl || ''}|${previewStrip.filterPreset}|${previewStrip.caption}`;
    if (renderedPreviewKeyRef.current === renderKey) {
      return;
    }
    renderedPreviewKeyRef.current = renderKey;

    let cancelled = false;
    let builtSlots: StudioSlot[] = [];
    setRenderingPreview(true);

    (async () => {
      try {
        if (!previewStrip.frameSvgUrl) return;
        const svgRes = await fetch(previewStrip.frameSvgUrl);
        if (!svgRes.ok) return;
        const svgBlob = await svgRes.blob();
        const frame = await parseSvgFrame(
          svgBlob,
          previewStrip.frameName,
          previewStrip.frameId,
          previewStrip.frameTag
        );
        builtSlots = await Promise.all(
          previewStrip.slots.map(async (sl) => {
            if (!sl.photoUrl) {
              return { photoId: null, blob: null, url: null, img: null, z: sl.z, ox: sl.ox, oy: sl.oy };
            }
            const pRes = await fetch(sl.photoUrl);
            if (!pRes.ok) {
              return { photoId: null, blob: null, url: null, img: null, z: sl.z, ox: sl.ox, oy: sl.oy };
            }
            const blob = await pRes.blob();
            const img = await createImageBitmap(blob);
            return { photoId: sl.photoId, blob, url: sl.photoUrl, img, z: sl.z, ox: sl.ox, oy: sl.oy };
          })
        );

        const res = await exportStripImage(
          {
            frame,
            slots: builtSlots,
            filterPreset: previewStrip.filterPreset,
            caption: previewStrip.caption,
          },
          'png',
          [300]
        );
        if (!cancelled && res) {
          const url = URL.createObjectURL(res.blob);
          setFullPreviewUrl((prev) => {
            if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
            return url;
          });
        }
      } catch {
        // fallback to thumbUrl already shown
      } finally {
        builtSlots.forEach((s) => s.img?.close());
        if (!cancelled) setRenderingPreview(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [previewStrip]);

  async function toggleDone(s: StripItem) {
    if (busyUid === s.id) return;
    setBusyUid(s.id);
    try {
      await onUpdateStripMeta(s.id, { done: !s.done });
    } finally {
      setBusyUid(null);
    }
  }

  async function adjustRequestedCopies(s: StripItem, nextCopies: number) {
    if (s.done) return;
    const clamped = Math.max(0, Math.min(99, Math.round(nextCopies)));
    if (clamped === s.requestedCopies || busyUid === s.id) return;
    setBusyUid(s.id);
    try {
      await onUpdateStripMeta(s.id, { requestedCopies: clamped });
    } finally {
      setBusyUid(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bikini-banner-bg px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
        <div>
          <h1 className="sponge-title text-3xl sm:text-4xl">MIDSNAPPED STRIPS</h1>
          <p className="mt-1 text-sm font-semibold text-[#e0f2fe]">
            Saved photostrips ready to inspect with zoom, track requested copies, mark as done, print, or share.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0369a1]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, frame, tag..."
              className="w-52 sm:w-56 rounded-xl border-2 border-[#0f2942] bg-white py-2 pl-9 pr-3 text-xs font-bold text-[#0f2942] outline-none placeholder:text-[#64748b]"
            />
          </div>
          <button
            type="button"
            onClick={onGoStudio}
            className="rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] whitespace-nowrap cursor-pointer"
          >
            New Strip
          </button>
        </div>
      </div>

      {/* Status Filter Bar + List/Grid View Toggle */}
      {strips.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#0f2942] bg-white/95 px-4 py-2.5 shadow-[0_3px_0_#0f2942]">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${strips.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'done', label: `Done (${doneCount})` },
              ] as const
            ).map((f) => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold cursor-pointer ${
                    active
                      ? 'border-[#0f2942] sponge-btn-yellow text-[#0f2942] shadow-[0_2px_0_#0f2942]'
                      : 'border-[#bae6fd] bg-[#f0f9ff] text-[#335573] hover:border-[#0891b2]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-[#335573]">
              Showing <strong className="text-[#0f2942]">{filtered.length}</strong> of {strips.length}
            </span>

            <div
              className="inline-flex items-center rounded-xl border-2 border-[#0f2942] bg-[#f0f9ff] p-0.5"
              role="group"
              aria-label="Strips layout view"
            >
              <button
                type="button"
                onClick={() => changeViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                title="Grid view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  viewMode === 'grid'
                    ? 'sponge-btn-yellow text-[#0f2942] shadow-sm'
                    : 'text-[#335573] hover:text-[#0f2942]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => changeViewMode('list')}
                aria-pressed={viewMode === 'list'}
                title="List view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  viewMode === 'list'
                    ? 'sponge-btn-yellow text-[#0f2942] shadow-sm'
                    : 'text-[#335573] hover:text-[#0f2942]'
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>List</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {strips.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#0f2942] bg-white/95 p-12 text-center shadow-[0_5px_0_#0f2942]">
          <p className="font-display text-2xl font-bold text-[#0f2942]">Nothing MIDSnapped yet</p>
          <p className="mt-1 text-sm font-semibold text-[#335573]">
            Create a photostrip in the Studio and press MIDSnap-it! to save it here.
          </p>
          <button
            type="button"
            onClick={onGoStudio}
            className="mt-4 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-5 py-2.5 text-sm font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] cursor-pointer"
          >
            Open Studio
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-[#0f2942] bg-white/95 p-8 text-center text-sm font-bold text-[#335573]">
          No photostrips match the current filter.
        </div>
      ) : (
        <div
          className={
            viewMode === 'list'
              ? 'flex flex-col gap-4'
              : 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3'
          }
        >
          {filtered.map((s) => {
            const emailCount = s.em ?? 0;
            const menuOpen = openMenuUid === s.id;
            const frameLabel = s.frameTag || s.frameName;
            return (
              <div
                key={s.id}
                className={`flex rounded-2xl border-2 p-4 shadow-[0_4px_0_#0f2942] transition-transform hover:-translate-y-0.5 ${
                  viewMode === 'list'
                    ? 'flex-col md:flex-row md:items-stretch gap-4'
                    : 'flex-col gap-3'
                } ${
                  s.done
                    ? 'border-[#059669] bg-[#f0fdf4]/95'
                    : 'border-[#0f2942] bg-white'
                }`}
              >
                {/* Top/Left Block: [X X] Thumbnail + [T T M / S S / P P / Prints / Downloads / Emails] */}
                <div className="flex flex-1 min-w-0 items-stretch gap-3.5">
                  {/* X: Strip Thumbnail */}
                  <button
                    type="button"
                    onClick={() => setPreviewStripId(s.id)}
                    className={`shrink-0 overflow-hidden rounded-xl border-2 border-[#0891b2] bg-[#e0f2fe] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#facc15] ${
                      viewMode === 'list' ? 'w-24 sm:w-28' : 'w-24 sm:w-28'
                    }`}
                    aria-label={`Preview ${s.code}`}
                  >
                    <img
                      src={s.thumbUrl}
                      alt={`Strip ${s.code}`}
                      className="h-full min-h-[156px] w-full object-cover"
                    />
                  </button>

                  {/* Info Stack: T+M, S, P, Prints, Downloads, Emails */}
                  <div className="flex flex-1 min-w-0 flex-col justify-between gap-1">
                    {/* Row 1: T (Strip ID) + M (Three-dot More button) */}
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        onClick={() => setPreviewStripId(s.id)}
                        className="font-mono-num font-display text-lg font-extrabold text-[#0f2942] truncate cursor-pointer hover:text-[#0891b2]"
                        title={s.code}
                      >
                        {s.code}
                      </h2>

                      <div className="relative shrink-0" data-strip-menu-root="true">
                        <button
                          type="button"
                          onClick={() => setOpenMenuUid((cur) => (cur === s.id ? null : s.id))}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-label={`More options for ${s.code}`}
                          title="More options"
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 cursor-pointer ${
                            menuOpen
                              ? 'border-[#0f2942] sponge-btn-yellow text-[#0f2942]'
                              : 'border-[#0f2942]/25 bg-[#f8fafc] text-[#0f2942] hover:border-[#0f2942] hover:bg-[#e0f2fe]'
                          }`}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            aria-label={`Actions for ${s.code}`}
                            className="absolute right-0 top-full z-30 mt-1.5 w-40 rounded-xl border-2 border-[#0f2942] bg-white p-1.5 shadow-xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuUid(null);
                                onEditStrip(s);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuUid(null);
                                void onDuplicateStrip(s);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5 text-[#0369a1]" aria-hidden="true" />
                              <span>Duplicate</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuUid(null);
                                void onDeleteStrip(s);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#be123c] hover:bg-[#fff1f2] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Row 2: S (Frame used) */}
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#0369a1] min-w-0">
                      <Frame className="h-3.5 w-3.5 shrink-0 text-[#0891b2]" aria-hidden="true" />
                      <span className="truncate" title={frameLabel}>
                        {frameLabel}
                      </span>
                    </div>

                    {/* Row 3: P (Time ago) */}
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#47627d]">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{formatTimeAgo(s.createdAt)}</span>
                    </div>

                    {/* Row 4: [N prints] */}
                    <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-lg border border-[#0f2942]/20 bg-[#fefce8] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#0f2942]">
                      <Printer className="h-3 w-3 shrink-0 text-[#0f2942]" aria-hidden="true" />
                      <span className="truncate">
                        {s.pr} {s.pr === 1 ? 'print' : 'prints'}
                      </span>
                    </div>

                    {/* Row 5: [N downloads] */}
                    <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-lg border border-[#0f2942]/20 bg-[#f0f9ff] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#0369a1]">
                      <Download className="h-3 w-3 shrink-0 text-[#0284c7]" aria-hidden="true" />
                      <span className="truncate">
                        {s.dl} {s.dl === 1 ? 'download' : 'downloads'}
                      </span>
                    </div>

                    {/* Row 6: [N emails] */}
                    <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-lg border border-[#0f2942]/20 bg-[#f8fafc] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#335573]">
                      <Mail className="h-3 w-3 shrink-0 text-[#0891b2]" aria-hidden="true" />
                      <span className="truncate">
                        {emailCount} {emailCount === 1 ? 'email' : 'emails'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Dashed Divider + Action Rows: [Preview] [Print & Export], R ([-] [+] nu), D (Mark Done) */}
                <div
                  className={`flex flex-col justify-center gap-2 border-dashed border-[#0f2942]/25 ${
                    viewMode === 'list'
                      ? 'border-t pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4 md:w-72 shrink-0'
                      : 'border-t pt-2.5'
                  }`}
                >
                  {/* [Preview] [Print & Export] */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewStripId(s.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-[#e0f2fe] px-2.5 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] hover:bg-[#bae6fd] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenStrip(s)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-2.5 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Print &amp; Export</span>
                    </button>
                  </div>

                  {/* R R: Requested Copies in exact layout [-] [+] nu (locked once marked done) */}
                  <div
                    title={s.done ? 'Unmark Done to edit requested copies' : undefined}
                    className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-1.5 ${
                      s.done
                        ? 'border-[#cbd5e1] bg-[#f8fafc] opacity-75'
                        : 'border-[#bae6fd] bg-[#f0f9ff]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#335573]">
                      <Layers className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                      <span>Requested Copies</span>
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={s.done || s.requestedCopies <= 0 || busyUid === s.id}
                        onClick={() => void adjustRequestedCopies(s, s.requestedCopies - 1)}
                        aria-label={`Decrease requested copies for ${s.code}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#0f2942]/30 bg-white text-[#0f2942] hover:bg-[#fefce8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={s.done || s.requestedCopies >= 99 || busyUid === s.id}
                        onClick={() => void adjustRequestedCopies(s, s.requestedCopies + 1)}
                        aria-label={`Increase requested copies for ${s.code}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#0f2942]/30 bg-white text-[#0f2942] hover:bg-[#fefce8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="ml-0.5 min-w-[1.75rem] rounded-md border border-[#0891b2]/40 bg-white px-1.5 py-0.5 text-center font-mono-num text-xs font-extrabold text-[#0f2942]">
                        {s.requestedCopies}
                      </span>
                    </div>
                  </div>

                  {/* D D: Full-width Mark Done button */}
                  <button
                    type="button"
                    disabled={busyUid === s.id}
                    onClick={() => void toggleDone(s)}
                    aria-pressed={s.done}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-50 ${
                      s.done
                        ? 'border-[#059669] bg-[#dcfce7] text-[#047857]'
                        : 'border-[#0f2942] bg-[#f8fafc] text-[#0f2942] hover:border-[#059669] hover:bg-[#ecfdf5] hover:text-[#047857]'
                    }`}
                  >
                    {s.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{s.done ? 'Done' : 'Mark Done'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Size Zoomable Strip Image Preview Lightbox */}
      {previewStrip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0891b2]/55 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Full preview of ${previewStrip.code}`}
          >
            <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white shadow-2xl">
              {/* Header: Title [bold] ... [more button] [X] + frame tag below */}
              <div className="border-b-2 border-[#0f2942] sponge-btn-yellow px-5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-mono-num font-display text-xl font-extrabold text-[#0f2942] truncate">
                    {previewStrip.code}
                  </h2>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="relative" data-strip-menu-root="true">
                      <button
                        type="button"
                        onClick={() => setModalMoreOpen((v) => !v)}
                        aria-haspopup="menu"
                        aria-expanded={modalMoreOpen}
                        aria-label="More strip options"
                        title="More options"
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border-2 cursor-pointer ${
                          modalMoreOpen
                            ? 'border-[#0f2942] bg-white text-[#0f2942]'
                            : 'border-[#0f2942]/35 bg-white/80 text-[#0f2942] hover:bg-white'
                        }`}
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      </button>

                      {modalMoreOpen && (
                        <div
                          role="menu"
                          aria-label="Preview strip actions"
                          className="absolute right-0 top-full z-40 mt-1.5 w-44 rounded-xl border-2 border-[#0f2942] bg-white p-1.5 shadow-xl"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              const s = previewStrip;
                              setModalMoreOpen(false);
                              setPreviewStripId(null);
                              onEditStrip(s);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                            <span>Edit in Studio</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              const s = previewStrip;
                              setModalMoreOpen(false);
                              void onDuplicateStrip(s);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5 text-[#0369a1]" aria-hidden="true" />
                            <span>Duplicate</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              const s = previewStrip;
                              setModalMoreOpen(false);
                              void onDeleteStrip(s);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#be123c] hover:bg-[#fff1f2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPreviewStripId(null)}
                      aria-label="Close preview"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#0f2942]/35 bg-white/80 text-[#0f2942] hover:bg-white cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {previewStrip.frameTag && (
                  <p className="mt-0.5 text-xs font-bold text-[#0369a1] truncate">
                    {previewStrip.frameTag}
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto bg-[#f0f9ff] p-4">
                <ZoomableStripPreview
                  key={previewStrip.id}
                  src={fullPreviewUrl || previewStrip.thumbUrl}
                  alt={`Full preview of ${previewStrip.code}`}
                  loading={renderingPreview}
                  heightClassName="h-[56vh]"
                />
              </div>

              <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto whitespace-nowrap border-t-2 border-[#bae6fd] bg-white px-4 py-2.5">
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const s = previewStrip;
                      setPreviewStripId(null);
                      onOpenStrip(s);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-3 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Print &amp; Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const s = previewStrip;
                      setPreviewStripId(null);
                      onEditStrip(s);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-[#f0f9ff] px-3 py-1.5 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Edit in Studio</span>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div
                    title={previewStrip.done ? 'Unmark Done to edit requested copies' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-2 py-1 ${
                      previewStrip.done
                        ? 'border-[#cbd5e1] bg-[#f8fafc] opacity-75'
                        : 'border-[#bae6fd] bg-[#f0f9ff]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-[#335573]">Requested Copies:</span>
                    <button
                      type="button"
                      disabled={
                        previewStrip.done ||
                        previewStrip.requestedCopies <= 0 ||
                        busyUid === previewStrip.id
                      }
                      onClick={() =>
                        void adjustRequestedCopies(previewStrip, previewStrip.requestedCopies - 1)
                      }
                      aria-label="Decrease requested copies"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#0f2942]/30 bg-white text-[#0f2942] hover:bg-[#fefce8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        previewStrip.done ||
                        previewStrip.requestedCopies >= 99 ||
                        busyUid === previewStrip.id
                      }
                      onClick={() =>
                        void adjustRequestedCopies(previewStrip, previewStrip.requestedCopies + 1)
                      }
                      aria-label="Increase requested copies"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#0f2942]/30 bg-white text-[#0f2942] hover:bg-[#fefce8] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <span className="ml-0.5 min-w-[1.5rem] rounded-md border border-[#0891b2]/40 bg-white px-1.5 py-0.5 text-center font-mono-num text-xs font-extrabold text-[#0f2942]">
                      {previewStrip.requestedCopies}
                    </span>
                  </div>

                  <span className="h-6 w-px bg-[#bae6fd]" aria-hidden="true" />

                  <button
                    type="button"
                    disabled={busyUid === previewStrip.id}
                    onClick={() => void toggleDone(previewStrip)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      previewStrip.done
                        ? 'border-[#059669] bg-[#dcfce7] text-[#047857]'
                        : 'border-[#0f2942] bg-[#f8fafc] text-[#0f2942] hover:bg-[#ecfdf5]'
                    }`}
                  >
                    {previewStrip.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{previewStrip.done ? 'Done' : 'Mark Done'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
