BEGIN;
CREATE TABLE IF NOT EXISTS public.page_ctas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  page_id uuid NOT NULL,
  source text NOT NULL CHECK (source IN ('/checkout','/checkout/basico','/checkout/premium')),
  UNIQUE(project_id,page_id,source),
  FOREIGN KEY(project_id,page_id) REFERENCES public.pages(project_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS public.cta_history (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cta_id uuid NOT NULL REFERENCES public.page_ctas(id) ON DELETE CASCADE,
  revision uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80 AND btrim(name) <> ''),
  destination text NOT NULL CHECK (destination IN ('/checkout','/checkout/basico','/checkout/premium'))
);
CREATE INDEX IF NOT EXISTS cta_history_recent ON public.cta_history(cta_id,seq DESC);
COMMIT;
