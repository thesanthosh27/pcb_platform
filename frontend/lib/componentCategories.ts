export const COMPONENT_CATEGORIES = [
  'Microcontrollers',
  'Integrated Circuits (ICs)',
  'Transistors',
  'Diodes',
  'Resistors',
  'Capacitors',
  'Displays',
  'Sensors',
  'Connectors & Modules',
  'Other',
] as const;

export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];

export const MOUNTING_TYPES = [
  'SMD',
  'THT',
  'SMD & THT',
  'Module',
  'Unspecified',
] as const;

export type MountingType = (typeof MOUNTING_TYPES)[number];

export const PACKAGE_MOUNTING_TYPES = ['SMD', 'THT'] as const;

export const KICAD_VERSIONS = [
  'KiCad 8+',
  'KiCad 7 / 8',
  'KiCad 6+',
  'KiCad 5+',
] as const;

export const SPEC_PRESETS = [
  'Supply Voltage',
  'Operating Temp',
  'Interface',
  'Current Rating',
] as const;

export interface ComponentPackageRecord {
  id: number | string;
  component_id: number | string;
  package_name: string;
  symbol_preview_url?: string | null;
  footprint_preview_url?: string | null;
  symbol_file_url?: string | null;
  footprint_file_url?: string | null;
  mounting_type?: string | null;
  pin_count?: number | null;
  pitch_mm?: string | null;
  dimensions?: string | null;
  step_file_url?: string | null;
  created_at?: string | null;
}

export interface ComponentRecord {
  id: number | string;
  name: string;
  description: string;
  tags: string;
  category?: string | null;
  mpn?: string | null;
  manufacturer?: string | null;
  mounting_type?: string | null;
  pin_count?: number | null;
  datasheet_url?: string | null;
  step_file_url?: string | null;
  kicad_version?: string | null;
  is_verified?: boolean | null;
  download_count?: number | null;
  specs?: Record<string, string> | null;
  component_image_url?: string | null;
  symbol_preview_url?: string | null;
  footprint_preview_url?: string | null;
  symbol_file_url?: string | null;
  footprint_file_url?: string | null;
}

export function normalizeCategory(category?: string | null): ComponentCategory {
  if (!category) return 'Other';
  const trimmed = category.trim();
  const match = COMPONENT_CATEGORIES.find(
    (c) => c.toLowerCase() === trimmed.toLowerCase()
  );
  return match || 'Other';
}

export function normalizeMountingType(mounting?: string | null): MountingType {
  if (!mounting) return 'Unspecified';
  const trimmed = mounting.trim().toLowerCase();
  const match = MOUNTING_TYPES.find((m) => m.toLowerCase() === trimmed);
  return match || 'Unspecified';
}

export function normalizeSpecs(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    if (v === null || v === undefined) continue;
    const cleanVal = String(v).trim();
    if (cleanVal) {
      result[cleanKey] = cleanVal;
    }
  }
  return result;
}

export function extractPcbStoragePath(url: string | null | undefined): string | null {
  if (!url) return null;
  const parts = url.split('/pcb_components/');
  return parts.length > 1 ? decodeURIComponent(parts[1].split('?')[0]) : null;
}

export function getMountingBadgeClass(mounting?: string | null): string {
  const m = normalizeMountingType(mounting);
  switch (m) {
    case 'SMD':
      return 'text-[#141413] border-[#E6E5E0] bg-[#FAF9F7]';
    case 'THT':
      return 'text-[#141413] border-[#D5D4CE] bg-[#F3F2EE]';
    case 'SMD & THT':
      return 'text-[#C84628] border-[#C84628]/40 bg-[#FAF9F7]';
    case 'Module':
      return 'text-[#6E6D68] border-[#E6E5E0] bg-[#FFFFFF]';
    default:
      return 'text-[#6E6D68] border-[#E6E5E0] bg-[#FFFFFF]';
  }
}

export function cleanFileSegment(value: string, fallback = 'component'): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned || fallback;
}
