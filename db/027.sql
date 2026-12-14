BEGIN;
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS cta_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS cta_counts integer[] CHECK (
    array_dims(cta_counts) IS NOT DISTINCT FROM '[1:3]'
    AND array_position(cta_counts,NULL) IS NULL AND 0 <= ALL(cta_counts)
    OR cta_counts IS NULL
  );
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.pages'::regclass AND conname='pages_cta_snapshot') THEN
    ALTER TABLE public.pages ADD CONSTRAINT pages_cta_snapshot
      CHECK ((cta_checked_at IS NULL) = (cta_counts IS NULL));
  END IF;
END $$;
COMMIT;
