import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileCode2,
  Images,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/api';
import type { FrameItem } from '../types';

interface FramesViewProps {
  frames: FrameItem[];
  activeFrameId: number | null;
  onSelectFrame: (frame: FrameItem) => void;
  onUploadFrame: (file: File, tag: string) => Promise<void>;
  onUpdateFrame: (id: number, patch: { name?: string; tag?: string }) => Promise<void>;
  onDeleteFrame: (frame: FrameItem) => Promise<void>;
}

export function FramesView({
  frames,
  activeFrameId,
  onSelectFrame,
  onUploadFrame,
  onUpdateFrame,
  onDeleteFrame,
}: FramesViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTag, setUploadTag] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTag, setDraftTag] = useState('');
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Close frame More menu on outside click or Escape
  useEffect(() => {
    if (openMenuId === null) return;
    function handlePointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-frame-menu-root="true"]')) return;
      setOpenMenuId(null);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      await onUploadFrame(file, uploadTag.trim());
      setUploadTag('');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(id: number) {
    const cleanTag = draftTag.trim();
    if (!cleanTag) return;
    await onUpdateFrame(id, { name: cleanTag, tag: cleanTag });
    setEditingId(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bikini-banner-bg px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
        <div>
          <h1 className="sponge-title text-3xl sm:text-4xl">FRAME TEMPLATES</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Tag
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#0369a1]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={uploadTag}
              onChange={(e) => setUploadTag(e.target.value)}
              placeholder="Frame name (e.g. GAAP)"
              maxLength={40}
              className="w-48 rounded-xl border-2 border-[#0f2942] bg-white py-2 pl-8 pr-3 text-xs font-bold text-[#0f2942] outline-none placeholder:text-[#64748b]"
            />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".svg,image/svg+xml"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Uploading...' : 'Upload SVG Frame'}</span>
          </button>
        </div>
      </div>

      {frames.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#0f2942] bg-white/95 p-12 text-center shadow-[0_5px_0_#0f2942]">
          <p className="font-display text-2xl font-bold text-[#0f2942]">
            No strip templates uploaded yet
          </p>
          <p className="mt-1.5 text-sm font-semibold text-[#335573]">
            Only your custom SVG frames appear here. Upload an SVG with solid #00FF00 photo windows to begin.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-5 py-2.5 text-sm font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Upload First Frame</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {frames.map((f) => {
            const isActive = f.id === activeFrameId;
            const isEditing = editingId === f.id;
            const menuOpen = openMenuId === f.id;
            const frameLabel = f.tag || f.name;
            return (
              <div
                key={f.id}
                className={`flex flex-col rounded-2xl border-2 bg-white shadow-[0_4px_0_#0f2942] transition-transform hover:-translate-y-0.5 ${
                  isActive ? 'border-[#facc15] ring-2 ring-[#0f2942]' : 'border-[#0f2942]'
                }`}
              >
                {/* Top Row Above Photo: Frame Name (left) + More Button (right) */}
                <div className="flex items-center justify-between gap-2 border-b-2 border-[#0f2942] bg-white px-4 py-3 rounded-t-2xl">
                  {isEditing ? (
                    <div className="flex flex-1 min-w-0 items-center gap-1.5">
                      <input
                        type="text"
                        value={draftTag}
                        onChange={(e) => setDraftTag(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveEdit(f.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        placeholder="Frame name"
                        maxLength={40}
                        className="min-w-0 flex-1 rounded-lg border-2 border-[#0284c7] px-2.5 py-1 text-xs font-bold text-[#0f2942] outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void saveEdit(f.id)}
                        className="rounded-lg border border-[#0f2942] sponge-btn-ocean px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="rounded-lg border border-[#0f2942]/25 bg-[#f8fafc] p-1 text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <h2
                        className="font-display text-base font-extrabold text-[#0f2942] truncate"
                        title={frameLabel}
                      >
                        {frameLabel}
                      </h2>

                      <div className="relative shrink-0" data-frame-menu-root="true">
                        <button
                          type="button"
                          onClick={() => setOpenMenuId((cur) => (cur === f.id ? null : f.id))}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-label={`More options for ${frameLabel}`}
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
                            aria-label={`Actions for ${frameLabel}`}
                            className="absolute right-0 top-full z-30 mt-1.5 w-40 rounded-xl border-2 border-[#0f2942] bg-white p-1.5 shadow-xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditingId(f.id);
                                setDraftTag(frameLabel);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <a
                              role="menuitem"
                              href={f.svgUrl}
                              download={`${frameLabel.replace(/\s+/g, '-').toLowerCase()}.svg`}
                              onClick={() => setOpenMenuId(null)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#0369a1]" aria-hidden="true" />
                              <span>Download</span>
                            </a>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onDeleteFrame(f);
                              }}
                              title={
                                f.refCount > 0
                                  ? `Referenced by ${f.refCount} strip(s)`
                                  : 'Remove frame'
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#be123c] hover:bg-[#fff1f2] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Frame Photo Preview */}
                <div className="relative flex aspect-[2/3] items-center justify-center bg-[#e0f2fe] p-4 border-b-2 border-[#0f2942]">
                  <img
                    src={f.svgUrl}
                    alt={frameLabel}
                    className="h-full w-auto max-w-full rounded-md object-contain shadow-sm"
                  />
                </div>

                {/* Per-Row Stats + Primary Select Button */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between rounded-lg border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-1.5 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5 text-[#335573]">
                        <Layers className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                        <span>Slots</span>
                      </span>
                      <span className="font-mono-num text-[#0f2942]">{f.slotCount} slots</span>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-[#bae6fd] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5 text-[#335573]">
                        <FileCode2 className="h-3.5 w-3.5 text-[#0284c7]" aria-hidden="true" />
                        <span>File Size</span>
                      </span>
                      <span className="font-mono-num text-[#0f2942]">{formatBytes(f.bytes)}</span>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-[#bae6fd] bg-[#fefce8]/70 px-2.5 py-1.5 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5 text-[#335573]">
                        <Images className="h-3.5 w-3.5 text-[#0891b2]" aria-hidden="true" />
                        <span>Usage</span>
                      </span>
                      <span className="font-mono-num text-[#0f2942]">
                        {f.refCount > 0 ? `Used in ${f.refCount}` : 'Unused'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectFrame(f)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] px-3 py-2 text-xs font-bold shadow-[0_3px_0_#0f2942] whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'sponge-btn-yellow text-[#0f2942]'
                        : 'sponge-btn-ocean text-white'
                    }`}
                  >
                    {isActive && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{isActive ? 'Selected in Studio' : 'Use in Studio'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
