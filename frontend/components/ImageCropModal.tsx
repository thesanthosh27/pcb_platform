import React, { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import getCroppedImg from '@/lib/cropImage';
import {
  processCadPreviewImageAuto,
  removeWhiteBackgroundAuto,
} from '@/lib/autoImageProcessor';

interface ImageCropModalProps {
  imageSrc: string;
  onApply: (croppedFile: File) => void;
  onCancel: () => void;
  aspectRatio?: number;
  mode?: 'photo' | 'symbol' | 'footprint';
  initialKeepOriginalBg?: boolean;
}

interface PixelCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export default function ImageCropModal({
  imageSrc,
  onApply,
  onCancel,
  aspectRatio = 1,
  mode = 'photo',
  initialKeepOriginalBg = false,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [removeBg, setRemoveBg] = useState(!initialKeepOriginalBg);
  const [tolerance, setTolerance] = useState(32);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<PixelCrop | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const onCropComplete = useCallback((_croppedArea: unknown, areaPixels: PixelCrop) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const handleApply = async () => {
    if (!croppedAreaPixels) return;
    setIsProcessing(true);
    try {
      const baseName =
        mode === 'symbol'
          ? 'symbol-preview.png'
          : mode === 'footprint'
          ? 'footprint-preview.png'
          : removeBg
          ? 'component-photo.png'
          : 'component-photo.jpeg';

      const baseFile = await getCroppedImg(imageSrc, croppedAreaPixels, baseName);
      if (baseFile) {
        let finalFile = baseFile;
        if (mode === 'photo' && removeBg) {
          finalFile = await removeWhiteBackgroundAuto(baseFile, {
            tolerance,
            paddingRatio: 0.08,
            filename: baseName,
          });
        } else if (mode === 'symbol' || mode === 'footprint') {
          finalFile = await processCadPreviewImageAuto(baseFile, mode, {
            paddingRatio: 0.08,
            filename: baseName,
          });
        }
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
          <h3 className="font-title text-[16px] font-medium text-on-surface">
            {mode === 'symbol'
              ? 'Crop symbol preview'
              : mode === 'footprint'
              ? 'Crop footprint preview'
              : 'Crop component photo'}
          </h3>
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
            {mode === 'photo' ? (
              <>
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={removeBg}
                    onChange={(e) => setRemoveBg(e.target.checked)}
                    className="w-4 h-4 rounded-sm border-outline-variant text-primary focus:ring-accent focus:ring-offset-0"
                  />
                  <span className="font-label text-[13px] font-medium text-on-surface">
                    Auto-remove white background (transparent PNG + 8% trim)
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
              </>
            ) : (
              <p className="font-label text-[12px] text-on-surface-variant">
                {mode === 'symbol'
                  ? 'Fallback image will be auto-trimmed, stripped of near-white backdrop, and contrast-boosted onto archival #FAF9F7.'
                  : 'Fallback image will be auto-trimmed and normalized onto matte PCB #141413 with boosted pad & silkscreen contrast.'}
              </p>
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
              {isProcessing ? 'Processing...' : 'Apply & auto-process'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
