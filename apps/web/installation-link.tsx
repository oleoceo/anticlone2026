export function InstallationLink({
  linked,
  archived,
}: {
  linked: boolean;
  archived: boolean;
}) {
  if (!linked) {
    return (
      <>
        <p>Instalação sem vínculo com o laboratório ativo.</p>
        <p>O kit está disponível apenas na instalação conectada.</p>
      </>
    );
  }
  if (archived) {
    return (
      <p className="warning">
        Kit indisponível enquanto o projeto estiver arquivado.
      </p>
    );
  }
  return null;
}
