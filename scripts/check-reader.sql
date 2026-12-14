-- Run after SET ROLE. Any unexpected SQLSTATE must abort the test.
DO $reader$
BEGIN
  PERFORM singleton, generation FROM public.recovery_generation LIMIT 0;
  PERFORM installation_id, source, event_id, received_at FROM public.observations LIMIT 0;
  PERFORM installation_id, source, event_id, status FROM public.jobs LIMIT 0;
  BEGIN
    PERFORM payload FROM public.observations LIMIT 0;
    RAISE EXCEPTION 'Unexpected payload access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM lease_token FROM public.jobs LIMIT 0;
    RAISE EXCEPTION 'Unexpected lease_token access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$reader$;
