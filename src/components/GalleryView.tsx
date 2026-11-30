import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Copy, Download, Edit3, ExternalLink, Eye, Printer, Search, Trash2, X } from 'lucide-react';
import { formatTimeAgo } from '../lib/api';
import { exportStripImage, parseSvgFrame } from '../lib/photostrip';
import type { StripItem, StudioSlot } from '../types';

interface GalleryViewProps {
  strips: StripItem[];
  isOnline: boolean;
  onOpenStrip: (strip: StripItem) => void;
  onEditStrip: (strip: StripItem) => void;
  onDuplicateStrip: (strip: StripItem) => Promise<void>;
  onDeleteStrip: (strip: StripItem) => Promise<void>;
  onGoStudio: () => void;
}

export function GalleryView({
  strips,
  isOnline,
  onOpenStrip,
  onEditStrip,
  onDuplicateStrip,
  onDeleteStrip,
  onGoStudio,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [previewStripId, setPreviewStripId] = useState<string | null>(null);
  const [fullPreviewUrl, setFullPreviewUrl] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);
  const renderedPreviewKeyRef = useRef<string | null>(null);

  const previewStrip = useMemo(
    () => (previewStripId ? strips.find((s) => s.id === previewStripId) || null : null),
    [previewStripId, strips]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return strips;
    return strips.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        s.frameName.toLowerCase().includes(q) ||
        s.frameTag.toLowerCase().includes(q)
    );
  }, [strips, query]);

  // Render crisp full-resolution preview when a strip preview is opened or edited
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bikini-banner-bg px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
        <div>
          <h1 className="sponge-title text-3xl sm:text-4xl">MIDSNAPPED STRIPS</h1>
          <p className="mt-1 text-sm font-semibold text-[#e0f2fe]">
            Saved photostrips ready to preview in full, edit again, print at 4×6 in, or share via QR.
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
              className="w-56 rounded-xl border-2 border-[#0f2942] bg-white py-2 pl-9 pr-3 text-xs font-bold text-[#0f2942] outline-none placeholder:text-[#64748b]"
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
          No photostrips match “{query}”.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s) => (
            <div
              key={s.id}
              className="flex gap-4 rounded-2xl border-2 border-[#0f2942] bg-white p-4 shadow-[0_4px_0_#0f2942] transition-transform hover:-translate-y-0.5"
            >
              <button
                type="button"
                onClick={() => setPreviewStripId(s.id)}
                className="shrink-0 overflow-hidden rounded-xl border-2 border-[#0891b2] bg-[#e0f2fe] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#facc15]"
                aria-label={`Preview ${s.code}`}
              >
                <img
                  src={s.thumbUrl}
                  alt={`Strip ${s.code}`}
                  className="h-36 w-24 object-cover"
                />
              </button>

              <div className="flex flex-1 min-w-0 flex-col justify-between">
                <div>
                  <h2
                    onClick={() => setPreviewStripId(s.id)}
                    className="font-mono-num font-display text-lg font-bold text-[#0f2942] truncate cursor-pointer hover:text-[#0891b2]"
                    title={s.code}
                  >
                    {s.code}
                  </h2>
                  {s.frameTag && (
                    <p className="text-xs font-bold text-[#0369a1] truncate">
                      {s.frameTag}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/30 bg-[#f0f9ff] px-2 py-0.5 text-[#0369a1]">
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>{s.dl} dl</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/30 bg-[#fefce8] px-2 py-0.5 text-[#0f2942]">
                      <Printer className="h-3 w-3" aria-hidden="true" />
                      <span>{s.pr} print</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/20 bg-white px-2 py-0.5 text-[#335573]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{formatTimeAgo(s.createdAt)}</span>
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewStripId(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942] bg-[#e0f2fe] px-2.5 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#bae6fd] cursor-pointer"
                  >
                    <Eye className="h-3 w-3 text-[#0891b2]" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditStrip(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStrip(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942] sponge-btn-yellow px-2.5 py-1.5 text-xs font-bold text-[#0f2942] cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDuplicateStrip(s)}
                    title="Duplicate strip"
                    aria-label={`Duplicate ${s.code}`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#bae6fd] bg-white px-2 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteStrip(s)}
                    title="Delete strip"
                    aria-label={`Delete ${s.code}`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-2 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full-Size Strip Image Preview Lightbox */}
      {previewStrip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0891b2]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Full preview of ${previewStrip.code}`}
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b-2 border-[#0f2942] sponge-btn-yellow px-5 py-3">
              <div className="min-w-0">
                <h2 className="font-mono-num font-display text-lg font-bold text-[#0f2942] truncate">
                  {previewStrip.code}
                </h2>
                {previewStrip.frameTag && (
                  <p className="text-xs font-bold text-[#0369a1] truncate">
                    {previewStrip.frameTag}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewStripId(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-[#0f2942] hover:bg-black/10 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#e0f2fe] p-5 flex flex-col items-center justify-center">
              <img
                src={fullPreviewUrl || previewStrip.thumbUrl}
                alt={`Full preview of ${previewStrip.code}`}
                className="max-h-[65vh] w-auto max-w-full rounded-xl border-2 border-[#0f2942] bg-white object-contain shadow-lg"
              />
              {renderingPreview && (
                <p className="mt-2 text-xs font-semibold text-[#0369a1]">
                  Rendering high-resolution strip preview...
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#bae6fd] bg-white px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  const s = previewStrip;
                  setPreviewStripId(null);
                  onEditStrip(s);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-[#f0f9ff] px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit in Studio</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = previewStrip;
                  setPreviewStripId(null);
                  onOpenStrip(s);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isOnline ? 'Download / Print / Share' : 'Download / Print'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
