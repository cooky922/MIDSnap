import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Clock,
  Copy,
  Download,
  Mail,
  Paperclip,
  Printer,
  QrCode,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimeAgo } from '../lib/api';
import { drawQRToCanvas, exportStripImage, parseSvgFrame } from '../lib/photostrip';
import type { PrintSettings, ShareConfig, StripItem, StudioSlot } from '../types';

interface StripModalProps {
  strip: StripItem | null;
  shareConfig: ShareConfig;
  printSettings: PrintSettings;
  isOnline: boolean;
  onClose: () => void;
  onEdit: (strip: StripItem) => void;
  onDuplicate: (strip: StripItem) => Promise<void>;
  onDelete: (strip: StripItem) => Promise<void>;
  onLogEvent: (uid: string, kind: 'download' | 'print', copies?: number) => Promise<void>;
  onCreateShare: (uid: string, pngBlob: Blob) => Promise<{ url: string; expires: number }>;
  onDeleteShare: (uid: string) => Promise<void>;
  onSendEmail: (
    uid: string,
    to: string,
    message: string,
    imageBlob: Blob,
    ext: 'png' | 'jpg'
  ) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'bad' | 'work') => void;
}

function getDefaultEmailMessage(code: string) {
  return `Ahoy from Bikini Bottom! Attached is your MIDSnap photostrip (${code}). Thank you for snapping with us — hope these memories make a splash!`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode print image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not encode print image.'));
    reader.readAsDataURL(blob);
  });
}

