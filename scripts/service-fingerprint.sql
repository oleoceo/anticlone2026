-- Compare object owners and ACLs by name. OIDs are local to each PG17 cluster.
WITH objects(kind, namespace, object_name, sub_name, owner_id, acl) AS (
  SELECT 'schema', nspname, '', '', nspowner, coalesce(nspacl, acldefault('n', nspowner))
  FROM pg_namespace
  UNION ALL
  SELECT c.relkind::text, n.nspname, c.relname, '', c.relowner,
    coalesce(c.relacl, CASE WHEN c.relkind = 'S' THEN acldefault('s', c.relowner)
                           ELSE acldefault('r', c.relowner) END)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r','p','v','m','f','S')
  UNION ALL
  SELECT 'column', n.nspname, c.relname, a.attname, c.relowner, a.attacl
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
  UNION ALL
  SELECT 'routine', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid),
         p.proowner, coalesce(p.proacl, acldefault('f', p.proowner))
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
)
SELECT json_build_array(kind, namespace, object_name, sub_name, pg_get_userbyid(owner_id),
  pg_get_userbyid(a.grantor), CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
  a.privilege_type, a.is_grantable)::text COLLATE "C"
FROM objects LEFT JOIN LATERAL aclexplode(acl) a ON true
WHERE namespace IN ('public','receipt_service')
ORDER BY 1;
