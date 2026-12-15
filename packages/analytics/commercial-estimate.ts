import type { TrafficAttribution } from "./traffic.js";

type Category = TrafficAttribution["category"];
export type ArrivalGroup = {
  category: Category;
  arrivals: number;
  ticketCents: number | null;
  conversionBps: number | null;
};

function subtotal(groups: ArrivalGroup[]) {
  let arrivals = 0,
    included = 0;
  let salesUnits = 0n,
    revenueUnits = 0n;
  for (const group of groups) {
    const { ticketCents, conversionBps } = group;
    arrivals += group.arrivals;
    if (ticketCents === null || conversionBps === null) continue;
    included += group.arrivals;
    const units = BigInt(group.arrivals) * BigInt(conversionBps);
    salesUnits += units;
    revenueUnits += units * BigInt(ticketCents);
  }
  // Sum before rounding. Strings preserve integer precision across JSON.
  return {
    arrivals,
    included,
    sales: included ? Number(salesUnits) / 10000 : null,
    revenueCents: included ? String((revenueUnits + 5000n) / 10000n) : null,
  };
}

export function commercialEstimate(
  groups: ArrivalGroup[],
  singleProject: boolean,
  hasConfiguredProject = false,
) {
  const categories = new Map<Category, ArrivalGroup[]>();
  for (const group of groups) {
    const entries = categories.get(group.category) ?? [];
    entries.push(group);
    categories.set(group.category, entries);
  }
  const first = singleProject ? groups[0] : undefined;
  return {
    ...subtotal(groups),
    ...(groups.length === 0 && hasConfiguredProject
      ? { sales: 0, revenueCents: "0" }
      : {}),
    parameters: first
      ? { ticketCents: first.ticketCents, conversionBps: first.conversionBps }
      : null,
    breakdown: [...categories].map(([category, entries]) => ({
      category,
      ...subtotal(entries),
    })),
  };
}
