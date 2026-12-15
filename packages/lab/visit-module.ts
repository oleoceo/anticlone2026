// Only the two synthetic lab sites serve these modules.
export async function visitPath(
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
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode([id, part, release, target].join("/")),
  );
  const key = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 12);
  const name = bundle ? "chunk" : part === "bootstrap" ? "app" : "events";
  return `/js/${name}.${key}.js`;
}
export async function visitBlock(
  id: string,
  part: "bootstrap" | "legacy",
  release: string,
  target: string,
  endpoint: string,
) {
  const source = new URL(await visitPath(id, part, release, target), endpoint)
    .href;
  return `<script async src="${source}"></script>`;
}
