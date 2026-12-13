BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS incident_project_key ON public.incidents (project_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS installation_project_key ON public.installations (project_id,id);

CREATE TABLE IF NOT EXISTS public.incident_evidence (
    project_id uuid NOT NULL,
    incident_id uuid NOT NULL,
    installation_id uuid,
    source text,
    event_id uuid,
    FOREIGN KEY (project_id,incident_id) REFERENCES public.incidents(project_id,id) ON DELETE CASCADE,
    FOREIGN KEY (project_id,installation_id) REFERENCES public.installations(project_id,id) ON DELETE CASCADE,
    PRIMARY KEY (installation_id, source, event_id),
    FOREIGN KEY (installation_id, source, event_id)
        REFERENCES public.observations (installation_id, source, event_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS incident_evidence_incident_idx
    ON public.incident_evidence (incident_id);

COMMIT;
