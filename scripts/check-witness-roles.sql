-- T6 • A testemunha sintética já contém a geração publicada.
BEGIN;
DO $roles$
DECLARE
    actor text;
    original uuid;
    denied text;
BEGIN
    FOREACH actor IN ARRAY ARRAY['witness_reader', 'witness_publisher'] LOOP
        EXECUTE format('SET LOCAL ROLE %I', actor);
        IF current_user <> actor THEN
            RAISE EXCEPTION 'Papel de teste incorreto';
        END IF;
        SELECT generation INTO STRICT original FROM public.trusted WHERE singleton;
        IF has_any_column_privilege('public.trusted', 'INSERT') THEN
            RAISE EXCEPTION 'Inserção parcial permitida na testemunha';
        END IF;

        IF actor = 'witness_reader' THEN
            BEGIN
                UPDATE public.trusted SET generation = gen_random_uuid() WHERE singleton;
                RAISE EXCEPTION 'Leitor alterou a geração';
            EXCEPTION WHEN insufficient_privilege THEN NULL;
            END;
        END IF;

        -- Evitar conflito de chave mesmo se INSERT for concedido indevidamente.
        FOREACH denied IN ARRAY ARRAY[
            'UPDATE public.trusted SET singleton = true WHERE singleton',
            'INSERT INTO public.trusted (singleton, generation) SELECT true, gen_random_uuid() WHERE false',
            'DELETE FROM public.trusted WHERE singleton',
            'TRUNCATE TABLE public.trusted'
        ] LOOP
            BEGIN
                EXECUTE denied;
                RAISE EXCEPTION 'Operação indevida permitida na testemunha';
            EXCEPTION WHEN insufficient_privilege THEN NULL;
            END;
        END LOOP;
        RESET ROLE;
    END LOOP;
    PERFORM set_config('t6.original_generation', original::text, true);
END;
$roles$;

SET LOCAL ROLE witness_publisher;
SAVEPOINT publication;
DO $publish$
DECLARE
    replacement uuid := gen_random_uuid();
    stored uuid;
BEGIN
    UPDATE public.trusted SET generation = replacement WHERE singleton;
    SELECT generation INTO STRICT stored FROM public.trusted WHERE singleton;
    IF stored IS DISTINCT FROM replacement
       OR stored = current_setting('t6.original_generation')::uuid THEN
        RAISE EXCEPTION 'Publicação da geração não confirmada';
    END IF;
END;
$publish$;
ROLLBACK TO SAVEPOINT publication;

SET LOCAL ROLE witness_reader;
DO $restored$
DECLARE
    restored uuid;
BEGIN
    SELECT generation INTO STRICT restored FROM public.trusted WHERE singleton;
    IF restored IS DISTINCT FROM current_setting('t6.original_generation')::uuid THEN
        RAISE EXCEPTION 'Geração original não recuperada';
    END IF;
END;
$restored$;
ROLLBACK;
