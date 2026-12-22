'use client';
import { useEffect, useMemo, useState } from 'react';

type SExpr = string | SExpr[];

function tokenizeSExpr(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push(ch);
      i++;
      continue;
    }
    if (ch === '"') {
      let str = '';
      i++;
      while (i < n && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < n) {
          str += input[i + 1];
          i += 2;
        } else {
          str += input[i];
          i++;
        }
      }
      i++;
      tokens.push(str);
      continue;
    }
    let atom = '';
    while (
      i < n &&
      input[i] !== ' ' &&
      input[i] !== '\t' &&
      input[i] !== '\n' &&
      input[i] !== '\r' &&
      input[i] !== '(' &&
      input[i] !== ')'
    ) {
      atom += input[i];
      i++;
    }
    tokens.push(atom);
  }

  return tokens;
}

function parseSExpr(input: string): SExpr[] {
  const tokens = tokenizeSExpr(input);
  const root: SExpr[] = [];
  const stack: SExpr[][] = [root];

  for (const tok of tokens) {
    if (tok === '(') {
      const node: SExpr[] = [];
      stack[stack.length - 1].push(node);
      stack.push(node);
    } else if (tok === ')') {
      if (stack.length > 1) stack.pop();
    } else {
      stack[stack.length - 1].push(tok);
    }
  }

  return root;
}

function findChild(node: SExpr[], key: string): SExpr[] | undefined {
  return node.find((item): item is SExpr[] => Array.isArray(item) && item[0] === key);
}

function findChildren(node: SExpr[], key: string): SExpr[][] {
  return node.filter((item): item is SExpr[] => Array.isArray(item) && item[0] === key);
}

