import { useMemo, useRef, useState } from 'react';
import { Check, Download, Pencil, Plus, Tag, Trash2, Upload } from 'lucide-react';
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
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>('ALL');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTag, setDraftTag] = useState('');
  const [busy, setBusy] = useState(false);

  const tags = useMemo(() => {
    const set = new Set<string>();
    frames.forEach((f) => {
      const label = (f.tag || f.name).trim();
      if (label) set.add(label);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [frames]);

  const filteredFrames = useMemo(() => {
    if (selectedTagFilter === 'ALL') return frames;
    if (selectedTagFilter === 'UNTAGGED') return frames.filter((f) => !f.tag.trim());
    return frames.filter((f) => (f.tag || f.name).trim() === selectedTagFilter);
  }, [frames, selectedTagFilter]);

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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bg-[#0284c7] px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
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
              placeholder="Frame tag (e.g. GAAP)"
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

      {/* Tag Filter Bar */}
      {frames.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-[#0f2942] bg-white/95 px-4 py-2.5">
          <span className="text-xs font-bold text-[#335573]">Filter by tag:</span>
          <button
            type="button"
            onClick={() => setSelectedTagFilter('ALL')}
            className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
              selectedTagFilter === 'ALL'
                ? 'bg-[#0284c7] text-white border border-[#0f2942]'
                : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
            }`}
          >
            All ({frames.length})
          </button>
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTagFilter(t)}
              className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                selectedTagFilter === t
                  ? 'sponge-btn-yellow text-[#0f2942] border border-[#0f2942]'
                  : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
              }`}
            >
              {t}
            </button>
          ))}
          {frames.some((f) => !f.tag.trim()) && tags.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedTagFilter('UNTAGGED')}
              className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                selectedTagFilter === 'UNTAGGED'
                  ? 'bg-[#0284c7] text-white border border-[#0f2942]'
                  : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
              }`}
            >
              Untagged
            </button>
          )}
        </div>
      )}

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
          {filteredFrames.map((f) => {
            const isActive = f.id === activeFrameId;
            const isEditing = editingId === f.id;
            return (
              <div
                key={f.id}
                className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-[0_4px_0_#0f2942] transition-transform hover:-translate-y-0.5 ${
                  isActive ? 'border-[#facc15] ring-2 ring-[#0f2942]' : 'border-[#0f2942]'
                }`}
              >
                <div className="relative flex aspect-[2/3] items-center justify-center bg-[#e0f2fe] p-4 border-b-2 border-[#0f2942]">
                  <img
                    src={f.svgUrl}
                    alt={f.tag || f.name}
                    className="h-full w-auto max-w-full rounded-md object-contain shadow-sm"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                  <div>
                    {isEditing ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={draftTag}
                          onChange={(e) => setDraftTag(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && void saveEdit(f.id)}
                          placeholder="Frame tag (e.g. GAAP)"
                          maxLength={40}
                          className="min-w-0 flex-1 rounded-lg border-2 border-[#0284c7] px-2.5 py-1 text-xs font-bold text-[#0f2942] outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void saveEdit(f.id)}
                          className="rounded-lg bg-[#0284c7] px-3 py-1 text-xs font-bold text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <>
                        <h2
                          className="font-display text-lg font-bold text-[#0f2942] truncate"
                          title={f.tag || f.name}
                        >
                          {f.tag || f.name}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#335573]">
                          <span>{f.slotCount} slots</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{formatBytes(f.bytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            {f.refCount > 0 ? `Used in ${f.refCount}` : 'Unused'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectFrame(f)}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] px-3 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        isActive
                          ? 'sponge-btn-yellow text-[#0f2942]'
                          : 'bg-[#0284c7] text-white hover:bg-[#0369a1]'
                      }`}
                    >
                      {isActive && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{isActive ? 'Selected in Studio' : 'Use in Studio'}</span>
                    </button>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(f.id);
                          setDraftTag(f.tag || f.name);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#bae6fd] bg-[#f0f9ff] px-2 py-1.5 text-xs font-bold text-[#0f2942] hover-sponge-yellow cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <a
                        href={f.svgUrl}
                        download={`${(f.tag || f.name).replace(/\s+/g, '-').toLowerCase()}.svg`}
                        className="inline-flex items-center justify-center rounded-lg border border-[#bae6fd] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#e0f2fe]"
                        title="Download SVG"
                        aria-label={`Download ${f.tag || f.name} SVG`}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void onDeleteFrame(f)}
                        title={
                          f.refCount > 0
                            ? `Referenced by ${f.refCount} strip(s)`
                            : 'Delete frame'
                        }
                        aria-label={`Delete ${f.tag || f.name}`}
                        className="inline-flex items-center justify-center rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-2.5 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
