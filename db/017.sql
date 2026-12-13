ALTER TABLE public.installations
  ADD COLUMN IF NOT EXISTS bootstrap_route text NOT NULL DEFAULT 'alias'
    CHECK (bootstrap_route IN ('alias', '1.0.0', '1.1.0')),
  ADD COLUMN IF NOT EXISTS legacy_route text NOT NULL DEFAULT 'alias'
    CHECK (legacy_route IN ('alias', '1.0.0', '1.1.0')),
  ADD COLUMN IF NOT EXISTS distribution_revision uuid NOT NULL DEFAULT gen_random_uuid();
