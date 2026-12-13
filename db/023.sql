BEGIN;
ALTER TABLE public.observations
  ADD COLUMN IF NOT EXISTS session_hash text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='observations_session_hash_check' AND conrelid='public.observations'::regclass) THEN
    ALTER TABLE public.observations ADD CONSTRAINT observations_session_hash_check
      CHECK (session_hash IS NULL OR session_hash ~ '^[0-9a-f]{64}$');
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS observations_session_hash_idx
  ON public.observations (installation_id, session_hash)
  WHERE session_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.active_session_links (
  project_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  origin text NOT NULL,
  lookup_hash text NOT NULL CHECK (lookup_hash ~ '^[0-9a-f]{64}$'),
  session_hash text NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, installation_id, origin, lookup_hash),
  FOREIGN KEY (project_id, installation_id)
    REFERENCES public.installations(project_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS active_session_links_expiry_idx
  ON public.active_session_links (expires_at);
COMMIT;
