-- Antes da exclusão, tanto a origem quanto o primeiro backup precisam das três provas.
DO $proofs$
DECLARE
    fixture record;
BEGIN
    FOR fixture IN SELECT * FROM (VALUES
        ('a1350000-0000-4000-8000-000000000021'::uuid, 'a1350000-0000-4000-8000-000000000009'::uuid,
         'a1350000-0000-4000-8000-000000000005'::uuid, 'conversion', '/checkout/premium'),
        ('b1350000-0000-4000-8000-000000000021', 'b1350000-0000-4000-8000-000000000001',
         'c1350000-0000-4000-8000-000000000003', 'conversion', '/checkout/premium'),
        ('c1350000-0000-4000-8000-000000000021', 'c1350000-0000-4000-8000-000000000002',
         'c1350000-0000-4000-8000-000000000003', 'page', '/vendas')
    ) AS expected(attempt_id, page_id, installation_id, action, destination)
    LOOP
        IF NOT EXISTS (
            SELECT FROM public.execution_attempts a
            JOIN public.active_session_links s USING (project_id, installation_id, origin, session_hash)
            JOIN public.execution_events e USING (attempt_id)
            JOIN public.pages g ON g.project_id=a.project_id AND g.id=a.page_id AND g.path=a.path
            WHERE a.attempt_id=fixture.attempt_id AND a.page_id=fixture.page_id
              AND a.installation_id=fixture.installation_id AND a.action=fixture.action
              AND a.destination=fixture.destination AND a.eligible AND a.selected
              AND a.expires_at > statement_timestamp() AND a.expires_at <= s.expires_at
            GROUP BY a.attempt_id
            HAVING array_agg(e.ordinal ORDER BY e.ordinal) = ARRAY[1,2,3]::smallint[]
               AND array_agg(e.kind ORDER BY e.ordinal) = ARRAY[
                   CASE WHEN fixture.action='page' THEN 'navigation' ELSE 'click' END,
                   'redirect', 'destination']
               AND array_agg(e.status ORDER BY e.ordinal) = ARRAY[NULL,303,200]::smallint[]
        ) THEN RAISE EXCEPTION 'Prova sintética ausente ou divergente em %', current_database(); END IF;
    END LOOP;
END;
$proofs$;
