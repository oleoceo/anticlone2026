import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { sessionMetrics } from "../packages/analytics/session-metrics.js";
import { SessionMetricsPanel } from "../apps/web/session-metrics.js";

function render(unlinked: number, eligible: number, mitigated: number) {
  const metrics = sessionMetrics(unlinked, { sessions: 3, eligible, mitigated });
  return renderToStaticMarkup(createElement(SessionMetricsPanel, { metrics }));
}

test("T5 • cobertura parcial qualifica contagens sem divulgar taxa", () => {
  const html = render(1, 3, 1);
  expect(html).toContain("1 (parcial)");
  expect(html).not.toContain("%");
});

test("T5 • denominador vazio difere de taxa zero e de fração medida", () => {
  expect(render(0, 0, 0)).toContain("Sem sessões elegíveis");
  expect(render(0, 0, 0)).not.toContain("%");
  expect(render(0, 3, 0)).toContain(">0%<");
  expect(render(0, 3, 1)).toContain(">33,3%<");
});