function num(val: SExpr | undefined, fallback = 0): number {
  if (typeof val !== 'string') return fallback;
  const parsed = Number.parseFloat(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function str(val: SExpr | undefined, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function createBBox(): BBox {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

function expandBBox(bb: BBox, x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < bb.minX) bb.minX = x;
  if (x > bb.maxX) bb.maxX = x;
  if (y < bb.minY) bb.minY = y;
  if (y > bb.maxY) bb.maxY = y;
}

function computeArcPath(
  sx: number,
  sy: number,
  mx: number,
  my: number,
  ex: number,
  ey: number
): { d: string; points: Array<[number, number]> } | null {
  const ax = sx, ay = sy, bx = mx, by = my, cx = ex, cy = ey;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) {
    return { d: `M ${sx} ${sy} L ${ex} ${ey}`, points: [[sx, sy], [ex, ey]] };
  }
  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d;
  const r = Math.hypot(ax - ux, ay - uy);

  const aStart = Math.atan2(sy - uy, sx - ux);
  const aMid = Math.atan2(my - uy, mx - ux);
  const aEnd = Math.atan2(ey - uy, ex - ux);

  const norm = (ang: number) => ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const s = norm(aStart);
  const m = norm(aMid);
  const e = norm(aEnd);

  const ccwSpan = (m - s + Math.PI * 2) % (Math.PI * 2);
  const totalCCW = (e - s + Math.PI * 2) % (Math.PI * 2);
  const sweepFlag = ccwSpan < totalCCW ? 1 : 0;
  const arcAngle = sweepFlag === 1 ? totalCCW : Math.PI * 2 - totalCCW;
  const largeArcFlag = arcAngle > Math.PI ? 1 : 0;

  return {
    d: `M ${sx} ${sy} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${ex} ${ey}`,
    points: [
      [sx, sy],
      [mx, my],
      [ex, ey],
    ],
  };
}

function getStrokeWidth(node: SExpr[], fallback: number): number {
  const stroke = findChild(node, 'stroke');
  if (stroke) {
    const w = findChild(stroke, 'width');
    const val = num(w?.[1], 0);
    return val > 0 ? val : fallback;
  }
  const width = findChild(node, 'width');
  const val = num(width?.[1], 0);
  return val > 0 ? val : fallback;
}

/**
 * Shared fetcher for KiCad S-expression files with automatic CORS fallback proxy.
 */
export async function fetchKiCadText(fileUrl: string): Promise<string> {
  try {
    const direct = await fetch(fileUrl);
    if (direct.ok) {
      const txt = await direct.text();
      if (txt && txt.trim().length > 10) return txt;
    }
  } catch {
    // Fall through to same-origin proxy
  }

  const proxied = await fetch(`/api/kicad-preview?url=${encodeURIComponent(fileUrl)}`);
  if (!proxied.ok) throw new Error(`Proxy HTTP ${proxied.status}`);
  const txt = await proxied.text();
  if (!txt || txt.trim().length < 10) throw new Error('Empty KiCad file');
  return txt;
}

function chooseSymbolNode(rawText: string, partHint?: string): SExpr[] | null {
  const ast = parseSExpr(rawText);
  const lib = ast.find(
    (n): n is SExpr[] => Array.isArray(n) && (n[0] === 'kicad_symbol_lib' || n[0] === 'symbol')
  );
  if (!lib) return null;

  const topSymbols = lib[0] === 'symbol' ? [lib] : findChildren(lib, 'symbol');
  if (topSymbols.length === 0) return null;

  let chosen = topSymbols[0];
  if (partHint && topSymbols.length > 1) {
    const hint = partHint.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matched = topSymbols.find((s) =>
      str(s[1]).toLowerCase().replace(/[^a-z0-9]/g, '').includes(hint)
    );
    if (matched) chosen = matched;
  }
  return chosen;
}

/**
 * Extracts a pin-number -> pin-name map (e.g., { "1": "3V3", "2": "EN" }) from a .kicad_sym file.
 * Skips empty or "~" placeholder names cleanly.
 */
export function extractPinNameMap(rawSymText: string, partHint?: string): Record<string, string> {
  const map: Record<string, string> = {};
  try {
    const chosen = chooseSymbolNode(rawSymText, partHint);
    if (!chosen) return map;

    const containers: SExpr[][] = [chosen];
    for (const sub of findChildren(chosen, 'symbol')) {
      containers.push(sub);
    }

    for (const c of containers) {
      for (const pin of findChildren(c, 'pin')) {
        const numberStr = str(findChild(pin, 'number')?.[1]).trim();
        const nameStr = str(findChild(pin, 'name')?.[1]).trim();
        if (numberStr && nameStr && nameStr !== '~') {
          map[numberStr] = nameStr;
        }
      }
    }
  } catch {
    return {};
  }
  return map;
}

// ==========================================
// SYMBOL (.kicad_sym) VECTOR MODEL
// ==========================================
interface SymElement {
  kind: 'rect' | 'polyline' | 'circle' | 'arc' | 'pin';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  d?: string;
  pts?: string;
  filled?: boolean;
  strokeWidth?: number;
  pinName?: string;
  pinNumber?: string;
  angle?: number;
  length?: number;
}

interface ParsedVector {
  viewBox: string;
  symElements?: SymElement[];
  fpShapes?: FpShape[];
  fpPads?: FpPad[];
  unitWidth: number;
  padCenterX?: number;
  padCenterY?: number;
  pinPitchEstimate?: number;
}

function estimateMinPitch(coords: Array<[number, number]>): number {
  if (coords.length < 2) return 2.54;
  let minD = Infinity;
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const dx = Math.abs(coords[i][0] - coords[j][0]);
      const dy = Math.abs(coords[i][1] - coords[j][1]);
      if (dx < 0.05 && dy > 0.2 && dy < minD) minD = dy;
      if (dy < 0.05 && dx > 0.2 && dx < minD) minD = dx;
    }
  }
  return Number.isFinite(minD) ? minD : 2.54;
}

