'use client';
import { useState, useRef, useEffect, useCallback } from 'react';

interface CadPreviewInspectorProps {
  imageUrl?: string | null;
  alt: string;
  emptyLabel: string;
  defaultTheme?: 'light' | 'dark';
  variant?: 'symbol' | 'footprint';
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

export default function CadPreviewInspector({
  imageUrl,
  alt,
  emptyLabel,
  defaultTheme = 'light',
  variant = 'symbol',
}: CadPreviewInspectorProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, originX: 0, originY: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [canvasTheme, setCanvasTheme] = useState<'light' | 'dark'>(defaultTheme);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Reset pan/zoom when image changes (e.g. switching package variant)
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [imageUrl]);

  // Close lightbox on Escape key
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const clampZoom = (val: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));

  const handleZoomIn = () => {
    setZoom((z) => clampZoom(z + ZOOM_STEP));
  };

  const handleZoomOut = () => {
    setZoom((z) => {
      const next = clampZoom(z - ZOOM_STEP);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    if (!imageUrl) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((prev) => {
      const next = clampZoom(prev + delta);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, [imageUrl]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || !imageUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.originX + dx,
      y: dragStartRef.current.originY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
    }
  };

  const isDark = canvasTheme === 'dark';
  const bgClass = isDark
    ? 'bg-slate-950 text-slate-300'
    : variant === 'symbol'
    ? 'bg-[#fcfbf7] text-slate-500'
    : 'bg-slate-50 text-slate-500';

  const gridStyle = showGrid
    ? isDark
      ? {
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.22) 1px, transparent 0)',
          backgroundSize: '16px 16px',
        }
      : {
          backgroundImage:
            'linear-gradient(to right, rgba(100,116,139,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,116,139,0.09) 1px, transparent 1px)',
          backgroundSize: '16px 16px',
        }
    : undefined;

  const toolbarBtnClass = `px-2 py-1 rounded-md text-[11px] font-bold transition-colors border ${
    isDark
      ? 'bg-slate-900/85 hover:bg-slate-800 text-slate-200 border-slate-700/80'
      : 'bg-white/90 hover:bg-slate-100 text-slate-700 border-slate-200/90'
  }`;

  const renderViewport = (isFullscreen: boolean) => (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative overflow-hidden select-none flex items-center justify-center ${bgClass} ${
        isFullscreen ? 'w-full h-full min-h-[75vh] rounded-2xl border border-slate-700/50' : 'flex-1 min-h-[270px] p-4'
      } ${zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'}`}
      style={gridStyle}
    >
      {/* Top Floating CAD Toolbar */}
      {imageUrl && (
        <div
          className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-1.5 pointer-events-none"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1 pointer-events-auto">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_ZOOM}
              title="Zoom out"
              className={`${toolbarBtnClass} disabled:opacity-40`}
            >
              &minus;
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Reset zoom & pan"
              className={`${toolbarBtnClass} font-mono min-w-[44px] text-center`}
            >
              {zoom.toFixed(1)}x
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_ZOOM}
              title="Zoom in"
              className={`${toolbarBtnClass} disabled:opacity-40`}
            >
              +
            </button>
          </div>

          <div className="flex items-center gap-1 pointer-events-auto">
            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              title="Toggle CAD grid overlay"
              className={`${toolbarBtnClass} ${
                showGrid
                  ? isDark
                    ? 'ring-1 ring-blue-400/60 text-blue-300'
                    : 'ring-1 ring-blue-500/40 text-blue-700'
                  : 'opacity-70'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setCanvasTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title="Switch canvas contrast"
              className={toolbarBtnClass}
            >
              {isDark ? 'Light' : 'Dark'}
            </button>
            {isFullscreen ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                title="Exit fullscreen (Esc)"
                className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white border border-red-500 transition-colors"
              >
                Close
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                title="Open fullscreen inspector"
                className={toolbarBtnClass}
              >
                ⤢
              </button>
            )}
          </div>
        </div>
      )}

      {/* CAD Image */}
      {imageUrl ? (
        <div
          className="relative z-10 flex items-center justify-center w-full h-full pt-7 pb-2"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transition: isDragging ? 'none' : 'transform 140ms ease-out',
            transformOrigin: 'center center',
          }}
        >
          <img
            src={imageUrl}
            alt={alt}
            draggable={false}
            className={`${
              isFullscreen ? 'max-h-[68vh] max-w-[85vw]' : 'max-h-52 max-w-full'
            } object-contain pointer-events-none ${
              !isDark && variant === 'symbol' ? 'mix-blend-multiply' : ''
            }`}
          />
        </div>
      ) : (
        <p
          className={`font-medium text-sm relative z-10 ${
            isDark ? 'text-slate-500' : 'text-slate-400'
          }`}
        >
          {emptyLabel}
        </p>
      )}

      {/* Bottom Zoom Hint */}
      {imageUrl && (
        <div
          className={`absolute bottom-2 right-2.5 z-20 pointer-events-none text-[10px] font-mono px-1.5 py-0.5 rounded ${
            isDark
              ? 'bg-slate-900/75 text-slate-400'
              : 'bg-white/80 text-slate-500 border border-slate-200/70'
          }`}
        >
          {zoom > 1 ? 'Drag to pan · Wheel zoom' : 'Wheel to zoom (1x–4x)'}
        </div>
      )}
    </div>
  );

  return (
    <>
      {renderViewport(false)}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-sm p-4 sm:p-8 flex flex-col justify-center items-center animate-in fade-in duration-150"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="w-full max-w-6xl h-[86vh] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded bg-blue-600/80">
                  CAD Inspector
                </span>
                <p className="text-sm font-bold truncate">{alt}</p>
              </div>
              <span className="text-xs text-slate-400 hidden sm:inline">
                Scroll to zoom · Drag to pan · Press Esc to close
              </span>
            </div>
            <div className="flex-1 min-h-0">{renderViewport(true)}</div>
          </div>
        </div>
      )}
    </>
  );
}
