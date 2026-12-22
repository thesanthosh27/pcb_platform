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

export default function ImageCropModal({
  imageSrc,
  onApply,
  onCancel,
  aspectRatio = 1,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<PixelCrop | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: PixelCrop) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleApply = async () => {
    if (!croppedAreaPixels) return;
    setIsProcessing(true);
    try {
      const croppedFile = await getCroppedImg(imageSrc, croppedAreaPixels, 'cropped-image.jpeg');
      if (croppedFile) {
        onApply(croppedFile);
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

        <div className="relative w-full h-[400px] bg-primary">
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

        <div className="p-6 space-y-5 bg-surface relative z-10 border-t border-outline">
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

          <div className="flex gap-3">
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
