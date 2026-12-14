-- T6 • Histórico sintético anterior ao arquivamento. As duas páginas de B
-- compartilham o vínculo para que a exclusão de /vendas não apague a irmã.
BEGIN;
INSERT INTO public.active_session_links
    (project_id, installation_id, origin, lookup_hash, session_hash, expires_at)
VALUES
    ('c1350000-0000-4000-8000-000000000001', 'c1350000-0000-4000-8000-000000000003',
     'http://127.0.0.1:54136', repeat('c1350001', 8), repeat('c1350000', 8),
     statement_timestamp() + interval '24 hours');

WITH fixtures(attempt_id, page_id, session_hash) AS (
    VALUES
        ('a1350000-0000-4000-8000-000000000021'::uuid, 'a1350000-0000-4000-8000-000000000009'::uuid, repeat('a1350000', 8)),
        ('b1350000-0000-4000-8000-000000000021', 'b1350000-0000-4000-8000-000000000001', repeat('c1350000', 8)),
        ('c1350000-0000-4000-8000-000000000021', 'c1350000-0000-4000-8000-000000000002', repeat('c1350000', 8))
), attempts AS (
    INSERT INTO public.execution_attempts
        (attempt_id, project_id, installation_id, origin, session_hash, page_id, path,
         original, action, category, cta, destination, page_revision, cta_revision,
         policy_revision, percentage_revision, eligible, selected, percentage,
         evaluated_at, expires_at)
    SELECT f.attempt_id, p.id, s.installation_id, s.origin, f.session_hash, g.id, g.path,
           p.original_origin, CASE WHEN g.path='/' THEN 'page' ELSE 'conversion' END,
           'paid', c.source, coalesce(h.destination, '/vendas'), g.revision, h.revision,
           p.policy_revision, p.percentage_revision, true, true, 100,
           statement_timestamp() - interval '1 minute', s.expires_at - interval '1 hour'
    FROM fixtures f
    JOIN public.pages g ON g.id=f.page_id
    JOIN public.projects p ON p.id=g.project_id
    JOIN public.active_session_links s ON s.project_id=p.id AND s.session_hash=f.session_hash
    LEFT JOIN public.page_ctas c ON c.page_id=g.id AND c.source='/checkout'
    LEFT JOIN public.cta_history h ON h.cta_id=c.id
    RETURNING attempt_id, action, evaluated_at
)
INSERT INTO public.execution_events (attempt_id, ordinal, kind, occurred_at, status)
SELECT a.attempt_id, e.ordinal, e.kind, a.evaluated_at + e.ordinal * interval '1 second', e.status
FROM attempts a CROSS JOIN LATERAL (VALUES
    (1, CASE WHEN a.action='page' THEN 'navigation' ELSE 'click' END, NULL::integer),
    (2, 'redirect', 303),
    (3, 'destination', 200)
) AS e(ordinal, kind, status);
COMMIT;
