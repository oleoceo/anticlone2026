// Only the two synthetic lab sites serve these modules.
export function visitPath(
  id: string,
  part: "bootstrap" | "legacy",
  release: string,
  target: string,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      id,
    ) ||
    !["alias", "1.0.0", "1.1.0"].includes(release) ||
    !["default", "alternate"].includes(target)
  )
    throw Error("Configuração de módulo inválida");
  const channel = part === "bootstrap" ? "principal" : "complementar";
  return `/monitoramento-de-visitas/${channel}/${release === "alias" ? "atual" : release}/${target === "default" ? 1 : 2}/${id}.js`;
}
export function visitBlock(...args: Parameters<typeof visitPath>) {
  return `<script type="module" src="${visitPath(...args)}"></script>`;
}
