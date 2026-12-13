BEGIN;
ALTER TABLE public.outbox
    ADD COLUMN IF NOT EXISTS installation_id uuid REFERENCES public.installations (id),
    ADD COLUMN IF NOT EXISTS attempted_at timestamptz;
COMMIT;
