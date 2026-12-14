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
END $$;
DO $$ BEGIN PERFORM pg_temp.verify_removal(); END $$;
