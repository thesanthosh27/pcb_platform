'use client';
import { useState, useRef, useEffect, useCallback } from 'react';

interface CadPreviewInspectorProps {
  imageUrl?: string | null;
  alt: string;
  emptyLabel: string;
  defaultTheme?: 'light' | 'dark';
  variant?: 'symbol' | 'footprint';
  toolbarSlot?: React.ReactNode;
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
  toolbarSlot,
}: CadPreviewInspectorProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, originX: 0, originY: 0 });
  const [showGrid, setShowGrid] = useState(false);
  const [canvasTheme, setCanvasTheme] = useState<'light' | 'dark'>(defaultTheme);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [imageUrl]);

  useEffect(() => {
    setCanvasTheme(defaultTheme);
  }, [defaultTheme]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const clampZoom = (val: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));

  const handleZoomIn = () => setZoom((z) => clampZoom(z + ZOOM_STEP));
  const handleZoomOut = () =>
    setZoom((z) => {
      const next = clampZoom(z - ZOOM_STEP);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!imageUrl) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoom((prev) => {
        const next = clampZoom(prev + delta);
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      });
    },
    [imageUrl]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || !imageUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, originX: pan.x, originY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setPan({
      x: dragStartRef.current.originX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.originY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
    }
  };

  const isDark = canvasTheme === 'dark';
  const stageBg = isDark ? 'bg-primary text-[#B6B5AF]' : 'bg-surface-container text-on-surface-variant';

  const gridStyle = showGrid
    ? {
        backgroundImage: isDark
          ? 'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)'
          : 'linear-gradient(to right, rgba(20,20,19,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(20,20,19,0.06) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }
    : undefined;

  const renderControls = (isFullscreen: boolean) => (
    <div className={`flex items-center gap-3 ${isFullscreen ? 'text-white/80' : 'text-on-surface-variant'}`}>
      <div className="flex items-center gap-1.5 font-label text-[12px] tabular-nums">
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={!imageUrl || zoom <= MIN_ZOOM}
          aria-label="Zoom out"
          className={`w-6 h-6 inline-flex items-center justify-center disabled:opacity-30 transition-colors ${isFullscreen ? 'hover:text-white' : 'hover:text-on-surface'}`}
        >
          −
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={!imageUrl}
          title="Reset zoom"
          className={`min-w-[40px] text-center disabled:opacity-30 ${isFullscreen ? 'text-white' : 'text-on-surface'}`}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={!imageUrl || zoom >= MAX_ZOOM}
          aria-label="Zoom in"
          className={`w-6 h-6 inline-flex items-center justify-center disabled:opacity-30 transition-colors ${isFullscreen ? 'hover:text-white' : 'hover:text-on-surface'}`}
        >
          +
        </button>
      </div>

      <span className={`h-3.5 w-px ${isFullscreen ? 'bg-white/20' : 'bg-outline'}`} aria-hidden="true" />

      <button
        type="button"
        onClick={() => setShowGrid((g) => !g)}
        disabled={!imageUrl}
        aria-label="Toggle grid"
        title="Toggle grid"
        className={`w-7 h-7 inline-flex items-center justify-center disabled:opacity-30 transition-colors ${
          showGrid ? 'text-accent' : isFullscreen ? 'hover:text-white' : 'hover:text-on-surface'
        }`}
      >
        <svg className="w-[16px] h-[16px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
          <rect x="3" y="3" width="18" height="18" />
          <line x1="9" y1="3" x2="9" y2="21" />
          <line x1="15" y1="3" x2="15" y2="21" />
          <line x1="3" y1="9" x2="21" y2="9" />
          <line x1="3" y1="15" x2="21" y2="15" />
        </svg>
      </button>

      <button
        type="button"
        onClick={() => setCanvasTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        disabled={!imageUrl}
        aria-label="Toggle canvas polarity"
        title={isDark ? 'Switch to light canvas' : 'Switch to dark canvas'}
        className={`w-7 h-7 inline-flex items-center justify-center disabled:opacity-30 transition-colors ${isFullscreen ? 'hover:text-white' : 'hover:text-on-surface'}`}
      >
        <svg className="w-[16px] h-[16px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" />
        </svg>
      </button>

      {isFullscreen ? (
        <button
          type="button"
          onClick={() => setLightboxOpen(false)}
          className="text-[12px] font-medium px-2 text-white hover:text-accent transition-colors"
        >
          Close
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          disabled={!imageUrl}
          aria-label="Fullscreen"
          title="Fullscreen"
          className="w-7 h-7 inline-flex items-center justify-center hover:text-on-surface disabled:opacity-30 transition-colors"
        >
          <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
        </button>
      )}
    </div>
  );

  const renderViewport = (isFullscreen: boolean) => (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative overflow-hidden select-none flex items-center justify-center rounded-sm ${stageBg} ${
        isFullscreen ? 'w-full h-full min-h-[75vh]' : 'aspect-[4/3] w-full p-10 sm:p-14'
      } ${zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'}`}
      style={gridStyle}
    >
      {imageUrl ? (
        <div
          className="relative z-10 flex items-center justify-center w-full h-full"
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
              isFullscreen ? 'max-h-[72vh] max-w-[85vw]' : 'max-h-full max-w-full'
            } object-contain pointer-events-none ${
              !isDark && variant === 'symbol' ? 'mix-blend-multiply' : ''
            }`}
          />
        </div>
      ) : (
        <p className="text-[13px] relative z-10">{emptyLabel}</p>
      )}
    </div>
  );

  return (
    <div>
      {/* Clean single row uniting tabs slot & quiet CAD controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline">
        <div className="flex items-center gap-6">{toolbarSlot}</div>
        <div className="pb-2">{renderControls(false)}</div>
      </div>

      <div className="mt-4">{renderViewport(false)}</div>

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-[100] bg-primary/95 p-4 sm:p-8 flex flex-col justify-center items-center"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="w-full max-w-6xl h-[86vh] flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white text-[13px]">
              <span className="font-medium truncate">{alt}</span>
              <div className="flex items-center gap-6">
                <span className="text-white/60 hidden sm:inline text-[12px]">
                  Scroll to zoom · Drag to pan · Esc to close
                </span>
                {renderControls(true)}
              </div>
            </div>
            <div className="flex-1 min-h-0">{renderViewport(true)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
