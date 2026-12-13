BEGIN;

ALTER TABLE public.incident_evidence
  ADD COLUMN IF NOT EXISTS page_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS page_id uuid,
  ADD COLUMN IF NOT EXISTS page_served boolean,
  ADD COLUMN IF NOT EXISTS page_archived boolean;

CREATE UNIQUE INDEX IF NOT EXISTS pages_project_id_key ON public.pages (project_id, id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.incident_evidence'::regclass
                 AND conname='incident_evidence_page_snapshot') THEN
    ALTER TABLE public.incident_evidence ADD CONSTRAINT incident_evidence_page_snapshot CHECK (
      (page_id IS NULL AND page_served IS NULL AND page_archived IS NULL) OR
      (page_checked_at IS NOT NULL AND page_id IS NOT NULL
       AND page_served IS NOT NULL AND page_archived IS NOT NULL)
    );
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.incident_evidence'::regclass
                 AND conname='incident_evidence_page_fk') THEN
    ALTER TABLE public.incident_evidence ADD CONSTRAINT incident_evidence_page_fk
      FOREIGN KEY (project_id, page_id) REFERENCES public.pages (project_id, id);
  END IF;
END $$;

COMMIT;
