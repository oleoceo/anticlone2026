import type { Pool, PoolClient } from "pg";
import {
  parsePercentages,
  type Percentages,
} from "../../packages/analytics/percentages.js";
import { labOrigin, validId, withProject } from "./origin-access.js";

export class PercentageConflictError extends Error {}
export type ProjectPercentages = { revision: string; percentages: Percentages };

function pack(config: Percentages) {
  return [config.page, config.conversion].flatMap((row) => [
    row.paid,
    row.organic,
    row.referral,
    row.unknown,
  ]);
}

export async function readProjectPercentages(
  db: Pool | PoolClient,
  projectId: string,
): Promise<ProjectPercentages | null> {
  if (!validId(projectId)) return null;
  const {
    rows: [row],
  } = await db.query<{
    original_origin: string;
    revision: string;
    rates: number[];
  }>(
    "SELECT original_origin, percentage_revision AS revision, protection_rates AS rates FROM public.projects WHERE id=$1",
    [projectId],
  );
  if (!row || !labOrigin(row.original_origin)) return null;
  function unpack([paid, organic, referral, unknown]: number[]) {
    return { paid, organic, referral, unknown };
  }
  return {
    revision: row.revision,
    percentages: parsePercentages({
      page: unpack(row.rates),
      conversion: unpack(row.rates.slice(4)),
    }),
  };
}

export async function saveProjectPercentages(
  db: Pool,
  projectId: string,
  input: unknown,
) {
  if (!validId(projectId)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2
  )
    throw new TypeError("Configuração inválida");
  const revision: unknown = Object.getOwnPropertyDescriptor(
    input,
    "revision",
  )?.value;
  if (typeof revision !== "string" || !validId(revision))
    throw new TypeError("Revisão inválida");
  const percentages = parsePercentages(
    Object.getOwnPropertyDescriptor(input, "percentages")?.value,
  );
  return withProject(db, projectId, (client) =>
    writePercentages(client, projectId, revision, percentages),
  );
}

export async function writePercentages(
  client: PoolClient,
  projectId: string,
  revision: string,
  percentages: Percentages,
) {
  const current = await readProjectPercentages(client, projectId);
  if (!current) return null;
  if (current.revision !== revision.toLowerCase())
    throw new PercentageConflictError();
  const rates = pack(percentages);
  const before = pack(current.percentages);
  if (rates.every((rate, index) => rate === before[index])) return current;
  const { rows } = await client.query<{ revision: string }>(
    "UPDATE public.projects SET protection_rates=$2, percentage_revision=gen_random_uuid() WHERE id=$1 RETURNING percentage_revision AS revision",
    [projectId, rates],
  );
  return { revision: rows[0].revision, percentages };
}
