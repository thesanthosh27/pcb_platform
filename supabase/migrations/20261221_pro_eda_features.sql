-- ==============================================================================
-- Migration: Pro EDA Library Features (SnapEDA / LCSC / JLCPCB-grade Metadata)
-- File: supabase/migrations/20261221_pro_eda_features.sql
-- Description:
--   1. Adds engineering metadata columns to public.components (all nullable or
--      defaulted for 100% backward compatibility with existing rows).
--   2. Adds per-package engineering columns to public.component_packages.
--   3. Creates atomic RPC function public.increment_component_download(comp_id BIGINT).
--   4. Adds indexes for fast parametric filtering and sorting.
--   5. Backfills mpn and infers mounting_type safely using PostgreSQL \y word boundaries.
--   6. Reloads PostgREST schema cache.
-- ==============================================================================

-- 1. Engineering columns on public.components
ALTER TABLE public.components
  ADD COLUMN IF NOT EXISTS mpn TEXT,
  ADD COLUMN IF NOT EXISTS manufacturer TEXT,
  ADD COLUMN IF NOT EXISTS mounting_type TEXT NOT NULL DEFAULT 'Unspecified',
  ADD COLUMN IF NOT EXISTS pin_count INTEGER,
  ADD COLUMN IF NOT EXISTS datasheet_url TEXT,
  ADD COLUMN IF NOT EXISTS step_file_url TEXT,
  ADD COLUMN IF NOT EXISTS kicad_version TEXT NOT NULL DEFAULT 'KiCad 8+',
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS download_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS specs JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Per-package engineering columns on public.component_packages
ALTER TABLE public.component_packages
  ADD COLUMN IF NOT EXISTS mounting_type TEXT,
  ADD COLUMN IF NOT EXISTS pin_count INTEGER,
  ADD COLUMN IF NOT EXISTS pitch_mm TEXT,
  ADD COLUMN IF NOT EXISTS dimensions TEXT,
  ADD COLUMN IF NOT EXISTS step_file_url TEXT;

-- 3. Helpful indexes for parametric filtering and sorting
CREATE INDEX IF NOT EXISTS idx_components_mounting_type
  ON public.components (mounting_type);

CREATE INDEX IF NOT EXISTS idx_components_download_count
  ON public.components (download_count DESC);

CREATE INDEX IF NOT EXISTS idx_components_pin_count
  ON public.components (pin_count);

CREATE INDEX IF NOT EXISTS idx_components_mpn
  ON public.components (mpn);

-- 4. Atomic download counter RPC (safe for anon / authenticated / service_role)
CREATE OR REPLACE FUNCTION public.increment_component_download(comp_id BIGINT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_count INTEGER;
BEGIN
  UPDATE public.components
  SET download_count = COALESCE(download_count, 0) + 1
  WHERE id = comp_id
  RETURNING download_count INTO new_count;

  RETURN COALESCE(new_count, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_component_download(BIGINT) TO anon, authenticated, service_role;

-- 5. Safe, non-destructive backfill for existing rows
--    5a. Populate MPN from name when blank
UPDATE public.components
SET mpn = name
WHERE mpn IS NULL OR BTRIM(mpn) = '';

--    5b. Infer mounting_type from name, tags, and description where 'Unspecified'
UPDATE public.components
SET mounting_type = CASE
  -- Both SMD & THT explicitly mentioned
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ysmd\y|\ysmt\y|soic|ssop|vsop|tssop|qfp|lqfp|tqfp|qfn|bga|sot-?\d+|0402|0603|0805|1206)'
   AND CONCAT_WS(' ', name, tags, description) ~* '(\ytht\y|through[- ]?hole|\ydip-?\d*\y|\ypdip\y|to-?220|to-?92|axial|radial)'
    THEN 'SMD & THT'

  -- Dev boards / breakout modules
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(devkit|breakout|\ymodule\y|arduino\s+(uno|nano|mega)|nodemcu|esp32.*dev|display\s+module|relay\s+module|sensor\s+module)'
    THEN 'Module'

  -- Surface Mount (SMD)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ysmd\y|\ysmt\y|surface[- ]?mount|soic|sop-?\d+|ssop|vsop|tssop|msop|qfp|lqfp|tqfp|qfn|dfn|bga|sot-?\d+|sod-?\d+|sc-?70|to-?252|dpak|to-?263|d2pak|0201|0402|0603|0805|1206|1210|2512)'
    THEN 'SMD'

  -- Through-Hole (THT)
  WHEN CONCAT_WS(' ', name, tags, description) ~* '(\ytht\y|through[- ]?hole|\ydip-?\d*\y|\ypdip\y|to-?220|to-?92|to-?126|to-?3p|do-?41|do-?201|axial|radial|pin\s*header|screw\s*terminal|barrel\s*jack)'
    THEN 'THT'

  ELSE 'Unspecified'
END
WHERE mounting_type IS NULL OR mounting_type = 'Unspecified';

-- 6. Reload PostgREST schema cache so new columns & RPC are immediately available
NOTIFY pgrst, 'reload schema';
