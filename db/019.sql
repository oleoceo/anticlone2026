ALTER TABLE public.installations
  ADD COLUMN IF NOT EXISTS endpoint_mode text NOT NULL DEFAULT 'shared'
    CHECK (endpoint_mode IN ('shared', 'individual')),
  ADD COLUMN IF NOT EXISTS runtime_endpoint text NOT NULL DEFAULT 'default'
    CHECK (runtime_endpoint IN ('default', 'alternate')),
  ADD COLUMN IF NOT EXISTS legacy_endpoint text NOT NULL DEFAULT 'default'
    CHECK (legacy_endpoint IN ('default', 'alternate'))
    CHECK (endpoint_mode <> 'shared' OR runtime_endpoint = legacy_endpoint),
  ADD COLUMN IF NOT EXISTS endpoint_revision uuid NOT NULL DEFAULT gen_random_uuid();
