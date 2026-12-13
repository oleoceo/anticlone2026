\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = public, pg_catalog;

DO $test$
DECLARE
    p uuid := gen_random_uuid();
    other_p uuid := gen_random_uuid();
    a uuid := gen_random_uuid();
    b uuid := gen_random_uuid();
    e uuid := gen_random_uuid();
    incident uuid;
    body jsonb := '{"empty":"","unknown":null}';
BEGIN
    INSERT INTO projects VALUES (p, 'https://original.test:8443'), (other_p, 'https://other.test');
    INSERT INTO installations VALUES (a, p), (b, other_p);
    BEGIN
        INSERT INTO installations VALUES (gen_random_uuid(), gen_random_uuid());
        RAISE EXCEPTION 'Projeto inexistente aceito';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO observations (installation_id, source, event_id, payload)
    VALUES (a, 'runtime', e, body), (a, 'legacy', e, body), (b, 'runtime', e, body);

    INSERT INTO observations (installation_id, source, event_id, payload)
    VALUES (a, 'runtime', e, body) ON CONFLICT DO NOTHING;
    IF FOUND THEN RAISE EXCEPTION 'Repetição inserida'; END IF;

    BEGIN
        INSERT INTO observations (installation_id, source, event_id, payload)
        VALUES (a, 'runtime', e, '{}');
        RAISE EXCEPTION 'Colisão aceita';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    IF (SELECT count(*) FROM observations WHERE installation_id IN (a,b)
        AND payload = body AND received_at IS NOT NULL) <> 3
       OR (SELECT count(*) FROM jobs WHERE installation_id IN (a,b)
        AND event_id = e AND status = 'pending' AND attempts = 0) <> 3 THEN
        RAISE EXCEPTION 'Conteúdo ou enfileiramento incorreto';
    END IF;

    BEGIN
        INSERT INTO observations (installation_id, source, event_id, payload)
        VALUES (a, 'invalid', e, body);
        RAISE EXCEPTION 'Fonte inválida aceita';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO jobs (installation_id, source, event_id) VALUES (b, 'legacy', e);
        RAISE EXCEPTION 'Trabalho órfão aceito';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        UPDATE jobs SET status = 'leased' WHERE installation_id = a;
        RAISE EXCEPTION 'Lease incompleto aceito';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    INSERT INTO incidents (project_id, hostname) VALUES (p, 'copy.test') RETURNING id INTO incident;
    BEGIN
        INSERT INTO incidents (project_id, hostname) VALUES (p, 'COPY.test.');
        RAISE EXCEPTION 'Incidente ativo duplicado';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    INSERT INTO incidents (project_id, hostname) VALUES (other_p, 'copy.test');
    UPDATE incidents SET closed_at = clock_timestamp() WHERE id = incident;
    INSERT INTO incidents (project_id, hostname) VALUES (p, 'copy.test');

    INSERT INTO outbox (incident_id) VALUES (incident);
    BEGIN
        INSERT INTO outbox (incident_id, type) VALUES (incident, 'initial');
        RAISE EXCEPTION 'Alerta inicial duplicado';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    DELETE FROM observations WHERE installation_id = a;
    IF EXISTS (SELECT FROM jobs WHERE installation_id = a)
       OR NOT EXISTS (SELECT FROM jobs WHERE installation_id = b) THEN
        RAISE EXCEPTION 'Expurgo de trabalhos incorreto';
    END IF;
END;
$test$;
ROLLBACK;