function parseSymbolLib(rawText: string, partHint?: string): ParsedVector | null {
  const chosen = chooseSymbolNode(rawText, partHint);
  if (!chosen) return null;

  const containers: SExpr[][] = [chosen];
  for (const sub of findChildren(chosen, 'symbol')) {
    const subName = str(sub[1]);
    const unitMatch = subName.match(/_(\d+)_(\d+)$/);
    if (unitMatch && Number(unitMatch[1]) > 1) continue;
    containers.push(sub);
  }

  const bbox = createBBox();
  const elements: SymElement[] = [];
  const pinCoords: Array<[number, number]> = [];
  const defaultStroke = 0.254;

  for (const c of containers) {
    for (const rect of findChildren(c, 'rectangle')) {
      const start = findChild(rect, 'start');
      const end = findChild(rect, 'end');
      if (!start || !end) continue;
      const x1 = num(start[1]);
      const y1 = -num(start[2]);
      const x2 = num(end[1]);
      const y2 = -num(end[2]);
      const fillNode = findChild(rect, 'fill');
      const fillType = str(findChild(fillNode || [], 'type')?.[1], 'none');
      elements.push({
        kind: 'rect',
        x1: Math.min(x1, x2),
        y1: Math.min(y1, y2),
        x2: Math.max(x1, x2),
        y2: Math.max(y1, y2),
        filled: fillType === 'background' || fillType === 'outline',
        strokeWidth: getStrokeWidth(rect, defaultStroke),
      });
      expandBBox(bbox, x1, y1);
      expandBBox(bbox, x2, y2);
    }

    for (const poly of findChildren(c, 'polyline')) {
      const ptsNode = findChild(poly, 'pts');
      if (!ptsNode) continue;
      const xyNodes = findChildren(ptsNode, 'xy');
      if (xyNodes.length < 2) continue;
      const pts = xyNodes
        .map((xy) => {
          const x = num(xy[1]);
          const y = -num(xy[2]);
          expandBBox(bbox, x, y);
          return `${x},${y}`;
        })
        .join(' ');
      const fillNode = findChild(poly, 'fill');
      const fillType = str(findChild(fillNode || [], 'type')?.[1], 'none');
      elements.push({
        kind: 'polyline',
        pts,
        filled: fillType === 'background' || fillType === 'outline',
        strokeWidth: getStrokeWidth(poly, defaultStroke),
      });
    }

    for (const circ of findChildren(c, 'circle')) {
      const center = findChild(circ, 'center');
      const radius = findChild(circ, 'radius');
      if (!center || !radius) continue;
      const cx = num(center[1]);
      const cy = -num(center[2]);
      const r = num(radius[1]);
      const fillNode = findChild(circ, 'fill');
      const fillType = str(findChild(fillNode || [], 'type')?.[1], 'none');
      elements.push({
        kind: 'circle',
        cx,
        cy,
        r,
        filled: fillType === 'background' || fillType === 'outline',
        strokeWidth: getStrokeWidth(circ, defaultStroke),
      });
      expandBBox(bbox, cx - r, cy - r);
      expandBBox(bbox, cx + r, cy + r);
    }

    for (const arc of findChildren(c, 'arc')) {
      const start = findChild(arc, 'start');
      const mid = findChild(arc, 'mid');
      const end = findChild(arc, 'end');
      if (!start || !mid || !end) continue;
      const res = computeArcPath(
        num(start[1]),
        -num(start[2]),
        num(mid[1]),
        -num(mid[2]),
        num(end[1]),
        -num(end[2])
      );
      if (!res) continue;
      elements.push({ kind: 'arc', d: res.d, strokeWidth: getStrokeWidth(arc, defaultStroke) });
      res.points.forEach(([px, py]) => expandBBox(bbox, px, py));
    }

    for (const pin of findChildren(c, 'pin')) {
      const at = findChild(pin, 'at');
      const lenNode = findChild(pin, 'length');
      if (!at) continue;
      const x1 = num(at[1]);
      const y1 = num(at[2]);
      const angleDeg = ((num(at[3], 0) % 360) + 360) % 360;
      const length = num(lenNode?.[1], 2.54);
      const rad = (angleDeg * Math.PI) / 180;
      const x2 = x1 + length * Math.cos(rad);
      const y2 = y1 + length * Math.sin(rad);

      const rawName = str(findChild(pin, 'name')?.[1]).trim();
      const rawNumber = str(findChild(pin, 'number')?.[1]).trim();

      elements.push({
        kind: 'pin',
        x1,
        y1: -y1,
        x2,
        y2: -y2,
        angle: angleDeg,
        length,
        pinName: rawName === '~' ? '' : rawName,
        pinNumber: rawNumber,
        strokeWidth: 0.2,
      });
      pinCoords.push([x1, -y1]);
      expandBBox(bbox, x1, -y1);
      expandBBox(bbox, x2, -y2);
    }
  }

  if (elements.length === 0 || !Number.isFinite(bbox.minX)) return null;

  const w = Math.max(bbox.maxX - bbox.minX, 4);
  const h = Math.max(bbox.maxY - bbox.minY, 4);
  // Generous padding so pin names/numbers around vertical or horizontal edges never clip
  const padX = Math.max(w * 0.22, 4.5);
  const padY = Math.max(h * 0.16, 4.5);

  return {
    viewBox: `${bbox.minX - padX} ${bbox.minY - padY} ${w + padX * 2} ${h + padY * 2}`,
    symElements: elements,
    unitWidth: Math.max(w, h),
    pinPitchEstimate: estimateMinPitch(pinCoords),
  };
}

