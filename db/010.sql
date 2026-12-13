BEGIN;
CREATE TABLE IF NOT EXISTS public.pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 256 AND left(path,1)='/'
    AND path IS NFC NORMALIZED
    AND path ~ '^/[[:alnum:]_./-]*$'
    AND path !~ '//|/[.]{1,2}(/|$)'),
  UNIQUE(project_id,path)
);
COMMIT;
