'use client';

export interface RemoveBgOptions {
  tolerance?: number;
  paddingRatio?: number;
  filename?: string;
}

export interface CadProcessOptions {
  paddingRatio?: number;
  filename?: string;
}

function loadImageFromSource(source: File | Blob): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(source);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function median(values: number[]): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 255;
}

function sampleBorderMedianColor(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { r: number; g: number; b: number; lum: number; chroma: number; transparentRatio: number } {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let transparentCount = 0;
  let totalCount = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 48));

  const push = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    totalCount++;
    if (data[idx + 3] < 24) {
      transparentCount++;
      return;
    }
    rs.push(data[idx]);
    gs.push(data[idx + 1]);
    bs.push(data[idx + 2]);
  };

  for (let x = 0; x < w; x += step) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += step) {
    push(0, y);
    push(w - 1, y);
  }

  const r = median(rs);
  const g = median(gs);
  const b = median(bs);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  return {
    r,
    g,
    b,
    lum,
    chroma,
    transparentRatio: totalCount > 0 ? transparentCount / totalCount : 0,
  };
}

function buildTrimmedCanvas(
  srcCanvas: HTMLCanvasElement,
  data: Uint8ClampedArray,
  w: number,
  h: number,
  paddingRatio: number,
  alphaThreshold = 14,
  fillBackgroundHex?: string
): HTMLCanvasElement {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return srcCanvas;
  }

  const contentW = maxX - minX + 1;
  const contentH = maxY - minY + 1;
  const baseSide = Math.max(contentW, contentH);
  const pad = Math.max(4, Math.round(baseSide * paddingRatio));
  const outW = contentW + pad * 2;
  const outH = contentH + pad * 2;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return srcCanvas;

  if (fillBackgroundHex) {
    outCtx.fillStyle = fillBackgroundHex;
    outCtx.fillRect(0, 0, outW, outH);
  }

  outCtx.drawImage(srcCanvas, minX, minY, contentW, contentH, pad, pad, contentW, contentH);
  return out;
}

function canvasToPngFile(canvas: HTMLCanvasElement, source: File | Blob, customName?: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode PNG'));
        return;
      }
      const rawName = customName || (source instanceof File ? source.name : 'processed-image.png');
      const base = rawName.replace(/\.[^/.]+$/, '') || 'processed-image';
      resolve(new File([blob], `${base}.png`, { type: 'image/png' }));
    }, 'image/png');
  });
}

function ensureFile(source: File | Blob, fallbackName = 'image.png'): File {
  if (source instanceof File) return source;
  return new File([source], fallbackName, { type: source.type || 'image/png' });
}

function applyEdgeFeather(data: Uint8ClampedArray, w: number, h: number) {
  // Subtle 1px alpha feather on opaque pixels touching transparent background
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    alphaCopy[i] = data[i * 4 + 3];
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const a = alphaCopy[idx];
      if (a <= 24) continue;

      let zeroNeighbors = 0;
      if (alphaCopy[idx - 1] === 0) zeroNeighbors++;
      if (alphaCopy[idx + 1] === 0) zeroNeighbors++;
      if (alphaCopy[idx - w] === 0) zeroNeighbors++;
      if (alphaCopy[idx + w] === 0) zeroNeighbors++;

      if (zeroNeighbors > 0) {
        const p = idx * 4;
        const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        const chroma = Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
        // Only feather bright neutral fringe pixels so dark edges remain razor crisp
        if (lum >= 205 && chroma <= 26) {
          const factor = zeroNeighbors >= 3 ? 0.35 : zeroNeighbors === 2 ? 0.55 : 0.78;
          data[p + 3] = Math.round(a * factor);
        }
      }
    }
  }
}

/**
 * Automatically removes solid or near-white studio backgrounds (#EAEAEA-#FFFFFF)
 * using an edge-connected BFS flood fill from all 4 outer borders, applies 1px soft
 * anti-aliased edge feathering, and trims cleanly with balanced ~8% transparent padding.
 * Internal white silkscreen markings, bright silver pins, and specular reflections stay intact.
 */
