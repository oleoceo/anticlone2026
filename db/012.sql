BEGIN;
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS name text CHECK (char_length(name) BETWEEN 1 AND 80 AND name ~ '[^[:space:]]' AND name IS NFC NORMALIZED),
  ADD COLUMN IF NOT EXISTS revision uuid NOT NULL DEFAULT gen_random_uuid();
COMMIT;
