export const ctaPaths = [
  "/checkout",
  "/checkout/basico",
  "/checkout/premium",
] as const;
export type CtaPath = (typeof ctaPaths)[number];
