-- Test-only identifiers, including child rows without a direct project FK.
CREATE FUNCTION pg_temp.verify_removal() RETURNS void LANGUAGE plpgsql AS $$
DECLARE relation regclass; residue boolean;
BEGIN
  FOR relation IN SELECT oid::regclass FROM pg_class
                 WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM %s t WHERE to_jsonb(t)::text ~ $1)', relation)
      INTO residue USING '[ab]1350000-0000-4000-8000-|(a1350000){8}|(a1350001){8}';
    IF residue THEN RAISE EXCEPTION 'Resíduo de teste em %', relation USING ERRCODE = 'AC001'; END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT FROM public.pages p JOIN public.installations i USING(project_id) JOIN public.projects owner ON owner.id=p.project_id
    WHERE NOT owner.archived AND NOT p.archived AND NOT p.paused AND p.project_id='c1350000-0000-4000-8000-000000000001' AND path='/'
      AND p.id='c1350000-0000-4000-8000-000000000002'
      AND i.id='c1350000-0000-4000-8000-000000000003'
  ) THEN RAISE EXCEPTION 'Página irmã indisponível' USING ERRCODE = 'AC002'; END IF;
  IF NOT EXISTS (
    SELECT FROM public.execution_attempts a
    JOIN public.active_session_links s USING (project_id, installation_id, origin, session_hash)
    JOIN public.execution_events e USING (attempt_id)
    WHERE a.attempt_id='c1350000-0000-4000-8000-000000000021'
      AND a.project_id='c1350000-0000-4000-8000-000000000001'
      AND a.page_id='c1350000-0000-4000-8000-000000000002'
      AND a.installation_id='c1350000-0000-4000-8000-000000000003'
      AND a.origin='http://127.0.0.1:54136' AND a.session_hash=repeat('c1350000',8)
      AND a.path='/' AND a.action='page' AND a.destination='/vendas' AND a.eligible AND a.selected
    GROUP BY a.attempt_id
    HAVING array_agg(e.ordinal ORDER BY e.ordinal)=ARRAY[1,2,3]::smallint[]
       AND array_agg(e.kind ORDER BY e.ordinal)=ARRAY['navigation','redirect','destination']
       AND array_agg(e.status ORDER BY e.ordinal)=ARRAY[NULL,303,200]::smallint[]
  ) THEN RAISE EXCEPTION 'Prova da irmã ausente ou divergente' USING ERRCODE = 'AC003'; END IF;
END $$;
DO $$ BEGIN PERFORM pg_temp.verify_removal(); END $$;
