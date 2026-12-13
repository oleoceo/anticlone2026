BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS alerts_paused boolean NOT NULL DEFAULT false;
ALTER TABLE public.incidents ADD COLUMN IF NOT EXISTS alert_suppressed boolean NOT NULL DEFAULT false;
-- Only initial notifications require a non-suppressed incident.
CREATE UNIQUE INDEX IF NOT EXISTS incident_alert_state_key ON public.incidents(id,alert_suppressed);
ALTER TABLE public.outbox ADD COLUMN IF NOT EXISTS required_suppression boolean
  GENERATED ALWAYS AS (CASE WHEN type='initial' THEN false END) STORED;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.outbox'::regclass AND conname='outbox_initial_allowed') THEN
    ALTER TABLE public.outbox ADD CONSTRAINT outbox_initial_allowed
      FOREIGN KEY (incident_id,required_suppression)
      REFERENCES public.incidents(id,alert_suppressed);
  END IF;
END $$;
COMMIT;
