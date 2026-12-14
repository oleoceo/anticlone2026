-- T6 • Mesmo conflito de índice após a carga, com e sem transação.
DO $verify$
DECLARE
    target CONSTANT name := current_database();
    sentinel oid;
BEGIN
    IF target NOT IN ('restore_check', 'restore_control') THEN
        RAISE EXCEPTION 'Banco fora do ensaio de rollback';
    END IF;

    SELECT oid INTO sentinel
    FROM pg_catalog.pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relname = 'endpoint_history_recent' AND relkind = 'r';

    IF sentinel IS NULL OR NOT (
        SELECT count(*) = 1 AND count(*) FILTER (
            WHERE attname = 'marker' AND atttypid = 'integer'::regtype
        ) = 1
        FROM pg_catalog.pg_attribute
        WHERE attrelid = sentinel AND attnum > 0 AND NOT attisdropped
    ) THEN
        RAISE EXCEPTION 'Estrutura da sentinela ausente ou alterada';
    END IF;

    IF NOT (
        SELECT count(*) = 1 AND count(*) FILTER (WHERE marker = 77) = 1
        FROM public.endpoint_history_recent
    ) THEN
        RAISE EXCEPTION 'Conteúdo da sentinela alterado';
    END IF;

    IF target = 'restore_check' THEN
        IF EXISTS (
            SELECT FROM pg_catalog.pg_class
            WHERE relnamespace = 'public'::regnamespace AND oid <> sentinel
        ) OR EXISTS (
            SELECT FROM pg_catalog.pg_proc
            WHERE pronamespace = 'public'::regnamespace
        ) THEN
            RAISE EXCEPTION 'Rollback incompleto no esquema público';
        END IF;
    ELSE
        IF NOT EXISTS (SELECT FROM public.projects) THEN
            RAISE EXCEPTION 'Controle sem projetos restaurados';
        END IF;
        IF NOT (
            SELECT count(*) = 1 AND count(*) FILTER (
                WHERE singleton IS TRUE AND pg_typeof(generation) = 'uuid'::regtype
                  AND generation::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
            ) = 1
            FROM public.recovery_generation
        ) THEN
            RAISE EXCEPTION 'Geração de recuperação inválida no controle';
        END IF;
    END IF;
END;
$verify$;
