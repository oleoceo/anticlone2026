BEGIN;
ALTER TABLE public.pages ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.page_pause_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL,
  page_id uuid NOT NULL,
  revision uuid NOT NULL UNIQUE,
  paused boolean NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (project_id,page_id) REFERENCES public.pages(project_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS page_pause_recent ON public.page_pause_history(project_id,page_id,id DESC);
COMMIT;
