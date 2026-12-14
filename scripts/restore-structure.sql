-- T6 only. Compare definitions by name across databases, never by local OID.
SET search_path TO pg_catalog;
WITH definitions(kind, relation, object_name, definition, flags) AS (
    -- pg_dump compacts gaps left by dropped columns. Compare visible order.
    SELECT 'column', t.relname, a.attname::text,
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
    SELECT 'sequence', t.relname, t.relname,
           jsonb_build_array(
             format_type(s.seqtypid, NULL), s.seqstart, s.seqincrement,
             s.seqmin, s.seqmax, s.seqcache, d.deptype,
             n.nspname, owner.relname, a.attname
           )::text, ARRAY[s.seqcycle]
    FROM pg_sequence s
    JOIN pg_class t ON t.oid = s.seqrelid
    LEFT JOIN pg_depend d ON d.classid = 'pg_class'::regclass
      AND d.objid = t.oid AND d.objsubid = 0
      AND d.refclassid = 'pg_class'::regclass AND d.refobjsubid > 0
      AND d.deptype IN ('a','i')
    LEFT JOIN pg_class owner ON owner.oid = d.refobjid
    LEFT JOIN pg_namespace n ON n.oid = owner.relnamespace
    LEFT JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
    WHERE t.relnamespace = 'public'::regnamespace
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
    -- Include helpers called indirectly. Text avoids truncating long signatures to name.
    SELECT 'routine', n.nspname, p.oid::regprocedure::text, pg_get_functiondef(p.oid),
           ARRAY[p.prosecdef, p.proisstrict]
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p', 'w')
    UNION ALL
    SELECT 'trigger', t.relname, g.tgname, jsonb_build_array(pg_get_triggerdef(g.oid), g.tgenabled, pg_get_functiondef(g.tgfoid))::text,
           ARRAY[g.tgisinternal]
    FROM pg_trigger g
    JOIN pg_class t ON t.oid = g.tgrelid
    WHERE t.relnamespace = 'public'::regnamespace AND NOT g.tgisinternal
)
SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(d) ORDER BY kind, relation, object_name)::text,'UTF8')), 'hex')
FROM definitions d;
