import React, { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import getCroppedImg from '@/lib/cropImage';

interface ImageCropModalProps {
  imageSrc: string;
  onApply: (croppedFile: File) => void;
  onCancel: () => void;
  aspectRatio?: number;
}

interface PixelCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function removeWhiteBackgroundFromFile(file: File, tolerance = 32): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // Sample median border color to handle pure white or warm studio backdrops
    const samplesR: number[] = [];
    const samplesG: number[] = [];
    const samplesB: number[] = [];
    const step = Math.max(1, Math.floor(Math.min(w, h) / 48));
    const pushSample = (x: number, y: number) => {
      const idx = (y * w + x) * 4;
      samplesR.push(data[idx]);
      samplesG.push(data[idx + 1]);
      samplesB.push(data[idx + 2]);
    };
    for (let x = 0; x < w; x += step) {
      pushSample(x, 0);
      pushSample(x, h - 1);
    }
    for (let y = 0; y < h; y += step) {
      pushSample(0, y);
      pushSample(w - 1, y);
    }
    const median = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)] ?? 255;
    };
    const bgR = median(samplesR);
    const bgG = median(samplesG);
    const bgB = median(samplesB);

    // Only auto-remove bright, neutral backgrounds (never eat dark/colorful product edges)
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    const bgChroma = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
    if (bgLum < 185 || bgChroma > 24) {
      return file;
    }

    const hardDist = tolerance * 0.78;
    const softDist = tolerance * 1.25;

    const isNeutralBright = (r: number, g: number, b: number) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      return lum >= 185 && chroma <= 24;
    };

    const distToBg = (r: number, g: number, b: number) =>
      Math.hypot(r - bgR, g - bgG, b - bgB);

    // Edge-connected BFS flood fill from all 4 outer borders
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const enqueue = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (isNeutralBright(r, g, b) && distToBg(r, g, b) <= softDist) {
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
      enqueue(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const d = distToBg(r, g, b);

      if (d <= hardDist) {
        data[p + 3] = 0;
      } else {
        const t = Math.max(0, Math.min(1, (d - hardDist) / (softDist - hardDist)));
        data[p + 3] = Math.round(data[p + 3] * t);
      }

      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    ctx.putImageData(imageData, 0, 0);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!pngBlob) return file;

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'cropped-image';
    return new File([pngBlob], `${baseName}.png`, { type: 'image/png' });
  } catch (err) {
    console.warn('Background removal fallback to original crop:', err);
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function ImageCropModal({
  imageSrc,
  onApply,
  onCancel,
  aspectRatio = 1,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [removeBg, setRemoveBg] = useState(true);
  const [tolerance, setTolerance] = useState(32);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<PixelCrop | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: PixelCrop) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleApply = async () => {
    if (!croppedAreaPixels) return;
    setIsProcessing(true);
    try {
      const baseFile = await getCroppedImg(
        imageSrc,
        croppedAreaPixels,
        removeBg ? 'cropped-image.png' : 'cropped-image.jpeg'
      );
      if (baseFile) {
        const finalFile = removeBg
          ? await removeWhiteBackgroundFromFile(baseFile, tolerance)
          : baseFile;
        onApply(finalFile);
      }
    } catch (e) {
      console.error(e);
      alert('Error cropping image');
    }
    setIsProcessing(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-primary/80 p-4">
      <div className="bg-surface border border-outline rounded-sm w-full max-w-xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-outline flex justify-between items-center bg-surface relative z-10">
          <h3 className="font-title text-[16px] font-medium text-on-surface">Crop image</h3>
          <button
            type="button"
            onClick={onCancel}
            className="font-label text-[13px] text-on-surface-variant hover:text-on-surface transition-colors"
            aria-label="Close crop dialog"
          >
            Close
          </button>
        </div>

        <div className="relative w-full h-[380px] bg-primary">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={aspectRatio}
            onCropChange={setCrop}
            onCropComplete={onCropComplete}
            onZoomChange={setZoom}
          />
        </div>

        <div className="p-6 space-y-4 bg-surface relative z-10 border-t border-outline">
          <div className="flex flex-col gap-2">
            <label className="font-label text-[12px] text-on-surface-variant tabular-nums">
              Zoom: {Math.round(zoom * 100)}%
            </label>
            <input
              type="range"
              value={zoom}
              min={1}
              max={3}
              step={0.1}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full h-1 bg-outline appearance-none cursor-pointer accent-primary"
            />
          </div>

          <div className="pt-3 border-t border-outline flex flex-col gap-3">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={removeBg}
                onChange={(e) => setRemoveBg(e.target.checked)}
                className="w-4 h-4 rounded-sm border-outline-variant text-primary focus:ring-accent focus:ring-offset-0"
              />
              <span className="font-label text-[13px] font-medium text-on-surface">
                Remove white background (export transparent PNG)
              </span>
            </label>

            {removeBg && (
              <div className="flex items-center gap-3 pl-6">
                <span className="font-label text-[12px] text-on-surface-variant tabular-nums whitespace-nowrap">
                  Sensitivity: {tolerance}
                </span>
                <input
                  type="range"
                  value={tolerance}
                  min={16}
                  max={56}
                  step={2}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  className="flex-1 h-1 bg-outline appearance-none cursor-pointer accent-primary"
                />
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 bg-surface border border-outline hover:border-on-surface text-on-surface rounded-sm font-label text-[14px] font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={isProcessing}
              className="flex-1 py-2.5 bg-primary text-on-primary rounded-sm font-label text-[14px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {isProcessing ? 'Processing...' : 'Apply crop'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
