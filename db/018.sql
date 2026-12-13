CREATE TABLE IF NOT EXISTS public.distribution_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  revision uuid NOT NULL UNIQUE,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous_bootstrap text NOT NULL CHECK (previous_bootstrap IN ('alias', '1.0.0', '1.1.0')),
  previous_legacy text NOT NULL CHECK (previous_legacy IN ('alias', '1.0.0', '1.1.0')),
  current_bootstrap text NOT NULL CHECK (current_bootstrap IN ('alias', '1.0.0', '1.1.0')),
  current_legacy text NOT NULL CHECK (current_legacy IN ('alias', '1.0.0', '1.1.0')),
  CHECK ((previous_bootstrap, previous_legacy) <> (current_bootstrap, current_legacy)),
  FOREIGN KEY (project_id, installation_id)
    REFERENCES public.installations (project_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS distribution_history_recent
  ON public.distribution_history (project_id, installation_id, changed_at DESC, id DESC);
