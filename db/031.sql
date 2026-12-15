BEGIN;
-- Keep only a routing label for external mail. The mailbox belongs to the worker.
ALTER TABLE public.notification_attempts
  DROP CONSTRAINT notification_attempts_recipient_check,
  ADD CONSTRAINT notification_attempts_recipient_check
    CHECK (recipient='owner@example.test' OR (recipient='brevo' AND receipt_at IS NULL AND via IS DISTINCT FROM 'receipt'));
COMMIT;
