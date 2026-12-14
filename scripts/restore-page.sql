-- T6 • Somente no PG17 descartável, antes do dump.
BEGIN;

-- Projeto B, instalação e página irmã sobrevivem à exclusão de /vendas.
INSERT INTO public.projects
    (id, original_origin, name, archived, revision, percentage_revision, policy_revision)
VALUES
    ('c1350000-0000-4000-8000-000000000001', 'http://127.0.0.1:53136', 'Projeto B T6', false,
     'c1350000-0000-4000-8000-000000000004', 'c1350000-0000-4000-8000-000000000005',
     'c1350000-0000-4000-8000-000000000006');

INSERT INTO public.installations (id, project_id, distribution_revision, endpoint_revision)
VALUES
    ('c1350000-0000-4000-8000-000000000003', 'c1350000-0000-4000-8000-000000000001',
     'c1350000-0000-4000-8000-000000000007', 'c1350000-0000-4000-8000-000000000008');

INSERT INTO public.pages
    (id, project_id, path, revision, archived, paused, first_served_at, last_served_at)
VALUES
    ('c1350000-0000-4000-8000-000000000002', 'c1350000-0000-4000-8000-000000000001',
     '/', 'c1350000-0000-4000-8000-000000000009', false, false,
     '2025-03-01 11:00:00+00', '2025-03-01 11:00:00+00'),
    ('b1350000-0000-4000-8000-000000000001', 'c1350000-0000-4000-8000-000000000001',
     '/vendas', 'b1350000-0000-4000-8000-000000000002', true, true,
     '2025-03-01 11:01:00+00', '2025-03-01 11:01:00+00');

INSERT INTO public.page_ctas (id, project_id, page_id, source)
VALUES
    ('b1350000-0000-4000-8000-000000000003', 'c1350000-0000-4000-8000-000000000001',
     'b1350000-0000-4000-8000-000000000001', '/checkout');

INSERT INTO public.cta_history (cta_id, revision, changed_at, name, destination)
VALUES
    ('b1350000-0000-4000-8000-000000000003', 'b1350000-0000-4000-8000-000000000004',
     '2025-03-01 11:02:00+00', 'Oferta T6', '/checkout/premium');

INSERT INTO public.page_pause_history (project_id, page_id, revision, paused, changed_at)
VALUES
    ('c1350000-0000-4000-8000-000000000001', 'b1350000-0000-4000-8000-000000000001',
     'b1350000-0000-4000-8000-000000000005', true, '2025-03-01 11:03:00+00');

INSERT INTO public.incidents (id, project_id, hostname, opened_at)
VALUES
    ('b1350000-0000-4000-8000-000000000006', 'c1350000-0000-4000-8000-000000000001',
     'vendas-t6.test', '2025-03-01 12:00:00+00');

INSERT INTO public.observations (installation_id, source, event_id, received_at, payload)
SELECT id, 'runtime', 'b1350000-0000-4000-8000-000000000007', '2025-03-01 12:00:00+00',
       jsonb_build_object(
           'schemaVersion', 1, 'installationId', id, 'source', 'runtime',
           'eventId', 'b1350000-0000-4000-8000-000000000007',
           'artifactVersion', '1.1.0', 'context', 'https',
           'origin', 'https://vendas-t6.test', 'pagePath', '/vendas')
FROM public.installations
WHERE id = 'c1350000-0000-4000-8000-000000000003'
  AND project_id = 'c1350000-0000-4000-8000-000000000001';
INSERT INTO public.incident_evidence
    (project_id, incident_id, installation_id, source, event_id,
     page_id, page_checked_at, page_served, page_archived)
VALUES
    ('c1350000-0000-4000-8000-000000000001', 'b1350000-0000-4000-8000-000000000006',
     'c1350000-0000-4000-8000-000000000003', 'runtime', 'b1350000-0000-4000-8000-000000000007',
     'b1350000-0000-4000-8000-000000000001', '2025-03-01 12:00:01+00', true, true);

COMMIT;
