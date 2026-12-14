-- T6 • Projeto A no banco descartável, antes do primeiro snapshot.
BEGIN;

INSERT INTO public.projects
    (id, original_origin, name, archived, revision, percentage_revision, policy_revision)
VALUES
    ('a1350000-0000-4000-8000-000000000001', 'http://127.0.0.1:53135', 'Projeto A T6', true,
     'a1350000-0000-4000-8000-000000000002', 'a1350000-0000-4000-8000-000000000003', 'a1350000-0000-4000-8000-000000000004');

INSERT INTO public.installations
    (id, project_id, request_id, distribution_revision, endpoint_revision)
VALUES
    ('a1350000-0000-4000-8000-000000000005', 'a1350000-0000-4000-8000-000000000001', 'a1350000-0000-4000-8000-000000000006', 'a1350000-0000-4000-8000-000000000007', 'a1350000-0000-4000-8000-000000000008');

INSERT INTO public.pages
    (id, project_id, path, revision, first_served_at, last_served_at)
VALUES
    ('a1350000-0000-4000-8000-000000000009', 'a1350000-0000-4000-8000-000000000001', '/vendas', 'a1350000-0000-4000-8000-000000000010',
     '2025-03-01 11:59:00+00', '2025-03-01 11:59:00+00');

INSERT INTO public.page_ctas (id, project_id, page_id, source)
VALUES ('a1350000-0000-4000-8000-000000000011', 'a1350000-0000-4000-8000-000000000001', 'a1350000-0000-4000-8000-000000000009', '/checkout');

INSERT INTO public.cta_history (cta_id, revision, changed_at, name, destination)
VALUES ('a1350000-0000-4000-8000-000000000011', 'a1350000-0000-4000-8000-000000000012', '2025-03-01 11:59:01+00', 'Oferta A', '/checkout/premium');

INSERT INTO public.active_session_links
    (project_id, installation_id, origin, lookup_hash, session_hash, expires_at)
VALUES
    ('a1350000-0000-4000-8000-000000000001', 'a1350000-0000-4000-8000-000000000005', 'http://127.0.0.1:54135',
     repeat('a1350001', 8), repeat('a1350000', 8), statement_timestamp() + interval '24 hours');

-- O gatilho observation_insert cria o job pendente e gera jobs.id automaticamente.
-- installation_id e event_id identificam o job da fixture nos dois snapshots.
INSERT INTO public.observations
    (installation_id, source, event_id, received_at, session_hash, payload)
VALUES
    ('a1350000-0000-4000-8000-000000000005', 'runtime', 'a1350000-0000-4000-8000-000000000013', '2025-03-01 12:00:00+00', repeat('a1350000', 8),
     jsonb_build_object(
         'schemaVersion', 1, 'artifactVersion', '1.1.0', 'source', 'runtime',
         'installationId', 'a1350000-0000-4000-8000-000000000005',
         'eventId', 'a1350000-0000-4000-8000-000000000013',
         'context', 'http', 'origin', 'http://127.0.0.1:54135', 'pagePath', '/vendas'
     ));

INSERT INTO public.incidents (id, project_id, hostname, opened_at)
VALUES ('a1350000-0000-4000-8000-000000000014', 'a1350000-0000-4000-8000-000000000001', '127.0.0.1', '2025-03-01 12:00:01+00');

INSERT INTO public.incident_evidence
    (project_id, incident_id, installation_id, source, event_id,
     page_id, page_checked_at, page_served, page_archived)
VALUES
    ('a1350000-0000-4000-8000-000000000001', 'a1350000-0000-4000-8000-000000000014', 'a1350000-0000-4000-8000-000000000005', 'runtime', 'a1350000-0000-4000-8000-000000000013',
     'a1350000-0000-4000-8000-000000000009', '2025-03-01 12:00:01+00', true, false);

INSERT INTO public.outbox
    (id, incident_id, installation_id, type, created_at, attempted_at, sent_at)
VALUES
    ('a1350000-0000-4000-8000-000000000015', 'a1350000-0000-4000-8000-000000000014', 'a1350000-0000-4000-8000-000000000005', 'initial',
     '2025-03-01 12:00:01+00', '2025-03-01 12:00:02+00', '2025-03-01 12:00:03+00');

INSERT INTO public.notification_attempts
    (outbox_id, token, recipient, attempted_at, state, via)
VALUES
    ('a1350000-0000-4000-8000-000000000015', 'a1350000-0000-4000-8000-000000000016', 'owner@example.test', '2025-03-01 12:00:02+00', 'accepted', 'smtp');

COMMIT;
