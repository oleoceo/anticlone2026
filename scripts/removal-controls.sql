-- Same session as verify-removal.sql, after the clean baseline.
BEGIN;
DO $controls$
DECLARE marker text;
BEGIN
  -- Similar but unrelated hashes must pass.
  CREATE TABLE public.removal_neighbor (data text);
  INSERT INTO public.removal_neighbor VALUES (repeat('a1350000a1350001', 4));
  PERFORM pg_temp.verify_removal();
  FOREACH marker IN ARRAY ARRAY[
    'a1350000-0000-4000-8000-000000000001',
    'b1350000-0000-4000-8000-000000000001',
    'a1350000-0000-4000-8000-000000000021',
    'b1350000-0000-4000-8000-000000000021',
    repeat('a1350000', 8), repeat('a1350001', 8)
  ] LOOP
    BEGIN
      CREATE TABLE public.removal_probe (data jsonb);
      INSERT INTO public.removal_probe VALUES (jsonb_build_object('nested', jsonb_build_array(marker)));
      PERFORM pg_temp.verify_removal();
      RAISE EXCEPTION 'Resíduo sintético não detectado';
    EXCEPTION WHEN SQLSTATE 'AC001' THEN NULL;
    END;
  END LOOP;
  BEGIN
    UPDATE public.pages SET paused=true WHERE id='c1350000-0000-4000-8000-000000000002';
    PERFORM pg_temp.verify_removal();
    RAISE EXCEPTION 'Página irmã indisponível aceita';
  EXCEPTION WHEN SQLSTATE 'AC002' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.execution_events WHERE attempt_id='c1350000-0000-4000-8000-000000000021' AND ordinal=3;
    PERFORM pg_temp.verify_removal();
    RAISE EXCEPTION 'Prova incompleta aceita';
  EXCEPTION WHEN SQLSTATE 'AC003' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.execution_attempts WHERE attempt_id='c1350000-0000-4000-8000-000000000021';
    IF EXISTS (SELECT FROM public.execution_events WHERE attempt_id='c1350000-0000-4000-8000-000000000021')
      THEN RAISE EXCEPTION 'Eventos órfãos após exclusão da tentativa'; END IF;
    PERFORM pg_temp.verify_removal();
    RAISE EXCEPTION 'Perda da tentativa irmã aceita';
  EXCEPTION WHEN SQLSTATE 'AC003' THEN NULL;
  END;
  PERFORM pg_temp.verify_removal();
END;
$controls$;
ROLLBACK;
