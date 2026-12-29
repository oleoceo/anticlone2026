import type { Pool } from "pg";
import type { LocalScope } from "../public/session-links.js";
import type { HomologationOrigins } from "./https-destination.js";
import { validId, labOrigin } from "../admin/origin-access.js";

export function serviceBinding(
  raw: string | undefined,
  installation: string,
  copy: string,
  homologation?: HomologationOrigins,
): LocalScope {
  const value = parseBinding(raw, homologation);
  if (value.installation !== installation || value.copy !== copy)
    throw Error("Vínculo inválido.");
  return value;
}

export function adminBinding(
  raw: string | undefined,
  homologation?: HomologationOrigins,
) {
  if (!homologation || raw === undefined) return undefined;
  return parseBinding(raw, homologation);
}

function parseBinding(
  raw: string | undefined,
  homologation?: HomologationOrigins,
): LocalScope {
  const value = JSON.parse(raw ?? "null");
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).sort().join(",") !==
      "copy,installation,original,project" ||
    !validId(value.project) ||
    !validId(value.installation) ||
    (homologation
      ? value.original !== homologation.original ||
        value.copy !== homologation.copy
      : !labOrigin(value.original) ||
        !labOrigin(value.copy) ||
        value.original === value.copy)
  )
    throw Error("Vínculo inválido.");
  return value;
}

export async function activeBinding(db: Pool, scope: LocalScope) {
  const result = await db.query(
    `SELECT 1 FROM public.installations i JOIN public.projects p ON p.id=i.project_id
      WHERE i.id=$1 AND p.id=$2 AND p.original_origin=$3 AND NOT p.archived`,
    [scope.installation, scope.project, scope.original],
  );
  return result.rowCount === 1;
}

export async function checkBinding(db: Pool, scope: LocalScope) {
  if (!(await activeBinding(db, scope))) throw Error("Vínculo indisponível.");
}
