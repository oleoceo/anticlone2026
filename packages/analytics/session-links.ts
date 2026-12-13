import type { Observation } from "../contracts/index.js";

export type SyntheticEvidence = Pick<
  Observation,
  "installationId" | "source"
> & {
  origin?: string | null;
  authorizedSessionId: string | null;
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function canonicalId(id: string) {
  if (typeof id !== "string" || !uuid.test(id))
    throw new TypeError("Identificador sintético inválido.");
  return id.toLowerCase();
}

// Entrada de laboratório já autorizada, filtrada e sem replays de eventos.
// A chave da sessão é explícita e independente da fonte e da página.
export function summarizeLinks(evidence: readonly SyntheticEvidence[]) {
  const sessions = new Set<string>();
  let unlinkedEvidence = 0;
  for (const item of evidence) {
    const installation = canonicalId(item.installationId);
    const { origin, source, authorizedSessionId } = item;
    if (source !== "runtime" && source !== "legacy")
      throw new TypeError("Fonte inválida.");
    if (authorizedSessionId === null) {
      unlinkedEvidence++;
      continue;
    }
    if (
      typeof origin !== "string" ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin) ||
      new URL(origin).origin !== origin
    )
      throw new TypeError("Contexto sintético inválido.");
    sessions.add(
      JSON.stringify([installation, origin, canonicalId(authorizedSessionId)]),
    );
  }
  return { linkedSessions: sessions.size, unlinkedEvidence };
}
