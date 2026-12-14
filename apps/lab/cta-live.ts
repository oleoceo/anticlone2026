import { labOrigin } from "../admin/origin-access.js";
import { ctaPaths } from "../admin/page-ctas.js";

// Both inputs to the inline script come from the local lab, never the request.
export function liveCheckoutPanel(original: string) {
  if (!labOrigin(original)) throw new TypeError("Origem local inválida.");
  return `<style>
  #live-add{background:#6ee7c3;color:#10192b;border:2px solid currentColor;border-radius:8px;padding:6px 12px}
  #live-add[aria-pressed=true]{background:#ffca75}
  #live-add:disabled{background:#d1d9e6}
  #live-add:focus-visible{outline:3px solid #ffca75;outline-offset:3px}
  </style><section hidden id="live-panel" aria-label="Links de checkout ao vivo" style="overflow-wrap:anywhere">
  <h2>Links de checkout ao vivo</h2>
  <p>Contagem nesta aba. O painel privado continua mostrando o HTML original.</p>
  <p role="status" id="live-counts" style="white-space:pre-line">Verificando links…</p>
  <button type="button" id="live-add" aria-pressed="false" style="font:inherit;min-height:48px;max-width:100%">Exibir link extra</button>
  <div id="live-example"></div>
  </section>
  <script>
  (() => {
    if (location.origin !== ${JSON.stringify(original)}) return;
    document.getElementById("live-panel").hidden = false;
    const paths = ${JSON.stringify(ctaPaths)};
    const output = document.getElementById("live-counts");
    const button = document.getElementById("live-add");
    const example = document.getElementById("live-example");
    function update() {
      const blocked = [...document.querySelectorAll("base[href]")].some(b => b instanceof HTMLBaseElement);
      if (blocked && example.firstChild) {
        example.replaceChildren();
        button.setAttribute("aria-pressed","false");
      }
      button.disabled = blocked;
      const counts = paths.map(() => 0);
      if (!blocked) {
        for (const a of document.querySelectorAll("a[href]")) {
          if (!(a instanceof HTMLAnchorElement)) continue;
          const index = paths.indexOf(a.getAttribute("href"));
          if (index >= 0) counts[index]++;
        }
      }
      const text = blocked ? "Contagem indisponível com endereço base." :
        paths.map((path, i) => path + " · " + counts[i]).join("\\n");
      if (output.textContent !== text) output.textContent = text;
    }
    button.onclick = () => {
      const show = !example.firstChild;
      example.replaceChildren();
      if (show) {
        const link = document.createElement("a");
        link.href = paths[0];
        link.textContent = "Checkout extra de teste";
        example.append(link);
      }
      button.setAttribute("aria-pressed", String(show));
    };
    new MutationObserver(records => {
      if (records.some(r => r.type === "attributes" ||
        [...r.addedNodes, ...r.removedNodes].some(n => n instanceof Element &&
          (n.matches("a,base") || n.querySelector("a,base"))))) update();
    }).observe(document.documentElement, {subtree:true,childList:true,attributeFilter:["href"]});
    update();
  })();
  </script>`;
}
