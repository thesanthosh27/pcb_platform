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
      i++; // skip opening quote
      while (i < n && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < n) {
          str += input[i + 1];
          i += 2;
        } else {
          str += input[i];
          i++;
        }
      }
      i++; // skip closing quote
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
  // pin metadata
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
}

function parseSymbolLib(rawText: string, partHint?: string): ParsedVector | null {
  const ast = parseSExpr(rawText);
  const lib = ast.find((n): n is SExpr[] => Array.isArray(n) && (n[0] === 'kicad_symbol_lib' || n[0] === 'symbol'));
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

  // Collect graphic/pin nodes from the symbol itself and all its sub-symbols (preferring unit 0 & 1)
  const containers: SExpr[][] = [chosen];
  for (const sub of findChildren(chosen, 'symbol')) {
    const subName = str(sub[1]);
    // Skip alternate unit > 1 if multiple units exist so multi-unit symbols stay clean
    const unitMatch = subName.match(/_(\d+)_(\d+)$/);
    if (unitMatch && Number(unitMatch[1]) > 1) continue;
    containers.push(sub);
  }

  const bbox = createBBox();
  const elements: SymElement[] = [];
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
      const sw = getStrokeWidth(rect, defaultStroke);
      elements.push({
        kind: 'rect',
        x1: Math.min(x1, x2),
        y1: Math.min(y1, y2),
        x2: Math.max(x1, x2),
        y2: Math.max(y1, y2),
        filled: fillType === 'background' || fillType === 'outline',
        strokeWidth: sw,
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
      const angleDeg = num(at[3], 0);
      const length = num(lenNode?.[1], 2.54);
      const rad = (angleDeg * Math.PI) / 180;
      const x2 = x1 + length * Math.cos(rad);
      const y2 = y1 + length * Math.sin(rad);

      const nameNode = findChild(pin, 'name');
      const numberNode = findChild(pin, 'number');

      elements.push({
        kind: 'pin',
        x1,
        y1: -y1,
        x2,
        y2: -y2,
        angle: angleDeg,
        length,
        pinName: str(nameNode?.[1]),
        pinNumber: str(numberNode?.[1]),
        strokeWidth: 0.2,
      });
      expandBBox(bbox, x1, -y1);
      expandBBox(bbox, x2, -y2);
    }
  }

  if (elements.length === 0 || !Number.isFinite(bbox.minX)) return null;

  const w = Math.max(bbox.maxX - bbox.minX, 4);
  const h = Math.max(bbox.maxY - bbox.minY, 4);
  const pad = Math.max(w, h) * 0.14;

  return {
    viewBox: `${bbox.minX - pad} ${bbox.minY - pad} ${w + pad * 2} ${h + pad * 2}`,
    symElements: elements,
    unitWidth: Math.max(w, h),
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

function parseFootprint(rawText: string): ParsedVector | null {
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

  for (const pad of findChildren(fp, 'pad')) {
    const number = str(pad[1]);
    const type = (str(pad[2], 'smd') as FpPad['type']);
    const shape = (str(pad[3], 'rect') as FpPad['shape']);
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
    const halfMax = Math.max(w, h) * 0.55;
    expandBBox(bbox, x - halfMax, y - halfMax);
    expandBBox(bbox, x + halfMax, y + halfMax);
  }

  if (shapes.length === 0 && pads.length === 0) return null;
  if (!Number.isFinite(bbox.minX)) return null;

  const w = Math.max(bbox.maxX - bbox.minX, 2);
  const h = Math.max(bbox.maxY - bbox.minY, 2);
  const padSpace = Math.max(w, h) * 0.14;

  return {
    viewBox: `${bbox.minX - padSpace} ${bbox.minY - padSpace} ${w + padSpace * 2} ${h + padSpace * 2}`,
    fpShapes: shapes,
    fpPads: pads,
    unitWidth: Math.max(w, h),
  };
}

interface KiCadVectorRendererProps {
  fileUrl: string;
  mode: 'symbol' | 'footprint';
  partHint?: string;
  isDark: boolean;
  showLabels: boolean;
  onError: () => void;
}

export default function KiCadVectorRenderer({
  fileUrl,
  mode,
  partHint,
  isDark,
  showLabels,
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
        // Attempt direct fetch first; fall back to same-origin proxy on CORS/network error
        let text: string | null = null;
        try {
          const direct = await fetch(fileUrl);
          if (direct.ok) {
            text = await direct.text();
          }
        } catch {
          text = null;
        }

        if (!text) {
          const proxied = await fetch(`/api/kicad-preview?url=${encodeURIComponent(fileUrl)}`);
          if (!proxied.ok) throw new Error(`Proxy HTTP ${proxied.status}`);
          text = await proxied.text();
        }

        if (!cancelled) {
          if (!text || text.trim().length < 10) {
            onError();
          } else {
            setRawText(text);
          }
        }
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

  const parsed = useMemo(() => {
    if (!rawText) return null;
    try {
      return mode === 'symbol' ? parseSymbolLib(rawText, partHint) : parseFootprint(rawText);
    } catch {
      return null;
    }
  }, [rawText, mode, partHint]);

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

  // Symbol Mode Colors (SnapEDA-inspired clean archival look)
  const symStroke = isDark ? '#F3F2EE' : '#141413';
  const symFill = isDark ? '#1F1F1D' : '#F3F2EE';
  const symPinDot = '#C84628';
  const symLabelColor = isDark ? '#D5D4CE' : '#141413';

  // Footprint Mode Colors (Deep matte PCB dark by default, light archival optional)
  const fpSilk = isDark ? '#F3F2EE' : '#141413';
  const fpCourtyard = isDark ? 'rgba(243,242,238,0.22)' : 'rgba(20,20,19,0.24)';
  const fpFab = isDark ? 'rgba(243,242,238,0.14)' : 'rgba(20,20,19,0.14)';
  const fpSmdPad = isDark ? '#D95338' : '#C84628';
  const fpThtRing = isDark ? '#C9B38C' : '#8A7348';
  const fpHole = isDark ? '#141413' : '#FAF9F7';

  const baseStroke = Math.max(parsed.unitWidth * 0.0055, 0.08);
  const labelFontSize = Math.max(parsed.unitWidth * 0.024, 0.45);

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
            const isLeft = el.angle === 0;
            const isRight = el.angle === 180;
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
                <circle cx={x1} cy={y1} r={sw * 1.45} fill={symPinDot} />
                {showLabels && el.pinNumber && (
                  <text
                    x={(x1 + x2) / 2}
                    y={(y1 + y2) / 2 - sw * 2.2}
                    textAnchor="middle"
                    fill={symPinDot}
                    fontSize={labelFontSize * 0.85}
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {el.pinNumber}
                  </text>
                )}
                {showLabels && el.pinName && el.pinName !== '~' && (
                  <text
                    x={isLeft ? x2 + labelFontSize * 0.5 : isRight ? x2 - labelFontSize * 0.5 : x2}
                    y={y2 + labelFontSize * 0.3}
                    textAnchor={isLeft ? 'start' : isRight ? 'end' : 'middle'}
                    fill={symLabelColor}
                    fontSize={labelFontSize * 0.9}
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
                return (
                  <line
                    key={`cf-${idx}`}
                    x1={s.x1}
                    y1={s.y1}
                    x2={s.x2}
                    y2={s.y2}
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeDasharray={dash}
                  />
                );
              }
              if (s.kind === 'rect') {
                return (
                  <rect
                    key={`cf-${idx}`}
                    x={s.x1}
                    y={s.y1}
                    width={(s.x2 || 0) - (s.x1 || 0)}
                    height={(s.y2 || 0) - (s.y1 || 0)}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeDasharray={dash}
                  />
                );
              }
              if (s.kind === 'circle') {
                return (
                  <circle
                    key={`cf-${idx}`}
                    cx={s.cx}
                    cy={s.cy}
                    r={s.r}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeDasharray={dash}
                  />
                );
              }
              if (s.kind === 'arc') {
                return (
                  <path
                    key={`cf-${idx}`}
                    d={s.d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeDasharray={dash}
                  />
                );
              }
              if (s.kind === 'poly') {
                return (
                  <polygon
                    key={`cf-${idx}`}
                    points={s.pts}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={sw}
                    strokeDasharray={dash}
                  />
                );
              }
              return null;
            })}

          {/* Layer 2: Copper Pads (SMD & THT) */}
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

            return (
              <g key={`pad-${idx}`} transform={transform}>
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

                {showLabels && pad.number && (
                  <text
                    x={pad.x}
                    y={pad.y + Math.min(pad.w, pad.h) * 0.16}
                    textAnchor="middle"
                    fill={isTht ? fpSilk : '#FFFFFF'}
                    fontSize={Math.max(Math.min(pad.w, pad.h) * 0.45, 0.25)}
                    fontWeight="500"
                    fontFamily="Instrument Sans, sans-serif"
                  >
                    {pad.number}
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
                return (
                  <line
                    key={`sk-${idx}`}
                    x1={s.x1}
                    y1={s.y1}
                    x2={s.x2}
                    y2={s.y2}
                    stroke={fpSilk}
                    strokeWidth={sw}
                    strokeLinecap="round"
                  />
                );
              }
              if (s.kind === 'rect') {
                return (
                  <rect
                    key={`sk-${idx}`}
                    x={s.x1}
                    y={s.y1}
                    width={(s.x2 || 0) - (s.x1 || 0)}
                    height={(s.y2 || 0) - (s.y1 || 0)}
                    fill={s.filled ? fpSilk : 'none'}
                    stroke={fpSilk}
                    strokeWidth={sw}
                  />
                );
              }
              if (s.kind === 'circle') {
                return (
                  <circle
                    key={`sk-${idx}`}
                    cx={s.cx}
                    cy={s.cy}
                    r={s.r}
                    fill={s.filled ? fpSilk : 'none'}
                    stroke={fpSilk}
                    strokeWidth={sw}
                  />
                );
              }
              if (s.kind === 'arc') {
                return (
                  <path
                    key={`sk-${idx}`}
                    d={s.d}
                    fill="none"
                    stroke={fpSilk}
                    strokeWidth={sw}
                    strokeLinecap="round"
                  />
                );
              }
              if (s.kind === 'poly') {
                return (
                  <polygon
                    key={`sk-${idx}`}
                    points={s.pts}
                    fill={s.filled ? fpSilk : 'none'}
                    stroke={fpSilk}
                    strokeWidth={sw}
                  />
                );
              }
              return null;
            })}
        </>
      )}
    </svg>
  );
}
