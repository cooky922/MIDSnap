import { useMemo, useState } from 'react';
import { Camera, CheckCircle2, Download, Layers, Printer, Search, Trash2 } from 'lucide-react';
import { formatTimeAgo } from '../lib/api';
import type { LogItem } from '../types';

interface PhotoLogViewProps {
  log: LogItem[];
  onDeleteEntry: (id: number) => Promise<void>;
  onClearLog: () => Promise<void>;
}

export function PhotoLogView({ log, onDeleteEntry, onClearLog }: PhotoLogViewProps) {
  const [query, setQuery] = useState('');

  const totals = useMemo(() => {
    return {
      strips: log.length,
      downloads: log.reduce((s, r) => s + r.downloads, 0),
      prints: log.reduce((s, r) => s + r.prints, 0),
      requestedCopies: log.reduce((s, r) => s + (r.requestedCopies ?? 1), 0),
    };
  }, [log]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return log;
    return log.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.frameName.toLowerCase().includes(q) ||
        r.frameTag.toLowerCase().includes(q)
    );
  }, [log, query]);

  function exportCsv() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const header = 'strip_id,date_time,frame,tag,photos,downloads,copies_made,requested_copies,done';
    const rows = log.map((r) =>
      [
        esc(r.code),
        esc(new Date(r.ts).toLocaleString()),
        esc(r.frameName),
        esc(r.frameTag),
        r.photoCount,
        r.downloads,
        r.prints,
        r.requestedCopies ?? 1,
        r.done ? 'yes' : 'no',
      ].join(',')
    );
    const blob = new Blob(['\ufeff' + [header, ...rows].join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'midsnap-photo-log.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#0f2942] bikini-banner-bg px-6 py-5 text-white shadow-[0_5px_0_#0f2942]">
        <div>
          <h1 className="sponge-title text-3xl sm:text-4xl">PHOTO LOG</h1>
          <p className="mt-1 text-sm font-semibold text-[#e0f2fe]">
            Finished MIDSnapped photostrips ledger recording downloads and number of copies made.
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
              placeholder="Filter finished strips..."
              className="w-52 rounded-xl border-2 border-[#0f2942] bg-white py-2 pl-9 pr-3 text-xs font-bold text-[#0f2942] outline-none placeholder:text-[#64748b]"
            />
          </div>
          <button
            type="button"
            disabled={log.length === 0}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-yellow px-4 py-2 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-45 disabled:shadow-none whitespace-nowrap cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            disabled={log.length === 0}
            onClick={() => void onClearLog()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-[#fff1f2] px-4 py-2 text-xs font-bold text-[#be123c] shadow-[0_3px_0_#0f2942] hover:bg-[#ffe4e6] disabled:opacity-45 disabled:shadow-none whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear Log</span>
          </button>
        </div>
      </div>

      {/* Lively Bikini Bottom KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border-2 border-[#0f2942] sponge-btn-yellow p-5 shadow-[0_4px_0_#0f2942]">
          <div>
            <div className="text-xs font-extrabold text-[#0f2942]">Finished Photostrips</div>
            <div className="mt-1 font-sponge font-mono-num text-4xl text-[#0f2942]">
              {totals.strips}
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0f2942] bg-white text-[#0284c7]">
            <Camera className="h-6 w-6" aria-hidden="true" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border-2 border-[#0f2942] bg-white p-5 shadow-[0_4px_0_#0f2942]">
          <div>
            <div className="text-xs font-extrabold text-[#335573]">Total Downloads</div>
            <div className="mt-1 font-sponge font-mono-num text-4xl text-[#0284c7]">
              {totals.downloads}
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0f2942] bg-[#e0f2fe] text-[#0284c7]">
            <Download className="h-6 w-6" aria-hidden="true" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border-2 border-[#0f2942] bg-white p-5 shadow-[0_4px_0_#0f2942]">
          <div>
            <div className="text-xs font-extrabold text-[#335573]">Total Copies Made</div>
            <div className="mt-1 font-sponge font-mono-num text-4xl text-[#0f2942]">
              {totals.prints}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-bold text-[#0369a1]">
              {totals.requestedCopies} requested
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0f2942] sponge-yellow-soft text-[#0f2942]">
            <Printer className="h-6 w-6" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Redesigned Bikini Bottom Strip Ledger */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#0f2942] bg-white/95 p-12 text-center shadow-[0_5px_0_#0f2942]">
          <p className="font-display text-xl font-bold text-[#0f2942]">
            {log.length === 0
              ? 'No finished photostrips recorded yet'
              : `No entries match "${query}"`}
          </p>
          <p className="mt-1 text-sm font-semibold text-[#335573]">
            Every strip saved with MIDSnap-it! appears here automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white shadow-[0_5px_0_#0f2942]">
          {/* Desktop Ledger Header */}
          <div className="hidden md:grid md:grid-cols-[52px_72px_minmax(0,1.2fr)_minmax(0,0.9fr)_165px_210px_84px] items-center gap-4 border-b-2 border-[#0f2942] bikini-banner-bg px-5 py-3 text-xs font-bold text-[#fef08a]">
            <span>#</span>
            <span>Preview</span>
            <span>Strip</span>
            <span>Frame</span>
            <span>Captured</span>
            <span className="text-right">Copies &amp; Activity</span>
            <span className="text-right">Remove</span>
          </div>

          <div className="divide-y-2 divide-[#e0f2fe]">
            {filtered.map((entry, idx) => {
              const reqCopies = entry.requestedCopies ?? 1;
              return (
                <div
                  key={entry.id}
                  className="grid grid-cols-[64px_1fr] md:grid-cols-[52px_72px_minmax(0,1.2fr)_minmax(0,0.9fr)_165px_210px_84px] items-center gap-3 md:gap-4 px-4 py-3.5 odd:bg-white even:bg-[#f0f9ff]/65 hover:bg-[#fefce8] transition-colors"
                >
                  {/* Index (desktop) */}
                  <div className="hidden md:block font-mono-num text-sm font-bold text-[#0284c7]">
                    #{filtered.length - idx}
                  </div>

                  {/* Strip Thumbnail */}
                  <div className="row-span-2 md:row-span-1 flex justify-center">
                    <img
                      src={entry.thumbUrl}
                      alt={`Strip ${entry.code}`}
                      className="h-20 w-14 rounded-lg border-2 border-[#0f2942] object-cover shadow-sm transition-transform hover:scale-105 bg-[#e0f2fe]"
                    />
                  </div>

                  {/* Strip Info */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num font-display text-base font-bold text-[#0f2942] truncate">
                        {entry.code}
                      </span>
                      {entry.done && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#059669] bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#047857]">
                          <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Done</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#335573]">
                      <span className="font-mono-num">{entry.photoCount} photos</span>
                    </div>
                  </div>

                  {/* Frame + Tag */}
                  <div className="min-w-0 hidden md:block">
                    <div className="text-sm font-bold text-[#0f2942] truncate">{entry.frameName}</div>
                    {entry.frameTag && (
                      <div className="text-xs font-bold text-[#0284c7] truncate">
                        {entry.frameTag}
                      </div>
                    )}
                  </div>

                  {/* Timestamp */}
                  <div className="hidden md:block">
                    <div className="font-mono-num text-xs font-bold text-[#0f2942]">
                      {new Date(entry.ts).toLocaleDateString()}
                    </div>
                    <div className="font-mono-num text-xs font-semibold text-[#335573]">
                      {new Date(entry.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {formatTimeAgo(entry.ts)}
                    </div>
                  </div>

                  {/* Copies Made, Requested Copies & Download Activity */}
                  <div className="flex items-center justify-between md:justify-end gap-2 font-mono-num text-xs font-bold">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-[#0f2942]/20 bg-[#fefce8] px-2 py-0.5 text-[#0f2942]"
                        title="Copies made (printed)"
                      >
                        <Printer className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {entry.prints} {entry.prints === 1 ? 'copy' : 'copies'}
                        </span>
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-[#0f2942]/20 bg-[#f0f9ff] px-2 py-0.5 text-[#0369a1]"
                        title="Requested copies"
                      >
                        <Layers className="h-3 w-3" aria-hidden="true" />
                        <span>{reqCopies} req</span>
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-[#0f2942]/15 bg-white px-2 py-0.5 text-[#0284c7]"
                        title="Downloads"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>{entry.downloads}</span>
                      </span>
                    </div>

                    {/* Mobile inline delete */}
                    <button
                      type="button"
                      onClick={() => void onDeleteEntry(entry.id)}
                      aria-label={`Delete log entry ${entry.code}`}
                      className="md:hidden inline-flex items-center gap-1 rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-2.5 py-1 text-xs font-bold text-[#be123c] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Desktop Delete */}
                  <div className="hidden md:flex justify-end">
                    <button
                      type="button"
                      onClick={() => void onDeleteEntry(entry.id)}
                      aria-label={`Delete log entry ${entry.code}`}
                      className="inline-flex items-center justify-center rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
