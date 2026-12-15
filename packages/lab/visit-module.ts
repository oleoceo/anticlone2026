// Only the two synthetic lab sites serve these modules.
export function visitPath(
  id: string,
  part: "bootstrap" | "legacy",
  release: string,
  target: string,
  bundle = false,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      id,
    ) ||
    !["alias", "1.0.0", "1.1.0"].includes(release) ||
    !["default", "alternate"].includes(target)
  )
    throw Error("Configuração de módulo inválida");
  // Keep the full installation identifier. The last digit distinguishes each
  // source, version and destination without exposing them in the file name.
  const configuration =
    (part === "bootstrap" ? 0 : 6) +
    ["alias", "1.0.0", "1.1.0"].indexOf(release) * 2 +
    (target === "default" ? 0 : 1);
  const key = id.replaceAll("-", "") + configuration.toString(16);
  const name = bundle ? "chunk" : part === "bootstrap" ? "app" : "events";
  return `/js/${name}.${key}.js`;
}
export function visitBlock(...args: Parameters<typeof visitPath>) {
  return `<script async src="${visitPath(...args)}"></script>`;
}