export async function removeWhiteBackgroundAuto(
  fileOrBlob: File | Blob,
  options: RemoveBgOptions = {}
): Promise<File> {
  const { tolerance = 32, paddingRatio = 0.08, filename } = options;
  let objectUrl: string | null = null;

  try {
    const loaded = await loadImageFromSource(fileOrBlob);
    objectUrl = loaded.objectUrl;
    const { img } = loaded;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w < 2 || h < 2) return ensureFile(fileOrBlob, filename);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return ensureFile(fileOrBlob, filename);

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    const bg = sampleBorderMedianColor(data, w, h);

    // If image already has a transparent background, just trim & center cleanly
    if (bg.transparentRatio > 0.7) {
      const trimmed = buildTrimmedCanvas(canvas, data, w, h, paddingRatio);
      return await canvasToPngFile(trimmed, fileOrBlob, filename);
    }

    // Only auto-remove bright, neutral studio backdrops (#EAEAEA-#FFFFFF range, low chroma)
    const isBrightNeutralBackdrop = bg.lum >= 218 && bg.chroma <= 26;
    if (!isBrightNeutralBackdrop) {
      return ensureFile(fileOrBlob, filename);
    }

    const hardDist = tolerance * 0.8;
    const softDist = tolerance * 1.3;

    const isNeutralBrightPixel = (r: number, g: number, b: number) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      return lum >= 198 && chroma <= 26;
    };

    const distToBg = (r: number, g: number, b: number) =>
      Math.hypot(r - bg.r, g - bg.g, b - bg.b);

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const enqueue = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      const p = idx * 4;
      if (data[p + 3] === 0) {
        queue[tail++] = idx;
        return;
      }
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (isNeutralBrightPixel(r, g, b) && distToBg(r, g, b) <= softDist) {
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

      if (data[p + 3] > 0) {
        const d = distToBg(data[p], data[p + 1], data[p + 2]);
        if (d <= hardDist) {
          data[p + 3] = 0;
        } else {
          const t = Math.max(0, Math.min(1, (d - hardDist) / (softDist - hardDist)));
          data[p + 3] = Math.round(data[p + 3] * t);
        }
      }

      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    applyEdgeFeather(data, w, h);
    ctx.putImageData(imageData, 0, 0);

    const trimmed = buildTrimmedCanvas(canvas, data, w, h, paddingRatio);
    return await canvasToPngFile(trimmed, fileOrBlob, filename);
  } catch (err) {
    console.warn('Auto background removal fallback to original file:', err);
    return ensureFile(fileOrBlob, filename);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Fallback automatic styling for raw uploaded Symbol / Footprint raster screenshots
 * (when no .kicad_sym / .kicad_mod vector file is available).
 * - 'symbol': strips near-white backdrop, boosts line crispness & contrast, trims margin onto transparent/archival #FAF9F7 canvas.
 * - 'footprint': detects light vs dark screenshot, normalizes backdrop cleanly to matte PCB #141413 with crisp pad/silkscreen contrast, trims margin.
 */
export async function processCadPreviewImageAuto(
  file: File | Blob,
  kind: 'symbol' | 'footprint',
  options: CadProcessOptions = {}
): Promise<File> {
  const { paddingRatio = 0.08, filename } = options;
  let objectUrl: string | null = null;

  try {
    const loaded = await loadImageFromSource(file);
    objectUrl = loaded.objectUrl;
    const { img } = loaded;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w < 2 || h < 2) return ensureFile(file, filename);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return ensureFile(file, filename);

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    const bg = sampleBorderMedianColor(data, w, h);
    const distToBg = (r: number, g: number, b: number) =>
      Math.hypot(r - bg.r, g - bg.g, b - bg.b);

    if (kind === 'symbol') {
      // Remove near-white border backdrop cleanly so archival #FAF9F7 canvas shows through
      const isLightBg = bg.lum >= 185;
      if (isLightBg && bg.transparentRatio < 0.7) {
        const hardDist = 36;
        const softDist = 60;
        const visited = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let head = 0;
        let tail = 0;

        const enqueue = (x: number, y: number) => {
          const idx = y * w + x;
          if (visited[idx]) return;
          visited[idx] = 1;
          const p = idx * 4;
          const d = distToBg(data[p], data[p + 1], data[p + 2]);
          if (d <= softDist) queue[tail++] = idx;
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
          const d = distToBg(data[p], data[p + 1], data[p + 2]);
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
      }

      // Mild contrast & line crispness boost on remaining opaque pixels
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        // Darken crisp grey/black schematic lines slightly toward #141413
        if (lum < 145 && chroma < 35) {
          data[i] = Math.max(20, Math.round(r * 0.72));
          data[i + 1] = Math.max(20, Math.round(g * 0.72));
          data[i + 2] = Math.max(19, Math.round(b * 0.72));
        } else if (chroma >= 35) {
          // Slightly punch colored pin terminals / bodies
          data[i] = Math.min(255, Math.max(0, Math.round((r - 128) * 1.12 + 128)));
          data[i + 1] = Math.min(255, Math.max(0, Math.round((g - 128) * 1.12 + 128)));
          data[i + 2] = Math.min(255, Math.max(0, Math.round((b - 128) * 1.12 + 128)));
        }
      }

      ctx.putImageData(imageData, 0, 0);
      const trimmed = buildTrimmedCanvas(canvas, data, w, h, paddingRatio, 18, '#FAF9F7');
      return await canvasToPngFile(trimmed, file, filename);
    }

    // FOOTPRINT mode -> normalize backdrop to matte PCB #141413 (20, 20, 19)
    const isLightScreenshot = bg.lum > 140 && bg.transparentRatio < 0.7;
    const isDarkScreenshot = bg.lum <= 140 && bg.transparentRatio < 0.7;

    // Mask background pixels first for accurate bounding-box trim
    const fgMask = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      const d = distToBg(r, g, b);

      if (a < 20) {
        data[i] = 20;
        data[i + 1] = 20;
        data[i + 2] = 19;
        data[i + 3] = 255;
        fgMask[i + 3] = 0;
        continue;
      }

      if (isDarkScreenshot) {
        if (d <= 28) {
          // Snap noisy dark grey / KiCad slate background to matte #141413
          data[i] = 20;
          data[i + 1] = 20;
          data[i + 2] = 19;
          fgMask[i + 3] = 0;
        } else {
          // Boost copper pad & silkscreen contrast gently
          data[i] = Math.min(255, Math.max(0, Math.round((r - 20) * 1.14 + 20)));
          data[i + 1] = Math.min(255, Math.max(0, Math.round((g - 20) * 1.14 + 20)));
          data[i + 2] = Math.min(255, Math.max(0, Math.round((b - 19) * 1.14 + 19)));
          fgMask[i + 3] = 255;
        }
      } else if (isLightScreenshot) {
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        if (d <= 36) {
          data[i] = 20;
          data[i + 1] = 20;
          data[i + 2] = 19;
          fgMask[i + 3] = 0;
        } else if (chroma < 28) {
          // Invert dark neutral silkscreen lines onto light #F3F2EE for matte dark PCB canvas
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const inv = Math.min(243, Math.max(20, Math.round(255 - lum)));
          data[i] = inv;
          data[i + 1] = Math.max(19, inv - 1);
          data[i + 2] = Math.max(18, inv - 4);
          fgMask[i + 3] = 255;
        } else {
          // Keep colored copper pads saturated & crisp
          data[i] = Math.min(255, Math.max(0, Math.round((r - 128) * 1.18 + 128)));
          data[i + 1] = Math.min(255, Math.max(0, Math.round((g - 128) * 1.18 + 128)));
          data[i + 2] = Math.min(255, Math.max(0, Math.round((b - 128) * 1.18 + 128)));
          fgMask[i + 3] = 255;
        }
      } else {
        fgMask[i + 3] = a;
      }
    }

    ctx.putImageData(imageData, 0, 0);
    const trimmed = buildTrimmedCanvas(canvas, fgMask, w, h, paddingRatio, 18, '#141413');
    return await canvasToPngFile(trimmed, file, filename);
  } catch (err) {
    console.warn('CAD preview auto-style fallback to original file:', err);
    return ensureFile(file, filename);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
