-- T6 only. Compare definitions by name across databases, never by local OID.
SET search_path TO pg_catalog;
WITH definitions(kind, relation, object_name, definition, flags) AS (
    -- pg_dump compacts gaps left by dropped columns. Compare visible order.
    SELECT 'column', t.relname, a.attname,
           jsonb_build_array(
             row_number() OVER (PARTITION BY t.oid ORDER BY a.attnum),
             format_type(a.atttypid, a.atttypmod), a.attndims,
             a.attidentity, a.attgenerated, a.attcollation::regcollation::text,
             pg_get_expr(d.adbin, d.adrelid, true)
           )::text, ARRAY[a.attnotnull, a.atthasdef]
    FROM pg_class t
    JOIN pg_attribute a ON a.attrelid = t.oid
    LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
    WHERE t.relnamespace = 'public'::regnamespace AND t.relkind IN ('r', 'p')
      AND a.attnum > 0 AND NOT a.attisdropped
    UNION ALL
    SELECT 'index', t.relname, i.relname, pg_get_indexdef(i.oid),
           ARRAY[x.indisvalid, x.indisready, x.indislive]
    FROM pg_index x
    JOIN pg_class i ON i.oid = x.indexrelid
    JOIN pg_class t ON t.oid = x.indrelid
    WHERE t.relnamespace = 'public'::regnamespace
    UNION ALL
    SELECT 'constraint', t.relname, c.conname, pg_get_constraintdef(c.oid, true),
           ARRAY[c.convalidated]
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relnamespace = 'public'::regnamespace
    UNION ALL
    SELECT 'trigger', t.relname, g.tgname, jsonb_build_array(pg_get_triggerdef(g.oid), g.tgenabled, pg_get_functiondef(g.tgfoid))::text,
           ARRAY[g.tgisinternal]
    FROM pg_trigger g
    JOIN pg_class t ON t.oid = g.tgrelid
    WHERE t.relnamespace = 'public'::regnamespace AND NOT g.tgisinternal
)
SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(d) ORDER BY kind, relation, object_name)::text,'UTF8')), 'hex')
FROM definitions d;
