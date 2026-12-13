CREATE TABLE IF NOT EXISTS public.authorized_paths (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id),
  origin text NOT NULL CHECK (
    origin ~ '^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}$'
    AND origin <> 'http://127.0.0.1:80'
    AND substring(origin FROM ':([0-9]{1,5})$')::int BETWEEN 1 AND 65535
  ),
  path text NOT NULL CHECK (path IN ('/', '/vendas')),
  UNIQUE (project_id, origin, path)
);
