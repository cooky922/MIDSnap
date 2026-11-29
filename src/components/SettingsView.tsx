import { useState } from 'react';
import { Frame, HardDrive, Printer, Trash2 } from 'lucide-react';
import { formatBytes } from '../lib/api';
import type {
  CacheStats,
  DefaultFrameMode,
  FrameItem,
  PrintSettings,
  ShareConfig,
  StudioFramePrefs,
} from '../types';

interface SettingsViewProps {
  cache: CacheStats;
  shareConfig: ShareConfig;
  frames: FrameItem[];
  framePrefs: StudioFramePrefs;
  printSettings: PrintSettings;
  onChangeFramePrefs: (next: StudioFramePrefs) => void;
  onClearCache: (scope: 'photos' | 'frames' | 'all' | 'expired_links') => Promise<void>;
}

export function SettingsView({
  cache,
  shareConfig,
  frames,
  framePrefs,
  printSettings,
  onChangeFramePrefs,
  onClearCache,
}: SettingsViewProps) {
  const [busyScope, setBusyScope] = useState<string | null>(null);

  async function trigger(scope: 'photos' | 'frames' | 'all' | 'expired_links') {
    setBusyScope(scope);
    try {
      await onClearCache(scope);
    } finally {
      setBusyScope(null);
    }
  }

  const totalClearableBytes = cache.photos.unreferencedBytes + cache.frames.unreferencedBytes;
  const lastUsedFrame = frames.find((f) => f.id === framePrefs.lastUsedFrameId) || null;

  function setMode(mode: DefaultFrameMode) {
    const nextPinned =
      mode === 'pinned'
        ? framePrefs.pinnedFrameId ?? framePrefs.lastUsedFrameId ?? frames[0]?.id ?? null
        : framePrefs.pinnedFrameId;
    onChangeFramePrefs({
      ...framePrefs,
      mode,
      pinnedFrameId: nextPinned,
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border-2 border-[#0f2942] bg-[#0284c7] px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
        <h1 className="sponge-title text-3xl sm:text-4xl">SETTINGS</h1>
        <p className="mt-1 text-sm font-semibold text-[#e0f2fe]">
          Configure Studio default frames, review 4×6 print configurations, and safely clear unreferenced assets.
        </p>
      </div>

      {/* Studio Default Frame Behavior */}
      <section className="rounded-2xl border-2 border-[#0f2942] bg-white/95 p-6 shadow-[0_5px_0_#0f2942] space-y-4">
        <div className="flex items-center gap-2.5 border-b border-[#bae6fd] pb-3">
          <Frame className="h-5 w-5 text-[#0891b2]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#0f2942]">
              Studio Default Frame
            </h2>
            <p className="text-xs font-semibold text-[#335573]">
              Choose which frame is automatically loaded when opening Studio or after clicking MIDSnap-it!.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            {
              id: 'last_used' as DefaultFrameMode,
              title: 'Same frame used before',
              desc: 'Keep and remember your last used frame automatically after MIDSnap-it! and across reloads.',
            },
            {
              id: 'pinned' as DefaultFrameMode,
              title: 'Always use a specific frame',
              desc: 'Pin one uploaded template as the default Studio frame after snapping or on startup.',
            },
            {
              id: 'clear' as DefaultFrameMode,
              title: 'Clear frame after snap',
              desc: 'Reset the frame selection after each MIDSnap-it! so you pick fresh every time.',
            },
          ].map((opt) => {
            const active = framePrefs.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded-xl border-2 p-4 text-left transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                  active
                    ? 'border-[#0f2942] sponge-yellow-soft shadow-[0_3px_0_#0f2942]'
                    : 'border-[#bae6fd] bg-[#f0f9ff] hover:border-[#0891b2]'
                }`}
              >
                <div className="font-display text-sm font-bold text-[#0f2942]">{opt.title}</div>
                <p className="mt-1 text-xs font-medium text-[#335573]">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {framePrefs.mode === 'last_used' && (
          <div className="rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs font-semibold text-[#335573]">
            Current remembered frame:{' '}
            <strong className="text-[#0f2942]">
              {lastUsedFrame
                ? lastUsedFrame.tag || lastUsedFrame.name
                : 'None yet (select a frame in Studio)'}
            </strong>
          </div>
        )}

        {framePrefs.mode === 'pinned' && (
          <div className="rounded-xl border border-[#bae6fd] bg-[#f0f9ff] p-4 space-y-2">
            <label className="block text-xs font-bold text-[#0f2942]" htmlFor="pinned-frame-select">
              Pinned Default Frame
            </label>
            {frames.length === 0 ? (
              <p className="text-xs font-semibold text-[#335573]">
                No frames uploaded yet. Upload a frame in the Frames tab first.
              </p>
            ) : (
              <select
                id="pinned-frame-select"
                value={framePrefs.pinnedFrameId ?? ''}
                onChange={(e) =>
                  onChangeFramePrefs({
                    ...framePrefs,
                    pinnedFrameId: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full max-w-md rounded-xl border-2 border-[#0891b2] bg-white px-3 py-2 text-xs font-bold text-[#0f2942] outline-none"
              >
                {frames.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.tag || f.name} · {f.slotCount} slots
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </section>

      {/* Dedicated Print Configurations Card (Non-editable) */}
      <section className="rounded-2xl border-2 border-[#0f2942] bg-white/95 p-6 shadow-[0_5px_0_#0f2942] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#bae6fd] pb-3">
          <div className="flex items-center gap-2.5">
            <Printer className="h-5 w-5 text-[#0891b2]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#0f2942]">
                Print Configurations
              </h2>
              <p className="text-xs font-semibold text-[#335573]">
                Fixed 4 in × 6 in print details used when printing from MIDSnapped Strips.
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-[#0891b2]">
            {shareConfig.ready ? `QR Share: Active (${shareConfig.hours}h TTL)` : 'QR Share: Local mode'}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Paper size</span>
            <strong className="text-[#0f2942]">4 in × 6 in (North American)</strong>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Image form</span>
            <strong className="text-[#0f2942]">
              {printSettings.imageForm === 'jpg' ? 'JPG (Compact)' : 'PNG (Lossless)'}
            </strong>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Number of copies</span>
            <strong className="font-mono-num text-[#0f2942]">{printSettings.defaultCopies}</strong>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Paper type</span>
            <strong className="text-[#0f2942]">
              {printSettings.paperType === 'matte'
                ? 'Photo Paper - Matte'
                : printSettings.paperType === 'luster'
                ? 'Photo Paper - Luster'
                : 'Photo Paper - Glossy'}
            </strong>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Quality</span>
            <strong className="text-[#0f2942]">
              {printSettings.quality === 'standard' ? 'Standard (300 DPI)' : 'High (600 DPI)'}
            </strong>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#bae6fd] bg-[#f0f9ff] px-4 py-3 text-xs">
            <span className="font-bold text-[#335573]">Borderless Margin</span>
            <strong className="text-[#0f2942]">
              {printSettings.borderless ? 'Enabled (0 in)' : 'Standard (0.12 in)'}
            </strong>
          </div>
        </div>
      </section>

      {/* Unreferenced Cache Cleanup */}
      <section className="rounded-2xl border-2 border-[#0f2942] bg-white/95 p-6 shadow-[0_5px_0_#0f2942] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#bae6fd] pb-4">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-[#0891b2]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#0f2942]">
                Storage &amp; Asset Cache
              </h2>
              <p className="text-xs font-semibold text-[#335573]">
                Saved strips reference frames and photos so assets are reused. Unreferenced items can be purged anytime.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={
              (cache.photos.unreferenced === 0 &&
                cache.frames.unreferenced === 0 &&
                cache.shareLinks.expired === 0) ||
              busyScope !== null
            }
            onClick={() => void trigger('all')}
            className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] disabled:opacity-45 disabled:shadow-none whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear All Unreferenced ({formatBytes(totalClearableBytes)})</span>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border-2 border-[#bae6fd] bg-[#f0f9ff] p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-base font-bold text-[#0f2942]">Cached Photos</span>
              <span className="font-mono-num text-xs font-bold text-[#0891b2]">
                {formatBytes(cache.photos.totalBytes)}
              </span>
            </div>
            <div className="space-y-1 text-xs font-mono-num text-[#335573]">
              <div className="flex justify-between">
                <span>In active strips:</span>
                <span className="font-bold text-[#0f2942]">{cache.photos.referenced}</span>
              </div>
              <div className="flex justify-between">
                <span>Unreferenced (safe to clear):</span>
                <span className="font-bold text-[#0369a1]">
                  {cache.photos.unreferenced} ({formatBytes(cache.photos.unreferencedBytes)})
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={cache.photos.unreferenced === 0 || busyScope !== null}
              onClick={() => void trigger('photos')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0f2942] bg-white px-3 py-2 text-xs font-bold text-[#0f2942] hover-sponge-yellow disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Unreferenced Photos</span>
            </button>
          </div>

          <div className="rounded-xl border-2 border-[#bae6fd] bg-[#f0f9ff] p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-base font-bold text-[#0f2942]">Cached Frames</span>
              <span className="font-mono-num text-xs font-bold text-[#0891b2]">
                {formatBytes(cache.frames.totalBytes)}
              </span>
            </div>
            <div className="space-y-1 text-xs font-mono-num text-[#335573]">
              <div className="flex justify-between">
                <span>In active strips:</span>
                <span className="font-bold text-[#0f2942]">{cache.frames.referenced}</span>
              </div>
              <div className="flex justify-between">
                <span>Unreferenced (safe to clear):</span>
                <span className="font-bold text-[#0369a1]">
                  {cache.frames.unreferenced} ({formatBytes(cache.frames.unreferencedBytes)})
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={cache.frames.unreferenced === 0 || busyScope !== null}
              onClick={() => void trigger('frames')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0f2942] bg-white px-3 py-2 text-xs font-bold text-[#0f2942] hover-sponge-yellow disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Unreferenced Frames</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
