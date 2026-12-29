import type { Pool } from "pg";
import type { LocalScope } from "../public/session-links.js";
import { validId, labOrigin } from "../admin/origin-access.js";

export function serviceBinding(
  raw: string | undefined,
  installation: string,
  copy: string,
): LocalScope {
  const value = JSON.parse(raw ?? "null");
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).sort().join(",") !==
      "copy,installation,original,project" ||
    !validId(value.project) ||
    !validId(value.installation) ||
    value.installation !== installation ||
    !labOrigin(value.original) ||
    !labOrigin(value.copy) ||
    value.original === value.copy ||
    value.copy !== copy
  )
    throw Error("Vínculo inválido.");
  return value;
}

export async function checkBinding(db: Pool, scope: LocalScope) {
  const result = await db.query(
    `SELECT 1 FROM public.installations i JOIN public.projects p ON p.id=i.project_id
      WHERE i.id=$1 AND p.id=$2 AND p.original_origin=$3 AND NOT p.archived`,
    [scope.installation, scope.project, scope.original],
  );
  if (result.rowCount !== 1) throw Error("Vínculo indisponível.");
}
