BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.projects ALTER COLUMN name SET DEFAULT 'Projeto sem nome';
UPDATE public.projects SET name='Projeto sem nome' WHERE name IS NULL;
ALTER TABLE public.projects ALTER COLUMN name SET NOT NULL;
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.projects'::regclass AND conname='projects_name_valid') THEN
  ALTER TABLE public.projects ADD CONSTRAINT projects_name_valid
    CHECK (char_length(name) BETWEEN 1 AND 80 AND name ~ '[^[:space:]]');
 END IF;
END $$;
COMMIT;
