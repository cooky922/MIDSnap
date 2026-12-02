import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface ZoomableStripPreviewProps {
  src: string;
  alt: string;
  loading?: boolean;
  heightClassName?: string;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function ZoomableStripPreview({
  src,
  alt,
  loading = false,
  heightClassName = 'h-[58vh]',
}: ZoomableStripPreviewProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragOriginRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  const clampPan = useCallback((nextPan: { x: number; y: number }, targetZoom: number) => {
    if (targetZoom <= 1) return { x: 0, y: 0 };
    const vp = viewportRef.current;
    const im = imgRef.current;
    const baseW = im?.clientWidth || vp?.clientWidth || 320;
    const baseH = im?.clientHeight || vp?.clientHeight || 480;
    const maxX = Math.max(40, ((targetZoom - 1) * baseW) / 2 + 40);
    const maxY = Math.max(40, ((targetZoom - 1) * baseH) / 2 + 40);
    return {
      x: clamp(nextPan.x, -maxX, maxX),
      y: clamp(nextPan.y, -maxY, maxY),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const nextZoom = clamp(Math.round(nextZoomRaw * 100) / 100, MIN_ZOOM, MAX_ZOOM);
      const prevZoom = zoomRef.current;
      if (nextZoom === prevZoom) return;

      if (nextZoom <= 1) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }

      let nextPan = panRef.current;
      const vp = viewportRef.current;
      if (vp && clientX !== undefined && clientY !== undefined) {
        const rect = vp.getBoundingClientRect();
        const cx = clientX - rect.left - rect.width / 2;
        const cy = clientY - rect.top - rect.height / 2;
        const ratio = nextZoom / prevZoom;
        nextPan = {
          x: cx - (cx - panRef.current.x) * ratio,
          y: cy - (cy - panRef.current.y) * ratio,
        };
      } else {
        const ratio = nextZoom / prevZoom;
        nextPan = {
          x: panRef.current.x * ratio,
          y: panRef.current.y * ratio,
        };
      }
      setZoom(nextZoom);
      setPan(clampPan(nextPan, nextZoom));
    },
    [clampPan]
  );

  // Non-passive wheel listener for smooth cursor-anchored zooming without scrolling background
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyZoom(zoomRef.current * factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyZoom]);

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchStartRef.current = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        zoom: zoomRef.current,
      };
      dragOriginRef.current = null;
      setDragging(false);
    } else if (pointersRef.current.size === 1 && zoomRef.current > 1) {
      dragOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        px: panRef.current.x,
        py: panRef.current.y,
      };
      setDragging(true);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (pinchStartRef.current.dist > 8) {
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        applyZoom((pinchStartRef.current.zoom * dist) / pinchStartRef.current.dist, midX, midY);
      }
      return;
    }

    if (dragOriginRef.current && zoomRef.current > 1) {
      const dx = e.clientX - dragOriginRef.current.x;
      const dy = e.clientY - dragOriginRef.current.y;
      setPan(
        clampPan(
          { x: dragOriginRef.current.px + dx, y: dragOriginRef.current.py + dy },
          zoomRef.current
        )
      );
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragOriginRef.current = null;
      setDragging(false);
    }
  }

  function handleDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    if (zoomRef.current > 1.05) {
      resetView();
    } else {
      applyZoom(2, e.clientX, e.clientY);
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Zoom Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0f2942]/20 bg-white px-3 py-1.5">
        <span className="text-[11px] font-bold text-[#335573]">
          {zoom > 1 ? 'Drag to pan · Scroll to zoom' : 'Scroll, pinch, or double-click to zoom'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => applyZoom(zoom - 0.35)}
            aria-label="Zoom out strip preview"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#0f2942]/30 bg-[#f0f9ff] text-[#0f2942] hover:bg-[#bae6fd] disabled:opacity-40 cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="min-w-[3.2rem] text-center font-mono-num text-xs font-extrabold text-[#0f2942]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => applyZoom(zoom + 0.35)}
            aria-label="Zoom in strip preview"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#0f2942]/30 bg-[#f0f9ff] text-[#0f2942] hover:bg-[#bae6fd] disabled:opacity-40 cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
            onClick={resetView}
            aria-label="Reset preview zoom"
            className="inline-flex items-center gap-1 rounded-lg border border-[#0f2942]/30 bg-white px-2 py-1 text-[11px] font-bold text-[#0f2942] hover:bg-[#fefce8] disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Interactive Pan/Zoom Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`relative flex ${heightClassName} w-full select-none items-center justify-center overflow-hidden rounded-xl border-2 border-[#0f2942]/20 bg-[#e0f2fe] p-3 touch-none ${
          zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
          className="max-h-full w-auto max-w-full rounded-xl border-2 border-[#0f2942] bg-white object-contain shadow-lg transition-transform duration-75 ease-out will-change-transform"
        />

        {loading && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg border border-[#0f2942] bg-white/95 px-3 py-1 text-[11px] font-bold text-[#0369a1] shadow">
            Rendering high-resolution strip...
          </div>
        )}
      </div>
    </div>
  );
}
