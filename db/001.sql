BEGIN;
SET LOCAL search_path = public, pg_catalog;

CREATE TABLE IF NOT EXISTS projects (
    id uuid PRIMARY KEY,
    original_origin text NOT NULL CHECK (btrim(original_origin) <> '')
);

CREATE TABLE IF NOT EXISTS installations (
    id uuid PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES projects (id)
);
CREATE INDEX IF NOT EXISTS installations_project_idx ON installations (project_id);

CREATE TABLE IF NOT EXISTS observations (
    installation_id uuid REFERENCES installations (id),
    source text CHECK (source IN ('runtime', 'legacy')),
    event_id uuid,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (installation_id, source, event_id)
);

CREATE TABLE IF NOT EXISTS jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    installation_id uuid NOT NULL,
    source text NOT NULL,
    event_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'leased', 'done', 'quarantined')),
    available_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    lease_token uuid,
    lease_until timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    CHECK (attempts BETWEEN 0 AND max_attempts),
    CHECK (status <> 'pending' OR attempts < max_attempts),
    CHECK ((status = 'leased') = (lease_token IS NOT NULL)),
    CHECK ((status = 'leased') = (lease_until IS NOT NULL)),
    UNIQUE (installation_id, source, event_id),
    FOREIGN KEY (installation_id, source, event_id)
        REFERENCES observations (installation_id, source, event_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS jobs_pending_idx ON jobs (available_at, id)
    WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS jobs_leased_idx ON jobs (lease_until)
    WHERE status = 'leased';

CREATE OR REPLACE FUNCTION enqueue_observation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.jobs (installation_id, source, event_id)
    VALUES (NEW.installation_id, NEW.source, NEW.event_id);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER observation_insert
AFTER INSERT ON observations
FOR EACH ROW EXECUTE FUNCTION enqueue_observation();

-- A aplicação fornece hostname ASCII (IDNA), sem porta ou caminho.
CREATE TABLE IF NOT EXISTS incidents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id),
    hostname text NOT NULL CHECK (hostname <> '' AND hostname !~ '[[:space:]/]'),
    opened_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    closed_at timestamptz CHECK (closed_at >= opened_at),
    CHECK (rtrim(hostname, '.') <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS incidents_active_host_idx
    ON incidents (project_id, lower(rtrim(hostname, '.') COLLATE "C"))
    WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS outbox (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id uuid NOT NULL REFERENCES incidents (id),
    type text NOT NULL DEFAULT 'initial' CHECK (btrim(type) <> ''),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    sent_at timestamptz,
    UNIQUE (incident_id, type)
);

COMMIT;
