export function EvidenceNavigation({
  page,
  busy,
  hasNext,
  onPrevious,
  onNext,
}: {
  page: number;
  busy: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const currentPage = Number.isInteger(page) && page > 0 ? page : 1;
  const hasPrevious = currentPage > 1;
  if (!hasPrevious && !hasNext) return null;

  return (
    <nav aria-label="Páginas de evidências">
      <button
        type="button"
        disabled={busy || !hasPrevious}
        onClick={() => {
          if (!busy && hasPrevious) onPrevious();
        }}
      >
        Evidências anteriores
      </button>
      <span>Página {currentPage}</span>
      <button
        type="button"
        disabled={busy || !hasNext}
        onClick={() => {
          if (!busy && hasNext) onNext();
        }}
      >
        Próximas evidências
      </button>
    </nav>
  );
}
