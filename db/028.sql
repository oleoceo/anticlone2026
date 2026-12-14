BEGIN;
-- Uma única geração aleatória, sem identificador de alvo nem histórico.
CREATE TABLE IF NOT EXISTS public.recovery_generation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  generation uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO public.recovery_generation(singleton) VALUES(true)
ON CONFLICT (singleton) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rotate_recovery_generation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM deleted_rows) THEN
    UPDATE public.recovery_generation SET generation = gen_random_uuid() WHERE singleton;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Geração de recuperação ausente';
    END IF;
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER project_recovery_generation
  AFTER DELETE ON public.projects REFERENCING OLD TABLE AS deleted_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.rotate_recovery_generation();
CREATE OR REPLACE TRIGGER page_recovery_generation
  AFTER DELETE ON public.pages REFERENCING OLD TABLE AS deleted_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.rotate_recovery_generation();
COMMIT;
