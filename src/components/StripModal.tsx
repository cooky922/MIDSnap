import { useEffect, useRef, useState } from 'react';
import { Copy, Download, Pencil, Printer, QrCode, Share2, Trash2, X } from 'lucide-react';
import { formatTimeAgo } from '../lib/api';
import { drawQRToCanvas, exportStripImage, parseSvgFrame } from '../lib/photostrip';
import type { PrintSettings, ShareConfig, StripItem, StudioSlot } from '../types';

interface StripModalProps {
  strip: StripItem | null;
  shareConfig: ShareConfig;
  printSettings: PrintSettings;
  onClose: () => void;
  onEdit: (strip: StripItem) => void;
  onDuplicate: (strip: StripItem) => Promise<void>;
  onRename: (uid: string, title: string) => Promise<void>;
  onDelete: (strip: StripItem) => Promise<void>;
  onLogEvent: (uid: string, kind: 'download' | 'print', copies?: number) => Promise<void>;
  onCreateShare: (uid: string, pngBlob: Blob) => Promise<{ url: string; expires: number }>;
  onDeleteShare: (uid: string) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'bad' | 'work') => void;
}

export function StripModal({
  strip,
  shareConfig,
  printSettings,
  onClose,
  onEdit,
  onDuplicate,
  onRename,
  onDelete,
  onLogEvent,
  onCreateShare,
  onDeleteShare,
  onToast,
}: StripModalProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [printConfirmOpen, setPrintConfirmOpen] = useState(false);
  const [copies, setCopies] = useState(printSettings.defaultCopies);
  const [copiedLink, setCopiedLink] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (strip) {
      setTitleDraft(strip.title);
      setEditingTitle(false);
      setShowQr(Boolean(strip.link && strip.linkExp && strip.linkExp > Date.now()));
      setPrintConfirmOpen(false);
      setCopies(printSettings.defaultCopies);
    }
  }, [strip, printSettings.defaultCopies]);

  useEffect(() => {
    if (showQr && strip?.link && qrCanvasRef.current) {
      drawQRToCanvas(qrCanvasRef.current, strip.link);
    }
  }, [showQr, strip?.link]);

  if (!strip) return null;

  const liveLink = strip.link && strip.linkExp && strip.linkExp > Date.now() ? strip.link : null;

  async function renderFromStrip(): Promise<{
    frame: Awaited<ReturnType<typeof parseSvgFrame>>;
    slots: StudioSlot[];
  }> {
    if (!strip!.frameSvgUrl) throw new Error('Frame SVG is missing.');
    const svgRes = await fetch(strip!.frameSvgUrl);
    if (!svgRes.ok) throw new Error('Could not load frame SVG.');
    const svgBlob = await svgRes.blob();
    const frame = await parseSvgFrame(svgBlob, strip!.frameName, strip!.frameId, strip!.frameTag);

    const slots: StudioSlot[] = await Promise.all(
      strip!.slots.map(async (sl) => {
        if (!sl.photoUrl) {
          return { photoId: null, blob: null, url: null, img: null, z: sl.z, ox: sl.ox, oy: sl.oy };
        }
        const pRes = await fetch(sl.photoUrl);
        if (!pRes.ok) throw new Error('Could not load slot photo.');
        const blob = await pRes.blob();
        const img = await createImageBitmap(blob);
        return { photoId: sl.photoId, blob, url: sl.photoUrl, img, z: sl.z, ox: sl.ox, oy: sl.oy };
      })
    );

    return { frame, slots };
  }

  async function handleDownload(fmt: 'png' | 'jpg') {
    if (busyAction) return;
    setBusyAction(fmt);
    onToast(`Rendering 4×6 ${fmt.toUpperCase()}...`, 'work');
    let built: Awaited<ReturnType<typeof renderFromStrip>> | null = null;
    try {
      built = await renderFromStrip();
      const dpiOrder = printSettings.quality === 'standard' ? [300, 200] : [600, 300];
      const res = await exportStripImage(
        {
          frame: built.frame,
          slots: built.slots,
          filterPreset: strip!.filterPreset,
          caption: strip!.caption,
        },
        fmt,
        dpiOrder
      );
      if (!res) throw new Error('Canvas export failed.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.blob);
      a.download = `midsnap-${strip!.code}-4x6.${fmt}`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      await onLogEvent(strip!.id, 'download');
      onToast(`Downloaded ${res.w}×${res.h}px ${fmt.toUpperCase()} (${res.dpi} DPI).`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed.', 'bad');
    } finally {
      built?.slots.forEach((s) => s.img?.close());
      setBusyAction(null);
    }
  }

  async function handlePrint() {
    if (busyAction) return;
    setPrintConfirmOpen(false);
    setBusyAction('print');
    onToast('Preparing 4×6 print...', 'work');
    let built: Awaited<ReturnType<typeof renderFromStrip>> | null = null;
    try {
      built = await renderFromStrip();
      const dpiOrder = printSettings.quality === 'standard' ? [300, 200] : [600, 300];
      const res = await exportStripImage(
        {
          frame: built.frame,
          slots: built.slots,
          filterPreset: strip!.filterPreset,
          caption: strip!.caption,
        },
        printSettings.imageForm,
        dpiOrder
      );
      if (!res) throw new Error('Could not prepare print image.');

      let styleEl = document.getElementById('midsnap-print-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'midsnap-print-style';
        document.head.append(styleEl);
      }
      const marginCss = printSettings.borderless ? '0' : '0.12in';
      styleEl.textContent = `@page{size:4in 6in;margin:${marginCss}}@media print{#print-root .pg{width:4in;height:6in;padding:${marginCss};box-sizing:border-box;overflow:hidden;break-after:page}#print-root .pg:last-child{break-after:auto}}`;

      const printRoot = document.getElementById('print-root');
      if (printRoot) {
        printRoot.innerHTML = '';
        const url = URL.createObjectURL(res.blob);
        for (let i = 0; i < copies; i++) {
          const pg = document.createElement('div');
          pg.className = 'pg';
          const im = new Image();
          im.src = url;
          im.alt = strip!.title;
          pg.append(im);
          printRoot.append(pg);
        }
        await Promise.all(
          Array.from(printRoot.querySelectorAll('img')).map(
            (img) => new Promise((r) => { img.onload = img.onerror = r; })
          )
        );
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        onToast('', 'ok');
        window.print();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
      await onLogEvent(strip!.id, 'print', copies);
      onToast(`Logged ${copies} printed ${copies === 1 ? 'copy' : 'copies'}.`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Print failed.', 'bad');
    } finally {
      built?.slots.forEach((s) => s.img?.close());
      setBusyAction(null);
    }
  }

  async function handleQr() {
    if (liveLink) {
      setShowQr((v) => !v);
      return;
    }
    if (busyAction) return;
    setBusyAction('qr');
    onToast('Uploading strip for QR code...', 'work');
    let built: Awaited<ReturnType<typeof renderFromStrip>> | null = null;
    try {
      built = await renderFromStrip();
      let res = await exportStripImage(
        {
          frame: built.frame,
          slots: built.slots,
          filterPreset: strip!.filterPreset,
          caption: strip!.caption,
        },
        'png',
        [600, 300]
      );
      if (res && res.blob.size > shareConfig.max) {
        res = (await exportStripImage(
          {
            frame: built.frame,
            slots: built.slots,
            filterPreset: strip!.filterPreset,
            caption: strip!.caption,
          },
          'png',
          [300, 200]
        )) || res;
      }
      if (!res) throw new Error('Could not render PNG for upload.');
      await onCreateShare(strip!.id, res.blob);
      setShowQr(true);
      onToast(`QR link ready (${shareConfig.hours}h TTL).`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create QR link.', 'bad');
    } finally {
      built?.slots.forEach((s) => s.img?.close());
      setBusyAction(null);
    }
  }

  async function saveTitle() {
    const clean = titleDraft.trim();
    if (!clean) return;
    await onRename(strip!.id, clean);
    setEditingTitle(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f2942]/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="strip-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border-2 border-[#0f2942] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2dcc5] sponge-btn-yellow px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="strip-modal-title" className="font-display text-xl font-bold text-[#0f2942] truncate">
              {strip.title}
            </h2>
            <div className="font-mono-num text-xs font-bold text-[#0369a1]">
              ID {strip.code} · {strip.frameName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close strip dialog"
            className="rounded-lg p-1.5 text-[#0f2942] hover:bg-black/10 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex gap-4 items-start">
            <img
              src={strip.thumbUrl}
              alt={strip.title}
              className="w-28 aspect-[2/3] rounded-lg border-2 border-[#0f2942] object-cover shrink-0 bg-[#f0f9ff]"
            />
            <div className="flex-1 min-w-0 space-y-3">
              {editingTitle ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void saveTitle()}
                    className="flex-1 rounded-lg border border-[#0284c7] px-3 py-1.5 text-sm font-semibold text-[#0f2942] outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void saveTitle()}
                    className="rounded-lg bg-[#0284c7] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#47627d]">
                  <span>Saved {formatTimeAgo(strip.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{strip.photoCount} photos</span>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    className="inline-flex items-center gap-1 font-bold text-[#0284c7] hover:underline cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Rename</span>
                  </button>
                </div>
              )}

              <div className="font-mono-num text-xs font-bold text-[#0f2942]">
                <span>{strip.dl} downloads</span>
                <span className="mx-2 text-[#cbd5e1]">/</span>
                <span>{strip.pr} prints</span>
                {liveLink && (
                  <>
                    <span className="mx-2 text-[#cbd5e1]">/</span>
                    <span className="text-[#059669]">QR active</span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => { onClose(); onEdit(strip); }}
                  className="rounded-lg border border-[#e2dcc5] bg-[#faf8f0] px-3 py-1.5 text-xs font-bold text-[#0f2942] hover-sponge-yellow whitespace-nowrap cursor-pointer"
                >
                  Edit in Studio
                </button>
                <button
                  type="button"
                  onClick={() => void onDuplicate(strip)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e2dcc5] bg-white px-3 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] whitespace-nowrap cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDelete(strip)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>

          {/* Primary Export Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDownload('png')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-[#0284c7] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#0369a1] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{busyAction === 'png' ? 'Rendering...' : 'Download PNG'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDownload('jpg')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2dcc5] bg-white px-3 py-2.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{busyAction === 'jpg' ? 'Rendering...' : 'Download JPG'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setPrintConfirmOpen((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2dcc5] bg-white px-3 py-2.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Print 4×6</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleQr()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2dcc5] bg-white px-3 py-2.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>{liveLink ? (showQr ? 'Hide QR' : 'Show QR') : 'QR Share'}</span>
            </button>
          </div>

          {/* Print Confirmation Panel */}
          {printConfirmOpen && (
            <div className="rounded-xl border border-[#bae6fd] bg-[#f0f9ff] p-4 space-y-3">
              <div className="text-xs font-bold text-[#0f2942]">
                4 × 6 in {printSettings.borderless ? 'Borderless ' : ''}Print Reminder
              </div>
              <p className="text-xs text-[#47627d]">
                The print dialog sets 4×6 in {printSettings.borderless ? 'borderless ' : ''}margins
                automatically. Select{' '}
                <strong className="text-[#0f2942]">
                  Photo Paper -{' '}
                  {printSettings.paperType === 'matte'
                    ? 'Matte'
                    : printSettings.paperType === 'luster'
                    ? 'Luster'
                    : 'Glossy'}
                </strong>{' '}
                and{' '}
                <strong className="text-[#0f2942]">
                  {printSettings.quality === 'standard' ? 'Standard Quality' : 'High Quality'}
                </strong>{' '}
                in your printer window.
              </p>
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs font-bold text-[#0f2942]">
                  <span>Copies:</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={copies}
                    onChange={(e) => setCopies(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                    className="w-16 rounded-lg border border-[#0284c7] bg-white px-2 py-1 text-center font-mono-num text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handlePrint()}
                  className="rounded-lg border-2 border-[#0f2942] bg-[#0284c7] px-4 py-2 text-xs font-bold text-white hover:bg-[#0369a1] cursor-pointer"
                >
                  Open Print Dialog
                </button>
              </div>
            </div>
          )}

          {/* QR Share Panel */}
          {showQr && liveLink && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#0284c7] bg-[#faf8f0] p-4 text-center">
              <canvas
                ref={qrCanvasRef}
                className="h-48 w-48 rounded-lg border border-[#e2dcc5] bg-white"
              />
              <p className="text-xs font-semibold text-[#47627d]">
                Scan to download on phone · Expires in {shareConfig.hours}h
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(liveLink);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    } catch {
                      onToast('Could not copy link automatically.', 'bad');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2dcc5] bg-white px-3 py-1.5 text-xs font-bold text-[#0f2942] hover:bg-[#f0f9ff] cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteShare(strip.id)}
                  className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-1.5 text-xs font-bold text-[#be123c] hover:bg-[#ffe4e6] cursor-pointer"
                >
                  Revoke Online Link
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
