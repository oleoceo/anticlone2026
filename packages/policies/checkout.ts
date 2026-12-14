export const ctaPaths = [
  "/checkout",
  "/checkout/basico",
  "/checkout/premium",
] as const;
export type CtaPath = (typeof ctaPaths)[number];

export function localPreview(
  value: string | null,
  action: "page" | "conversion",
) {
  if (!value || !URL.canParse(value)) return null;
  const { origin, hostname, port, protocol } = new URL(value);
  if (protocol !== "http:" || hostname !== "127.0.0.1" || !port || port === "0")
    return null;
  const paths =
    action === "page" ? ["/?mode=manual", "/vendas?mode=manual"] : ctaPaths;
  return paths.some((path) => value === origin + path) ? value : null;
}
