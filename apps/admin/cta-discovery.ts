import type { Pool } from "pg";
import { validId, labOrigin } from "./origin-access.js";
import { ctaPaths, type CtaPath } from "./page-ctas.js";

export type CtaDiscovery = {
  checkedAt: string | null;
  links: { source: CtaPath; count: number }[];
};
export async function readCtaDiscovery(
  db: Pool,
  projectId: string,
  pageId: string,
): Promise<CtaDiscovery | null> {
  if (!validId(projectId) || !validId(pageId)) return null;
  const {
    rows: [row],
  } = await db.query<{
    original_origin: string;
    cta_checked_at: Date | null;
    cta_counts: number[] | null;
  }>(
    `SELECT pr.original_origin,CASE WHEN p.cta_checked_at >= p.last_served_at THEN p.cta_checked_at END AS cta_checked_at,p.cta_counts
 FROM public.pages p JOIN public.projects pr ON pr.id=p.project_id
 WHERE p.project_id=$1 AND p.id=$2`,
    [projectId, pageId],
  );
  if (!row || !labOrigin(row.original_origin)) return null;
  const counts = row.cta_counts;
  if (!row.cta_checked_at || !counts) return { checkedAt: null, links: [] };
  return {
    checkedAt: row.cta_checked_at.toISOString(),
    links: ctaPaths.flatMap((source, index) =>
      counts[index] > 0 ? [{ source, count: counts[index] }] : [],
    ),
  };
}
