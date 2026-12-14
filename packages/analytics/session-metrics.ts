export type SessionMetrics = {
  coverage: "unavailable" | "partial" | "complete";
  unlinkedEvidence: number;
  sessions: number | null;
  eligible: number | null;
  mitigated: number | null;
  mitigationRate: number | null;
};

type Measured = { sessions: number; eligible: number; mitigated: number };

function count(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new TypeError("Contagem de sessões inválida.");
}

// A medição precisa cobrir o mesmo projeto, domínio e período da consulta.
// Só aceitar totais de sessões já deduplicadas pelo motor autorizado.
export function sessionMetrics(
  unlinkedEvidence: number,
  measured: Measured | null,
): SessionMetrics {
  count(unlinkedEvidence);
  if (measured === null)
    return {
      coverage: "unavailable",
      unlinkedEvidence,
      sessions: null,
      eligible: null,
      mitigated: null,
      mitigationRate: null,
    };

  const { sessions, eligible, mitigated } = measured;
  count(sessions);
  count(eligible);
  count(mitigated);
  if (mitigated > eligible || eligible > sessions)
    throw new TypeError("Contagens de sessões incompatíveis.");
  const partial = unlinkedEvidence > 0;
  return {
    coverage: partial ? "partial" : "complete",
    unlinkedEvidence,
    sessions,
    eligible,
    mitigated,
    mitigationRate: partial || eligible === 0 ? null : mitigated / eligible,
  };
}

// A session link measures neither eligibility nor confirmed actions.
export function linkedSessionMetrics(
  unlinkedEvidence: number,
  sessions: number,
): SessionMetrics {
  count(sessions);
  const metrics = sessionMetrics(unlinkedEvidence, null);
  if (!sessions) return metrics;
  return {
    ...metrics,
    coverage: unlinkedEvidence ? "partial" : "complete",
    sessions,
  };
}
