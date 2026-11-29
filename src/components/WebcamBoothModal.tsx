import { useEffect, useRef, useState } from 'react';
import { Camera, FlipHorizontal2, Play, RotateCcw, X } from 'lucide-react';
import { playShutterFx, playTone } from '../lib/photostrip';

interface WebcamBoothModalProps {
  open: boolean;
  totalSlots: number;
  targetSlotIndex: number | null; // null = auto-shoot all empty slots (or from 0)
  onClose: () => void;
  onCapturedSlot: (slotIndex: number, blob: Blob) => Promise<void>;
}

export function WebcamBoothModal({
  open,
  totalSlots,
  targetSlotIndex,
  onClose,
  onCapturedSlot,
}: WebcamBoothModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mirrored, setMirrored] = useState(true);
  const [timerSec, setTimerSec] = useState<0 | 3 | 5>(3);
  const [running, setRunning] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [currentShot, setCurrentShot] = useState(0);
  const [shotsTarget, setShotsTarget] = useState(1);
  const [flash, setFlash] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const abortRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    abortRef.current = false;
    setCamError(null);
    setRunning(false);
    setCountdown(null);

    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 }, facingMode: 'user' }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setCamError('Camera access was blocked or no camera was detected. You can still upload photos from files.');
      });

    return () => {
      cancelled = true;
      abortRef.current = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  async function captureFrameBlob(): Promise<Blob | null> {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return null;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    if (mirrored) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
    c.width = c.height = 0;
    return blob;
  }

  async function runSequence() {
    if (running || camError) return;
    abortRef.current = false;
    setRunning(true);

    const indices =
      targetSlotIndex !== null
        ? [targetSlotIndex]
        : Array.from({ length: totalSlots }, (_, i) => i);

    setShotsTarget(indices.length);

    for (let k = 0; k < indices.length; k++) {
      if (abortRef.current) break;
      setCurrentShot(k + 1);
      if (timerSec > 0) {
        for (let s = timerSec; s >= 1; s--) {
          if (abortRef.current) break;
          setCountdown(s);
          playTone(540, 80, 'sine');
          await new Promise((r) => setTimeout(r, 950));
        }
      }
      if (abortRef.current) break;
      setCountdown(null);
      setFlash(true);
      playShutterFx();
      const blob = await captureFrameBlob();
      setTimeout(() => setFlash(false), 380);
      if (blob) {
        await onCapturedSlot(indices[k], blob);
      }
      if (k < indices.length - 1 && !abortRef.current) {
        await new Promise((r) => setTimeout(r, 700));
      }
    }

    setRunning(false);
    setCountdown(null);
    if (!abortRef.current) {
      onClose();
    }
  }

  function handleCancel() {
    abortRef.current = true;
    setRunning(false);
    setCountdown(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0891b2]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booth-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-[#0f2942] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2dcc5] sponge-btn-yellow px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-[#0f2942]" aria-hidden="true" />
            <h2 id="booth-title" className="font-display text-xl font-bold text-[#0f2942]">
              {targetSlotIndex !== null
                ? `Retake Photo Slot ${targetSlotIndex + 1}`
                : `Photobooth Session (${totalSlots} Photos)`}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close camera booth"
            className="rounded-lg p-1.5 text-[#0f2942] hover:bg-black/10 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-[#0f2942] bikini-banner-bg">
            {camError ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-white">
                <p className="rounded-xl border-2 border-[#0f2942] bg-white/95 px-4 py-3 text-sm font-bold text-[#0f2942] shadow-[0_3px_0_#0f2942]">
                  {camError}
                </p>
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
              />
            )}

            {countdown !== null && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0891b2]/30">
                <span className="font-display text-8xl font-bold text-[#facc15] drop-shadow-[0_4px_0_#0f2942] tabular-nums">
                  {countdown}
                </span>
                <span className="mt-2 text-sm font-bold text-white">
                  Photo {currentShot} of {shotsTarget}
                </span>
              </div>
            )}

            {flash && <div className="animate-shutter pointer-events-none absolute inset-0 bg-white" />}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#47627d]">Countdown:</span>
              {([0, 3, 5] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={running}
                  onClick={() => setTimerSec(sec)}
                  className={`rounded-lg border-2 border-[#0f2942] px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer shadow-[0_2px_0_#0f2942] ${
                    timerSec === sec
                      ? 'sponge-btn-ocean text-white'
                      : 'bg-[#f0f9ff] text-[#0f2942] hover:bg-[#e0f2fe]'
                  }`}
                >
                  {sec === 0 ? 'Instant' : `${sec}s`}
                </button>
              ))}
              <button
                type="button"
                disabled={running}
                onClick={() => setMirrored((m) => !m)}
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#0f2942] px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer shadow-[0_2px_0_#0f2942] ${
                  mirrored
                    ? 'sponge-btn-yellow text-[#0f2942]'
                    : 'bg-white text-[#0f2942] hover:bg-[#f0f9ff]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mirror</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-xl border-2 border-[#0f2942] bg-white px-4 py-2 text-sm font-bold text-[#0f2942] shadow-[0_2px_0_#0f2942] hover:bg-[#faf8f0] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={running || Boolean(camError)}
                onClick={runSequence}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0f2942] sponge-btn-ocean px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_#0f2942] disabled:opacity-50 disabled:shadow-none whitespace-nowrap shrink-0 cursor-pointer"
              >
                {running ? (
                  <>
                    <RotateCcw className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Capturing {currentShot}/{shotsTarget}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>{targetSlotIndex !== null ? 'Snap Photo' : 'Start Photobooth'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
