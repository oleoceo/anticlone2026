BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS policy_revision uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS policies_saved boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.policy_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  revision uuid NOT NULL UNIQUE,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  page_enabled boolean NOT NULL,
  page_paused boolean NOT NULL,
  page_destination text CHECK(page_destination IN ('/', '/vendas')),
  conversion_enabled boolean NOT NULL,
  conversion_paused boolean NOT NULL,
  conversion_destination text CHECK(conversion_destination IN ('/', '/vendas')),
  CHECK(NOT page_enabled OR page_destination IS NOT NULL),
  CHECK(NOT conversion_enabled OR conversion_destination IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS policy_history_recent ON public.policy_history(project_id,id DESC);
COMMIT;
