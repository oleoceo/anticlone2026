BEGIN;
ALTER TABLE public.installations
    ADD COLUMN IF NOT EXISTS request_id uuid,
    ADD COLUMN IF NOT EXISTS name text
        CHECK (char_length(name) BETWEEN 1 AND 80 AND name ~ '[^[:space:]]');

-- Inserts antigos continuam com request_id NULL, sem disputar a mesma chave.
CREATE UNIQUE INDEX IF NOT EXISTS installations_project_request_key
    ON public.installations (project_id, request_id);
COMMIT;
