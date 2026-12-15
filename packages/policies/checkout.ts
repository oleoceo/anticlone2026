export const ctaPaths = [
  "/checkout",
  "/checkout/basico",
  "/checkout/premium",
] as const;
export type CtaPath = (typeof ctaPaths)[number];

export type PageDestination = "/" | "/vendas" | `/pagina/${string}`;
export type CtaDestination = CtaPath | `/oferta/${string}`;

export function isPageDestination(path: unknown): path is PageDestination {
  return (
    path === "/" ||
    path === "/vendas" ||
    (typeof path === "string" &&
      /^\/pagina\/[a-z0-9][a-z0-9_-]{0,63}$/.test(path))
  );
}
export function isCtaDestination(path: unknown): path is CtaDestination {
  return (
    ctaPaths.some((p) => p === path) ||
    (typeof path === "string" &&
      /^\/oferta\/[a-z0-9][a-z0-9_-]{0,63}$/.test(path))
  );
}
export function destinationPath(raw: string, origin: string) {
  const value = raw.trim();
  return value === origin
    ? "/"
    : value.startsWith(origin + "/")
      ? value.slice(origin.length)
      : value;
}

export function localPreview(
  value: string | null,
  action: "page" | "conversion",
) {
  if (!value || !URL.canParse(value)) return null;
  const { origin, hostname, port, protocol } = new URL(value);
  if (protocol !== "http:" || hostname !== "127.0.0.1" || !port || port === "0")
    return null;
  if (!value.startsWith(origin + "/")) return null;
  const path = value.slice(origin.length);
  const suffix = "?mode=manual";
  const valid =
    action === "page"
      ? path.endsWith(suffix) &&
        isPageDestination(path.slice(0, -suffix.length))
      : isCtaDestination(path);
  return valid ? value : null;
}
