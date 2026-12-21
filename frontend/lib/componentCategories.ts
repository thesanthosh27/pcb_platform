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

export interface ComponentPackageRecord {
  id: number | string;
  component_id: number | string;
  package_name: string;
  symbol_preview_url?: string | null;
  footprint_preview_url?: string | null;
  symbol_file_url?: string | null;
  footprint_file_url?: string | null;
  created_at?: string | null;
}

export interface ComponentRecord {
  id: number | string;
  name: string;
  description: string;
  tags: string;
  category?: string | null;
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
