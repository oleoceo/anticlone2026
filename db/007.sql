BEGIN;
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS ticket_cents integer,
  ADD COLUMN IF NOT EXISTS conversion_bps integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.projects'::regclass AND conname='projects_ticket_range') THEN
    ALTER TABLE public.projects ADD CONSTRAINT projects_ticket_range CHECK (ticket_cents BETWEEN 0 AND 999999999);
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.projects'::regclass AND conname='projects_conversion_range') THEN
    ALTER TABLE public.projects ADD CONSTRAINT projects_conversion_range CHECK (conversion_bps BETWEEN 0 AND 10000);
  END IF;
END $$;
COMMIT;
