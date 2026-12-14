-- T6 • Comparar o estado do banco sintético entre paradas do diagnóstico.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'iso_8601';
SET LOCAL bytea_output = 'hex';
SET LOCAL extra_float_digits = 3;

DO $validate$
BEGIN
    IF current_database() NOT IN ('restore_check', 'restore_offline', 'postgres', 'deletion_replica', 'restore_after_delete') THEN
        RAISE EXCEPTION 'Banco inválido para o ensaio de diagnóstico';
    END IF;
    IF NOT EXISTS (SELECT FROM public.projects) THEN
        RAISE EXCEPTION 'Restauração sem projetos';
    END IF;
    IF NOT (
        SELECT count(*) = 1 AND count(*) FILTER (
            WHERE singleton IS TRUE AND pg_typeof(generation) = 'uuid'::regtype
              AND generation::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        ) = 1
        FROM public.recovery_generation
    ) THEN
        RAISE EXCEPTION 'Geração de recuperação inválida';
    END IF;
END;
$validate$;

-- Cada linha contribui com 32 bytes. A ordenação preserva duplicatas e
-- independe da ordem física. Tabelas vazias também entram no resumo.
WITH parts AS (
    SELECT format($table$
        SELECT jsonb_build_array('table', %L, count(*),
            encode(sha256(coalesce(string_agg(h, ''::bytea ORDER BY h), ''::bytea)), 'hex')
        ) AS item
        FROM (
            SELECT sha256(convert_to(to_jsonb(t)::text, 'UTF8')) AS h
            FROM ONLY public.%I AS t
        ) AS rows_hashed
    $table$, tablename, tablename) AS query
    FROM pg_tables WHERE schemaname = 'public'
    UNION ALL
    SELECT format($sequence$
        SELECT jsonb_build_array('sequence', %L, last_value, is_called) AS item
        FROM public.%I
    $sequence$, sequencename, sequencename)
    FROM pg_sequences WHERE schemaname = 'public'
)
SELECT format($digest$
    SELECT encode(sha256(convert_to(
        jsonb_agg(item ORDER BY item::text COLLATE "C")::text, 'UTF8'
    )), 'hex')
    FROM (%s) AS inventory
$digest$, string_agg(query, ' UNION ALL ' ORDER BY query COLLATE "C"))
FROM parts
\gexec

COMMIT;
