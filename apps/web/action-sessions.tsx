import type { Overview } from "../admin/overview.js";

const stages = [
  ["evaluated", "Avaliadas"],
  ["eligible", "Elegíveis"],
  ["selected", "Selecionadas"],
  ["attempted", "Com tentativa"],
  ["redirected", "Com redirecionamento (303)"],
  ["arrived", "Com chegada (200)"],
] as const;

export function ActionSessions({
  counts,
}: {
  counts: Overview["actionSessions"];
}) {
  const { page, conversion } = counts;
  return (
    <section className="coverage" aria-label="Sessões por ação">
      <h2>Sessões por ação</h2>
      {!page.evaluated && !conversion.evaluated ? (
        <p>Sem avaliações vigentes no período.</p>
      ) : (
        <>
          <p>
            Cada sessão avaliada no período (UTC) conta uma vez por etapa em
            cada coluna, mesmo com várias ofertas. A mesma sessão pode aparecer
            nas duas colunas. Visitas sem avaliação ficam de fora.
          </p>
          <div className="action-sessions-scroll">
            <table className="action-sessions" aria-label="Etapas por ação">
              <thead>
                <tr>
                  <th scope="col">Etapa</th>
                  <th scope="col">Página</th>
                  <th scope="col">CTA</th>
                </tr>
              </thead>
              <tbody>
                {stages.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>{page[key]}</td>
                    <td>{conversion[key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            A tentativa começa com a navegação da página ou o clique no CTA. A
            chegada pode ocorrer depois do período da avaliação. Só entram
            provas e vínculos vigentes.
          </p>
        </>
      )}
    </section>
  );
}