// ==========================================
// FOOTPRINT (.kicad_mod) VECTOR MODEL
// ==========================================
interface FpShape {
  kind: 'line' | 'rect' | 'circle' | 'arc' | 'poly';
  layer: 'silk' | 'courtyard' | 'fab' | 'other';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  d?: string;
  pts?: string;
  filled?: boolean;
  strokeWidth: number;
}

interface FpPad {
  number: string;
  type: 'smd' | 'thru_hole' | 'np_thru_hole' | 'connect';
  shape: 'rect' | 'roundrect' | 'circle' | 'oval' | 'trapezoid' | 'custom';
  x: number;
  y: number;
  angle: number;
  w: number;
  h: number;
  rratio: number;
  drillW: number;
  drillH: number;
  drillOval: boolean;
}

function classifyLayer(layerName: string): FpShape['layer'] {
  const lower = layerName.toLowerCase();
  if (lower.includes('silks') || lower.includes('silk')) return 'silk';
  if (lower.includes('crtyd')) return 'courtyard';
  if (lower.includes('fab')) return 'fab';
  return 'other';
}

function parseFootprint(rawText: string, expandForOuterLabels: boolean): ParsedVector | null {
  const ast = parseSExpr(rawText);
  const fp = ast.find((n): n is SExpr[] => Array.isArray(n) && (n[0] === 'footprint' || n[0] === 'module'));
  if (!fp) return null;

  const bbox = createBBox();
  const shapes: FpShape[] = [];
  const pads: FpPad[] = [];

  for (const line of findChildren(fp, 'fp_line')) {
    const start = findChild(line, 'start');
    const end = findChild(line, 'end');
    if (!start || !end) continue;
    const x1 = num(start[1]);
    const y1 = num(start[2]);
    const x2 = num(end[1]);
    const y2 = num(end[2]);
    const layer = classifyLayer(str(findChild(line, 'layer')?.[1]));
    if (layer === 'other') continue;
    shapes.push({ kind: 'line', layer, x1, y1, x2, y2, strokeWidth: getStrokeWidth(line, 0.12) });
    expandBBox(bbox, x1, y1);
    expandBBox(bbox, x2, y2);
  }

  for (const rect of findChildren(fp, 'fp_rect')) {
    const start = findChild(rect, 'start');
    const end = findChild(rect, 'end');
    if (!start || !end) continue;
    const x1 = num(start[1]);
    const y1 = num(start[2]);
    const x2 = num(end[1]);
    const y2 = num(end[2]);
    const layer = classifyLayer(str(findChild(rect, 'layer')?.[1]));
    if (layer === 'other') continue;
    const fillVal = str(findChild(rect, 'fill')?.[1], 'none');
    shapes.push({
      kind: 'rect',
      layer,
      x1: Math.min(x1, x2),
      y1: Math.min(y1, y2),
      x2: Math.max(x1, x2),
      y2: Math.max(y1, y2),
      filled: fillVal === 'solid' || fillVal === 'yes',
      strokeWidth: getStrokeWidth(rect, 0.12),
    });
    expandBBox(bbox, x1, y1);
    expandBBox(bbox, x2, y2);
  }

  for (const circ of findChildren(fp, 'fp_circle')) {
    const center = findChild(circ, 'center');
    const end = findChild(circ, 'end');
    if (!center || !end) continue;
    const cx = num(center[1]);
    const cy = num(center[2]);
    const r = Math.hypot(num(end[1]) - cx, num(end[2]) - cy);
    const layer = classifyLayer(str(findChild(circ, 'layer')?.[1]));
    if (layer === 'other') continue;
    const fillVal = str(findChild(circ, 'fill')?.[1], 'none');
    shapes.push({
      kind: 'circle',
      layer,
      cx,
      cy,
      r,
      filled: fillVal === 'solid' || fillVal === 'yes',
      strokeWidth: getStrokeWidth(circ, 0.12),
    });
    expandBBox(bbox, cx - r, cy - r);
    expandBBox(bbox, cx + r, cy + r);
  }

  for (const arc of findChildren(fp, 'fp_arc')) {
    const layer = classifyLayer(str(findChild(arc, 'layer')?.[1]));
    if (layer === 'other') continue;
    const start = findChild(arc, 'start');
    const mid = findChild(arc, 'mid');
    const end = findChild(arc, 'end');
    if (start && mid && end) {
      const res = computeArcPath(
        num(start[1]),
        num(start[2]),
        num(mid[1]),
        num(mid[2]),
        num(end[1]),
        num(end[2])
      );
      if (res) {
        shapes.push({ kind: 'arc', layer, d: res.d, strokeWidth: getStrokeWidth(arc, 0.12) });
        res.points.forEach(([px, py]) => expandBBox(bbox, px, py));
      }
    }
  }

  for (const poly of findChildren(fp, 'fp_poly')) {
    const layer = classifyLayer(str(findChild(poly, 'layer')?.[1]));
    if (layer === 'other') continue;
    const ptsNode = findChild(poly, 'pts');
    if (!ptsNode) continue;
    const xyNodes = findChildren(ptsNode, 'xy');
    if (xyNodes.length < 2) continue;
    const pts = xyNodes
      .map((xy) => {
        const x = num(xy[1]);
        const y = num(xy[2]);
        expandBBox(bbox, x, y);
        return `${x},${y}`;
      })
      .join(' ');
    const fillVal = str(findChild(poly, 'fill')?.[1], 'none');
    shapes.push({
      kind: 'poly',
      layer,
      pts,
      filled: fillVal === 'solid' || fillVal === 'yes',
      strokeWidth: getStrokeWidth(poly, 0.12),
    });
  }

  let sumX = 0;
  let sumY = 0;
  const padCoords: Array<[number, number]> = [];
  for (const pad of findChildren(fp, 'pad')) {
    const number = str(pad[1]);
    const type = str(pad[2], 'smd') as FpPad['type'];
    const shape = str(pad[3], 'rect') as FpPad['shape'];
    const at = findChild(pad, 'at');
    const size = findChild(pad, 'size');
    if (!at || !size) continue;
    const x = num(at[1]);
    const y = num(at[2]);
    const angle = num(at[3], 0);
    const w = num(size[1], 1);
    const h = num(size[2], w);
    const rratioNode = findChild(pad, 'roundrect_rratio');
    const rratio = rratioNode ? num(rratioNode[1], 0.25) : 0.25;

    const drillNode = findChild(pad, 'drill');
    let drillW = 0;
    let drillH = 0;
    let drillOval = false;
    if (drillNode) {
      if (drillNode[1] === 'oval') {
        drillOval = true;
        drillW = num(drillNode[2], 0);
        drillH = num(drillNode[3], drillW);
      } else {
        drillW = num(drillNode[1], 0);
        drillH = drillW;
      }
    }

    pads.push({ number, type, shape, x, y, angle, w, h, rratio, drillW, drillH, drillOval });
    sumX += x;
    sumY += y;
    padCoords.push([x, y]);
    const halfMax = Math.max(w, h) * 0.55;
    expandBBox(bbox, x - halfMax, y - halfMax);
    expandBBox(bbox, x + halfMax, y + halfMax);
  }

  if (shapes.length === 0 && pads.length === 0) return null;
  if (!Number.isFinite(bbox.minX)) return null;

  const w = Math.max(bbox.maxX - bbox.minX, 2);
  const h = Math.max(bbox.maxY - bbox.minY, 2);
  const maxDim = Math.max(w, h);
  const padX = expandForOuterLabels ? Math.max(w * 0.34, maxDim * 0.24) : maxDim * 0.14;
  const padY = expandForOuterLabels ? Math.max(h * 0.24, maxDim * 0.18) : maxDim * 0.14;

  return {
    viewBox: `${bbox.minX - padX} ${bbox.minY - padY} ${w + padX * 2} ${h + padY * 2}`,
    fpShapes: shapes,
    fpPads: pads,
    unitWidth: maxDim,
    padCenterX: pads.length > 0 ? sumX / pads.length : (bbox.minX + bbox.maxX) / 2,
    padCenterY: pads.length > 0 ? sumY / pads.length : (bbox.minY + bbox.maxY) / 2,
    pinPitchEstimate: estimateMinPitch(padCoords),
  };
}

