import { expect, it } from "vitest";
import { countCheckoutLinks } from "../apps/lab/cta-links.js";

it("T5 • conta somente âncoras HTML dos caminhos de checkout conhecidos", () => {
  expect(
    countCheckoutLinks(`
   <a href="/checkout">Comprar</a><A HREF='/checkout'>Outro</A>
   <a href="/checkout/basico">Básico</a>
   <a href="/checkout/prem&#105;um">Premium</a>
   <!-- <a href="/checkout"> -->
   <script>const mock='<a href="/checkout">';</script>
   <template><a href="/checkout"></a></template>
   <svg><a href="/checkout"></a></svg>
   <a href="https://outside.test/checkout"></a>
   <a href="/checkout?token=private"></a>
   <a href="/checkout#private"></a>
   <a data-href="/checkout"></a>
   <form action="/checkout"></form>
 `),
  ).toEqual([2, 1, 1]);
  expect(countCheckoutLinks("<a href='/vendas'>Vendas</a>")).toEqual([0, 0, 0]);
  expect(
    countCheckoutLinks(
      "<base href='https://outside.test'><a href='/checkout'>",
    ),
  ).toBeNull();
});