export function StripModal({
  strip,
  shareConfig,
  printSettings,
  isOnline,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
  onLogEvent,
  onCreateShare,
  onDeleteShare,
  onSendEmail,
  onToast,
}: StripModalProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<'none' | 'print' | 'qr' | 'email'>('none');
  const [emailTo, setEmailTo] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copies, setCopies] = useState(printSettings.defaultCopies);
  const [copiedLink, setCopiedLink] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevStripIdRef = useRef<string | null>(null);
  const prevDefaultCopiesRef = useRef<number>(printSettings.defaultCopies);

  useEffect(() => {
    const nextId = strip?.id ?? null;
    if (nextId !== prevStripIdRef.current) {
      prevStripIdRef.current = nextId;
      if (strip) {
        setActivePanel('none');
        setEmailTo('');
        setEmailMessage(getDefaultEmailMessage(strip.code));
        setEmailError(null);
        setCopiedMsg(false);
        setCopies(printSettings.defaultCopies);
      }
    } else if (prevDefaultCopiesRef.current !== printSettings.defaultCopies) {
      setCopies(printSettings.defaultCopies);
    }
    prevDefaultCopiesRef.current = printSettings.defaultCopies;
  }, [strip, printSettings.defaultCopies]);

  useEffect(() => {
    if (!isOnline) {
      setActivePanel((cur) => (cur === 'qr' || cur === 'email' ? 'none' : cur));
    }
  }, [isOnline]);

  useEffect(() => {
    if (isOnline && activePanel === 'qr' && strip?.link && qrCanvasRef.current) {
      drawQRToCanvas(qrCanvasRef.current, strip.link);
    }
  }, [isOnline, activePanel, strip?.link]);

  if (!strip) return null;

  const liveLink =
    isOnline && strip.link && strip.linkExp && strip.linkExp > Date.now() ? strip.link : null;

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
    setActivePanel('none');
    setBusyAction('print');
    onToast('Preparing 4×6 print...', 'work');
    let built: Awaited<ReturnType<typeof renderFromStrip>> | null = null;
    try {
      built = await renderFromStrip();
      // 300 DPI (1200x1800) produces crisp 4x6 prints while ensuring Chromium print compositor rasterizes reliably
      const res = await exportStripImage(
        {
          frame: built.frame,
          slots: built.slots,
          filterPreset: strip!.filterPreset,
          caption: strip!.caption,
        },
        printSettings.imageForm,
        [300, 200]
      );
      if (!res) throw new Error('Could not prepare print image.');

      const dataUrl = await blobToDataUrl(res.blob);

      let styleEl = document.getElementById('midsnap-print-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'midsnap-print-style';
        document.head.append(styleEl);
      }
      const marginCss = printSettings.borderless ? '0' : '0.12in';
      styleEl.textContent = `@page{size:4in 6in;margin:0}@media print{#print-root .pg{width:4in;height:5.95in;padding:${marginCss};margin:0 auto;box-sizing:border-box;overflow:hidden;break-after:page;page-break-after:always}#print-root .pg:last-child{break-after:auto;page-break-after:auto}}`;

      const printRoot = document.getElementById('print-root');
      if (printRoot) {
        printRoot.innerHTML = '';
        for (let i = 0; i < copies; i++) {
          const pg = document.createElement('div');
          pg.className = 'pg';
          const im = new Image();
          im.src = dataUrl;
          im.alt = `Strip ${strip!.code}`;
          pg.append(im);
          printRoot.append(pg);
        }
        await Promise.all(
          Array.from(printRoot.querySelectorAll('img')).map(
            (img) =>
              new Promise<void>((resolve) => {
                const finish = async () => {
                  try {
                    if (typeof img.decode === 'function') await img.decode();
                  } catch {
                    // ignore decode failure
                  }
                  resolve();
                };
                if (img.complete) {
                  void finish();
                } else {
                  img.onload = () => void finish();
                  img.onerror = () => resolve();
                }
              })
          )
        );
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        let cleaned = false;
        const cleanupPrintDom = () => {
          if (cleaned) return;
          cleaned = true;
          window.removeEventListener('afterprint', cleanupPrintDom);
          printRoot.innerHTML = '';
        };
        window.addEventListener('afterprint', cleanupPrintDom);
        setTimeout(cleanupPrintDom, 300000);
        onToast('', 'ok');
        window.print();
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
    if (!isOnline) return;
    if (liveLink) {
      setActivePanel((cur) => (cur === 'qr' ? 'none' : 'qr'));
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
      setActivePanel('qr');
      onToast(`QR link ready (${shareConfig.hours}h TTL).`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create QR link.', 'bad');
    } finally {
      built?.slots.forEach((s) => s.img?.close());
      setBusyAction(null);
    }
  }

  async function handleSendEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnline || busyAction) return;
    const to = emailTo.trim();
    if (!to) {
      const msg = 'Please enter a recipient email address.';
      setEmailError(msg);
      onToast(msg, 'bad');
      return;
    }
    setEmailError(null);
    setBusyAction('email');
    onToast(`Preparing photostrip attachment for ${to}...`, 'work');
    let built: Awaited<ReturnType<typeof renderFromStrip>> | null = null;
    try {
      built = await renderFromStrip();
      const fmt = printSettings.imageForm;
      const dpiOrder = printSettings.quality === 'standard' ? [300, 200] : [600, 300];
      let res = await exportStripImage(
        {
          frame: built.frame,
          slots: built.slots,
          filterPreset: strip!.filterPreset,
          caption: strip!.caption,
        },
        fmt,
        dpiOrder
      );
      if (res && res.blob.size > 14 * 1024 * 1024) {
        res =
          (await exportStripImage(
            {
              frame: built.frame,
              slots: built.slots,
              filterPreset: strip!.filterPreset,
              caption: strip!.caption,
            },
            'jpg',
            [300, 200]
          )) || res;
      }
      if (!res) throw new Error('Could not render photostrip attachment.');
      const ext = res.blob.type === 'image/jpeg' ? 'jpg' : 'png';
      const msg = emailMessage.trim() || getDefaultEmailMessage(strip!.code);
      await onSendEmail(strip!.id, to, msg, res.blob, ext);
      setActivePanel('none');
      setEmailTo('');
      setEmailError(null);
      onToast(`Photostrip ${strip!.code} emailed to ${to}!`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send email.';
      setEmailError(msg);
      onToast(msg, 'bad');
    } finally {
      built?.slots.forEach((s) => s.img?.close());
      setBusyAction(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0891b2]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="strip-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border-2 border-[#0f2942] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-[#0f2942] sponge-btn-yellow px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="strip-modal-title"
              className="font-mono-num font-display text-xl font-bold text-[#0f2942] truncate"
            >
              {strip.code}
            </h2>
            {strip.frameTag && (
              <div className="text-xs font-bold text-[#0369a1] truncate">
                {strip.frameTag}
              </div>
            )}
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
              alt={`Strip ${strip.code}`}
              className="w-28 aspect-[2/3] rounded-lg border-2 border-[#0f2942] object-cover shrink-0 bg-[#f0f9ff]"
            />
            <div className="flex-1 min-w-0 space-y-3">
              {/* Boxed Strip Statistics */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2 rounded-xl border-2 border-[#0f2942]/20 bg-[#f0f9ff] px-2.5 py-2">
                  <Download className="h-4 w-4 shrink-0 text-[#0284c7]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono-num text-sm font-extrabold text-[#0f2942] leading-none">
                      {strip.dl}
                    </div>
                    <div className="text-[10px] font-bold text-[#335573]">Downloads</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border-2 border-[#0f2942]/20 bg-[#fefce8] px-2.5 py-2">
                  <Printer className="h-4 w-4 shrink-0 text-[#0f2942]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono-num text-sm font-extrabold text-[#0f2942] leading-none">
                      {strip.pr}
                    </div>
                    <div className="text-[10px] font-bold text-[#335573]">Prints</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border-2 border-[#0f2942]/20 bg-white px-2.5 py-2">
                  <Camera className="h-4 w-4 shrink-0 text-[#0891b2]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono-num text-sm font-extrabold text-[#0f2942] leading-none">
                      {strip.photoCount}
                    </div>
                    <div className="text-[10px] font-bold text-[#335573]">Photos</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border-2 border-[#0f2942]/20 bg-white px-2.5 py-2">
                  <Clock className="h-4 w-4 shrink-0 text-[#0891b2]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0f2942] truncate leading-tight">
                      {formatTimeAgo(strip.createdAt)}
                    </div>
                    <div className="text-[10px] font-bold text-[#335573]">Saved</div>
                  </div>
                </div>
              </div>

              {liveLink && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#059669]/40 bg-[#ecfdf5] px-2.5 py-1 text-xs font-bold text-[#047857]">
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>QR link active</span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(strip);
                  }}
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

          {/* Organized Export & Sharing Options */}
          <div className="space-y-3 rounded-xl border-2 border-[#0f2942]/15 bg-[#f8fafc] p-3">
            {/* Direct File Downloads */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleDownload('png')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-ocean px-3 py-2.5 text-xs font-bold text-white shadow-[0_3px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{busyAction === 'png' ? 'Rendering...' : 'Download PNG'}</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleDownload('jpg')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] bg-white px-3 py-2.5 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] hover:bg-[#f0f9ff] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{busyAction === 'jpg' ? 'Rendering...' : 'Download JPG'}</span>
              </button>
            </div>

            {/* Expandable Print & Share Options (Only 1 Panel Shown at a Time) */}
            <div className={`grid gap-2.5 ${isOnline ? 'grid-cols-3' : 'grid-cols-1'}`}>
              <button
                type="button"
                disabled={busyAction !== null}
                aria-expanded={activePanel === 'print'}
                onClick={() => setActivePanel((cur) => (cur === 'print' ? 'none' : 'print'))}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer ${
                  activePanel === 'print' ? 'sponge-btn-yellow' : 'bg-white hover:bg-[#fefce8]'
                }`}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Print 4×6</span>
              </button>

              {isOnline && (
                <>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    aria-expanded={activePanel === 'qr'}
                    onClick={() => void handleQr()}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer ${
                      activePanel === 'qr' ? 'sponge-btn-yellow' : 'bg-white hover:bg-[#fefce8]'
                    }`}
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    <span>{liveLink ? (activePanel === 'qr' ? 'Hide QR' : 'Show QR') : 'QR Share'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    aria-expanded={activePanel === 'email'}
                    onClick={() => setActivePanel((cur) => (cur === 'email' ? 'none' : 'email'))}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f2942] px-3 py-2.5 text-xs font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer ${
                      activePanel === 'email' ? 'sponge-btn-yellow' : 'bg-white hover:bg-[#fefce8]'
                    }`}
                  >
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    <span>Send Email</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Active Option Panel 1: Print Confirmation */}
          {activePanel === 'print' && (
            <div className="rounded-xl border-2 border-[#0f2942] bg-[#f0f9ff] p-4 space-y-3">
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
                  className="rounded-xl border-2 border-[#0f2942] sponge-btn-ocean px-4 py-2 text-xs font-bold text-white shadow-[0_2px_0_#0f2942] cursor-pointer"
                >
                  Open Print Dialog
                </button>
              </div>
            </div>
          )}

          {/* Active Option Panel 2: Send Photostrip via Email (Online Mode) */}
          {isOnline && activePanel === 'email' && (
            <form
              onSubmit={(e) => void handleSendEmailSubmit(e)}
              className="rounded-xl border-2 border-[#0f2942] bg-[#f0f9ff] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0f2942]">
                  <Mail className="h-4 w-4 text-[#0891b2]" aria-hidden="true" />
                  <span>Send Photostrip via Email</span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/20 bg-white px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#0369a1]">
                  <Paperclip className="h-3 w-3" aria-hidden="true" />
                  <span>midsnap-{strip.code}-4x6.{printSettings.imageForm}</span>
                </span>
              </div>

              {!shareConfig.emailReady && (
                <div className="rounded-lg border border-[#eab308] bg-[#fefce8] px-3 py-2 text-xs font-semibold text-[#713f12]">
                  Configure <code>SMTP_HOST</code>, <code>SMTP_USER</code>, and{' '}
                  <code>SMTP_PASS</code> (or <code>SMTP_URL</code>) in <code>.env</code> to deliver
                  emails with the attached photostrip directly from the server.
                </div>
              )}

              {emailError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border-2 border-[#e11d48] bg-[#fff1f2] px-3 py-2 text-xs font-bold text-[#9f1239]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e11d48]" aria-hidden="true" />
                  <span className="break-words">{emailError}</span>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#0f2942]">Recipient Email</span>
                <input
                  type="email"
                  required
                  value={emailTo}
                  onChange={(e) => {
                    setEmailTo(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="guest@example.com"
                  className="w-full rounded-xl border-2 border-[#0891b2] bg-white px-3 py-2 text-xs font-bold text-[#0f2942] outline-none placeholder:text-[#64748b] focus:border-[#0f2942]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0f2942]">Message</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(emailMessage);
                        setCopiedMsg(true);
                        setTimeout(() => setCopiedMsg(false), 1800);
                      } catch {
                        // ignore clipboard failure
                      }
                    }}
                    className="text-[11px] font-bold text-[#0369a1] hover:underline cursor-pointer"
                  >
                    {copiedMsg ? 'Copied!' : 'Copy Message'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#bae6fd] bg-white px-3 py-2 text-xs font-medium text-[#0f2942] outline-none focus:border-[#0891b2]"
                />
              </label>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={strip.thumbUrl}
                    alt={`Attachment preview ${strip.code}`}
                    className="h-10 w-7 rounded border border-[#0f2942] object-cover shrink-0 bg-white"
                  />
                  <span className="text-xs font-semibold text-[#335573] truncate">
                    Attaches full 4×6 photostrip ({strip.code})
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0f2942] sponge-btn-ocean px-4 py-2 text-xs font-bold text-white shadow-[0_2px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyAction === 'email' ? 'Sending...' : 'Send Photostrip'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Active Option Panel 3: QR Share Panel (Online Mode) */}
          {isOnline && activePanel === 'qr' && liveLink && (
            <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-[#0f2942] bg-[#faf8f0] p-4 text-center">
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