interface KiCadVectorRendererProps {
  fileUrl: string;
  mode: 'symbol' | 'footprint';
  partHint?: string;
  isDark: boolean;
  showLabels: boolean;
  pinNameMap?: Record<string, string>;
  onError: () => void;
}

export default function KiCadVectorRenderer({
  fileUrl,
  mode,
  partHint,
  isDark,
  showLabels,
  pinNameMap,
  onError,
}: KiCadVectorRendererProps) {
  const [rawText, setRawText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadFile = async () => {
      setLoading(true);
      setRawText(null);
      try {
        const text = await fetchKiCadText(fileUrl);
        if (!cancelled) setRawText(text);
      } catch {
        if (!cancelled) onError();
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadFile();
    return () => {
      cancelled = true;
    };
  }, [fileUrl, onError]);

  const hasPinNames = Boolean(pinNameMap && Object.keys(pinNameMap).length > 0);

  const parsed = useMemo(() => {
    if (!rawText) return null;
    try {
      return mode === 'symbol'
        ? parseSymbolLib(rawText, partHint)
        : parseFootprint(rawText, showLabels && hasPinNames);
    } catch {
      return null;
    }
  }, [rawText, mode, partHint, showLabels, hasPinNames]);

  useEffect(() => {
    if (!loading && rawText && !parsed) {
      onError();
    }
  }, [loading, rawText, parsed, onError]);

  if (loading) {
    return (
      <div className="flex items-center justify-center text-[12px] opacity-60">
        Rendering vector...
      </div>
    );
  }

  if (!parsed) return null;

  // Symbol Mode Colors
  const symStroke = isDark ? '#F3F2EE' : '#141413';
  const symFill = isDark ? '#1F1F1D' : '#F3F2EE';
  const symPinNumColor = '#C84628';
  const symPinNameColor = isDark ? '#F3F2EE' : '#141413';

  // Footprint Mode Colors
  const fpSilk = isDark ? '#F3F2EE' : '#141413';
  const fpCourtyard = isDark ? 'rgba(243,242,238,0.22)' : 'rgba(20,20,19,0.24)';
  const fpFab = isDark ? 'rgba(243,242,238,0.14)' : 'rgba(20,20,19,0.14)';
  const fpSmdPad = isDark ? '#D95338' : '#C84628';
  const fpThtRing = isDark ? '#C9B38C' : '#8A7348';
  const fpHole = isDark ? '#141413' : '#FAF9F7';
  const fpOuterLabel = isDark ? '#F3F2EE' : '#141413';

  const baseStroke = Math.max(parsed.unitWidth * 0.0055, 0.08);
  const pitch = parsed.pinPitchEstimate || 2.54;
  // Upright legible sizing proportional to pin pitch so adjacent rows never collide
  const symLabelSize = Math.min(Math.max(pitch * 0.44, 0.85), parsed.unitWidth * 0.042);
  const fpNameSize = Math.min(Math.max(pitch * 0.42, 0.42), parsed.unitWidth * 0.036);

  return (
    <svg
      viewBox={parsed.viewBox}
      className="w-full h-full max-w-full max-h-full block"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="geometricPrecision"
      aria-label={`Vector ${mode} preview`}
    >
      {mode === 'symbol' &&
        parsed.symElements?.map((el, idx) => {
          const sw = Math.max(el.strokeWidth || baseStroke, baseStroke * 0.9);
          if (el.kind === 'rect') {
            return (
              <rect
                key={idx}
                x={el.x1}
                y={el.y1}
                width={(el.x2 || 0) - (el.x1 || 0)}
                height={(el.y2 || 0) - (el.y1 || 0)}
                fill={symFill}
                stroke={symStroke}
                strokeWidth={sw}
              />
            );
          }
          if (el.kind === 'polyline') {
            return (
              <polyline
                key={idx}
                points={el.pts}
                fill={el.filled ? symFill : 'none'}
                stroke={symStroke}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          if (el.kind === 'circle') {
            return (
              <circle
                key={idx}
                cx={el.cx}
                cy={el.cy}
                r={el.r}
                fill={el.filled ? symFill : 'none'}
                stroke={symStroke}
                strokeWidth={sw}
              />
            );
          }
          if (el.kind === 'arc') {
            return (
              <path
                key={idx}
                d={el.d}
                fill="none"
                stroke={symStroke}
                strokeWidth={sw}
                strokeLinecap="round"
              />
            );
          }
          if (el.kind === 'pin') {
            const x1 = el.x1 || 0;
            const y1 = el.y1 || 0;
            const x2 = el.x2 || 0;
            const y2 = el.y2 || 0;
            const ang = el.angle ?? 0;

            const isRightward = ang >= 315 || ang < 45;   // tip on left -> body on right
            const isLeftward = ang >= 135 && ang < 225;   // tip on right -> body on left
            const isUpward = ang >= 45 && ang < 135;      // tip on bottom -> body on top (SVG Y-down: y2 < y1)
            const isDownward = ang >= 225 && ang < 315;   // tip on top -> body on bottom (SVG Y-down: y2 > y1)

            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2;

            // Upright pin name anchor placed neatly inside body end
            const nameOffset = symLabelSize * 0.45;
            let nameX = x2;
            let nameY = y2;
            let nameAnchor: 'start' | 'end' | 'middle' = 'middle';
            if (isRightward) {
              nameX = x2 + nameOffset;
              nameY = y2 + symLabelSize * 0.34;
              nameAnchor = 'start';
            } else if (isLeftward) {
              nameX = x2 - nameOffset;
              nameY = y2 + symLabelSize * 0.34;
              nameAnchor = 'end';
            } else if (isUpward) {
              nameX = x2;
              nameY = y2 - nameOffset;
              nameAnchor = 'middle';
            } else if (isDownward) {
              nameX = x2;
              nameY = y2 + symLabelSize * 1.1;
              nameAnchor = 'middle';
            }

            // Pin number placed cleanly along the pin lead outside body
            const numX = isUpward || isDownward ? midX - symLabelSize * 0.38 : midX;
            const numY = isUpward || isDownward ? midY + symLabelSize * 0.28 : midY - symLabelSize * 0.26;
            const numAnchor: 'end' | 'middle' = isUpward || isDownward ? 'end' : 'middle';

            return (
              <g key={idx}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={symStroke}
                  strokeWidth={sw}
                  strokeLinecap="round"
                />
                <circle cx={x1} cy={y1} r={sw * 1.45} fill={symPinNumColor} />

                {showLabels && el.pinNumber && (
                  <text
                    x={numX}
                    y={numY}
                    textAnchor={numAnchor}
                    fill={symPinNumColor}
                    fontSize={symLabelSize * 0.78}
                    fontWeight="500"
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {el.pinNumber}
                  </text>
                )}

                {showLabels && el.pinName && (
                  <text
                    x={nameX}
                    y={nameY}
                    textAnchor={nameAnchor}
                    fill={symPinNameColor}
                    fontSize={symLabelSize * 0.92}
                    fontWeight="500"
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {el.pinName}
                  </text>
                )}
              </g>
            );
          }
          return null;
        })}

      {mode === 'footprint' && (
        <>
          {/* Layer 1: Courtyard & Fab outlines */}
          {parsed.fpShapes
            ?.filter((s) => s.layer === 'courtyard' || s.layer === 'fab')
            .map((s, idx) => {
              const stroke = s.layer === 'courtyard' ? fpCourtyard : fpFab;
              const sw = Math.max(s.strokeWidth * 0.8, baseStroke * 0.45);
              const dash = s.layer === 'courtyard' ? `${sw * 4} ${sw * 3}` : undefined;
              if (s.kind === 'line') {
                return <line key={`cf-${idx}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
              }
              if (s.kind === 'rect') {
                return <rect key={`cf-${idx}`} x={s.x1} y={s.y1} width={(s.x2 || 0) - (s.x1 || 0)} height={(s.y2 || 0) - (s.y1 || 0)} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
              }
              if (s.kind === 'circle') {
                return <circle key={`cf-${idx}`} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
              }
              if (s.kind === 'arc') {
                return <path key={`cf-${idx}`} d={s.d} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
              }
              if (s.kind === 'poly') {
                return <polygon key={`cf-${idx}`} points={s.pts} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />;
              }
              return null;
            })}

          {/* Layer 2: Copper Pads (SMD & THT) + adaptive pad number & mapped pin name */}
          {parsed.fpPads?.map((pad, idx) => {
            const isTht = pad.type === 'thru_hole';
            const isNp = pad.type === 'np_thru_hole';
            const padFill = isTht ? fpThtRing : isNp ? 'none' : fpSmdPad;
            const cornerR =
              pad.shape === 'roundrect'
                ? Math.min(pad.w, pad.h) * Math.min(Math.max(pad.rratio, 0.05), 0.5)
                : pad.shape === 'oval'
                ? Math.min(pad.w, pad.h) / 2
                : pad.shape === 'rect'
                ? Math.min(pad.w, pad.h) * 0.04
                : 0;
            const transform = pad.angle ? `rotate(${-pad.angle} ${pad.x} ${pad.y})` : undefined;

            const mappedRaw = pinNameMap?.[pad.number] || '';
            const pinName = mappedRaw && mappedRaw !== '~' ? mappedRaw : '';

            // Determine outward direction from footprint center for clean non-overlapping outer labels
            const dx = pad.x - (parsed.padCenterX ?? 0);
            const dy = pad.y - (parsed.padCenterY ?? 0);
            const horizontalDominant = Math.abs(dx) >= Math.abs(dy) * 0.85;
            const padMin = Math.min(pad.w, pad.h);
            const isTinyPad = padMin < 0.72;

            let labelX = pad.x;
            let labelY = pad.y;
            let labelAnchor: 'start' | 'end' | 'middle' = 'middle';
            const gap = Math.max(padMin * 0.25, fpNameSize * 0.55);

            if (horizontalDominant) {
              const sideSign = dx >= 0 ? 1 : -1;
              labelX = pad.x + sideSign * (pad.w / 2 + gap);
              labelY = pad.y + fpNameSize * 0.34;
              labelAnchor = sideSign > 0 ? 'start' : 'end';
            } else {
              const sideSign = dy >= 0 ? 1 : -1;
              labelX = pad.x;
              labelY = pad.y + sideSign * (pad.h / 2 + gap + (sideSign > 0 ? fpNameSize * 0.5 : 0));
              labelAnchor = 'middle';
            }

            // Inside pad number sizing (legible on THT rings & SMD rectangles)
            const innerNumSize = Math.min(Math.max(padMin * 0.52, 0.28), fpNameSize * 0.95);
            const combinedOuter = pad.number && pinName ? `${pad.number} · ${pinName}` : pinName || pad.number;

            return (
              <g key={`pad-${idx}`}>
                <g transform={transform}>
                  {pad.shape === 'circle' ? (
                    <circle cx={pad.x} cy={pad.y} r={pad.w / 2} fill={padFill} />
                  ) : (
                    <rect
                      x={pad.x - pad.w / 2}
                      y={pad.y - pad.h / 2}
                      width={pad.w}
                      height={pad.h}
                      rx={cornerR}
                      ry={cornerR}
                      fill={padFill}
                    />
                  )}

                  {pad.drillW > 0 &&
                    (pad.drillOval ? (
                      <rect
                        x={pad.x - pad.drillW / 2}
                        y={pad.y - pad.drillH / 2}
                        width={pad.drillW}
                        height={pad.drillH}
                        rx={Math.min(pad.drillW, pad.drillH) / 2}
                        fill={fpHole}
                      />
                    ) : (
                      <circle cx={pad.x} cy={pad.y} r={pad.drillW / 2} fill={fpHole} />
                    ))}
                </g>

                {showLabels && !isTinyPad && pad.number && (
                  <text
                    x={pad.x}
                    y={pad.y + innerNumSize * 0.34}
                    textAnchor="middle"
                    fill={isTht ? fpSilk : '#FFFFFF'}
                    fontSize={innerNumSize}
                    fontWeight="600"
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {pad.number}
                  </text>
                )}

                {showLabels && (isTinyPad ? combinedOuter : pinName) && (
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor={labelAnchor}
                    fill={fpOuterLabel}
                    fontSize={fpNameSize * 0.9}
                    fontWeight="500"
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {isTinyPad ? combinedOuter : pinName}
                  </text>
                )}
              </g>
            );
          })}

          {/* Layer 3: Silkscreen Outlines */}
          {parsed.fpShapes
            ?.filter((s) => s.layer === 'silk')
            .map((s, idx) => {
              const sw = Math.max(s.strokeWidth, baseStroke * 0.7);
              if (s.kind === 'line') {
                return <line key={`sk-${idx}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={fpSilk} strokeWidth={sw} strokeLinecap="round" />;
              }
              if (s.kind === 'rect') {
                return <rect key={`sk-${idx}`} x={s.x1} y={s.y1} width={(s.x2 || 0) - (s.x1 || 0)} height={(s.y2 || 0) - (s.y1 || 0)} fill={s.filled ? fpSilk : 'none'} stroke={fpSilk} strokeWidth={sw} />;
              }
              if (s.kind === 'circle') {
                return <circle key={`sk-${idx}`} cx={s.cx} cy={s.cy} r={s.r} fill={s.filled ? fpSilk : 'none'} stroke={fpSilk} strokeWidth={sw} />;
              }
              if (s.kind === 'arc') {
                return <path key={`sk-${idx}`} d={s.d} fill="none" stroke={fpSilk} strokeWidth={sw} strokeLinecap="round" />;
              }
              if (s.kind === 'poly') {
                return <polygon key={`sk-${idx}`} points={s.pts} fill={s.filled ? fpSilk : 'none'} stroke={fpSilk} strokeWidth={sw} />;
              }
              return null;
            })}
        </>
      )}
    </svg>
  );
}
