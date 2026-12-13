BEGIN;
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS first_served_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_served_at timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.pages'::regclass AND conname='pages_served_order') THEN
    ALTER TABLE public.pages ADD CONSTRAINT pages_served_order CHECK (
      (first_served_at IS NULL AND last_served_at IS NULL) OR
      (first_served_at IS NOT NULL AND last_served_at IS NOT NULL AND first_served_at <= last_served_at)
    );
  END IF;
END $$;
COMMIT;
