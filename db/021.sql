CREATE TABLE IF NOT EXISTS public.endpoint_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  revision uuid NOT NULL UNIQUE,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous_mode text NOT NULL CHECK (previous_mode IN ('shared', 'individual')),
  previous_runtime text NOT NULL CHECK (previous_runtime IN ('default', 'alternate')),
  previous_legacy text NOT NULL CHECK (previous_legacy IN ('default', 'alternate')),
  current_mode text NOT NULL CHECK (current_mode IN ('shared', 'individual')),
  current_runtime text NOT NULL CHECK (current_runtime IN ('default', 'alternate')),
  current_legacy text NOT NULL CHECK (current_legacy IN ('default', 'alternate')),
  CHECK ((previous_mode, previous_runtime, previous_legacy) <> (current_mode, current_runtime, current_legacy)),
  CHECK (previous_mode <> 'shared' OR previous_runtime = previous_legacy),
  CHECK (current_mode <> 'shared' OR current_runtime = current_legacy),
  FOREIGN KEY (project_id, installation_id)
    REFERENCES public.installations (project_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS endpoint_history_recent
  ON public.endpoint_history (project_id, installation_id, changed_at DESC, id DESC);
