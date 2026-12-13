BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS description text;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_constraint
    WHERE conrelid = 'public.projects'::regclass
      AND conname = 'projects_description_length'
  ) THEN
    ALTER TABLE public.projects ADD CONSTRAINT projects_description_length
      CHECK (char_length(description) BETWEEN 1 AND 500);
  END IF;
END $$;
COMMIT;
