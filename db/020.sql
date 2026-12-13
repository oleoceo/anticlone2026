BEGIN;
CREATE TABLE IF NOT EXISTS public.notification_attempts (
    outbox_id uuid PRIMARY KEY REFERENCES public.outbox(id) ON DELETE CASCADE,
    token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    recipient text NOT NULL CHECK (recipient='owner@example.test'),
    attempted_at timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'pending',
    receipt_at timestamptz,
    via text CHECK (via IN ('smtp','receipt')),
    stage text CHECK (stage IN ('greeting','mail','recipient','data','final')),
    smtp_code integer CHECK (smtp_code BETWEEN 400 AND 599),
    reason text CHECK (reason IN ('transport','interrupted','unknown')),
    CHECK (state IN ('pending','accepted','rejected','uncertain')),
    CHECK ((state='accepted') = (via IS NOT NULL)),
    CHECK ((state='rejected') = (stage IS NOT NULL)),
    CHECK ((state='rejected') = (smtp_code IS NOT NULL)),
    CHECK ((state='uncertain') = (reason IS NOT NULL)),
    CHECK (state <> 'rejected' OR receipt_at IS NULL),
    CHECK (via IS DISTINCT FROM 'receipt' OR receipt_at IS NOT NULL)
);
COMMIT;
