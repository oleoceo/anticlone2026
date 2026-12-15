BEGIN;
CREATE TABLE IF NOT EXISTS public.installation_https (
  project_id uuid NOT NULL,
  installation_id uuid PRIMARY KEY,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  first_url text NOT NULL CHECK (length(first_url) BETWEEN 10 AND 512 AND first_url LIKE 'https://%'),
  second_url text NOT NULL CHECK (length(second_url) BETWEEN 10 AND 512 AND second_url LIKE 'https://%' AND first_url<>second_url),
  shared boolean NOT NULL,
  main_target smallint NOT NULL CHECK (main_target IN (1,2)),
  extra_target smallint NOT NULL CHECK (extra_target IN (1,2) AND (NOT shared OR main_target=extra_target)),
  FOREIGN KEY(project_id,installation_id) REFERENCES public.installations(project_id,id) ON DELETE CASCADE
);
COMMIT;
