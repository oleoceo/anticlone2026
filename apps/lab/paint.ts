// Visible only in the lab document. No reporting endpoint or storage.
export const paintPanel = `<section aria-label="Renderização no navegador">
  <h2>Renderização no navegador</h2>
  <p role="status" id="lab-paint">Medição indisponível.</p>
  <p>Tempo desde o início da navegação até o navegador desenhar o primeiro conteúdo deste documento. Medição exclusiva desta aba, independente do prazo do servidor.</p>
</section>
<script>
(() => {
  const output = document.getElementById("lab-paint");
  if (!output || document.visibilityState === "hidden") return;
  let observer, timer, done = false;
  function finish(text) {
    if (done) return;
    done = true;
    document.removeEventListener("visibilitychange", stop);
    observer?.disconnect();
    clearTimeout(timer);
    removeEventListener("pagehide", stop);
    output.textContent = text;
  }
  function stop() { finish("Medição indisponível."); }
  function report(entries) {
    const entry = entries.find(item => item.name === "first-contentful-paint");
    if (!entry || !Number.isFinite(entry.startTime) || entry.startTime < 0) return false;
    finish("Primeiro conteúdo visível (FCP) · " + Math.round(entry.startTime) + " ms");
    return true;
  }
  try {
    if (report(performance.getEntriesByType("paint"))) return;
    if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes("paint")) return;
    output.textContent = "Aguardando o primeiro conteúdo…";
    observer = new PerformanceObserver(list => report(list.getEntries()));
    addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", stop);
    timer = setTimeout(stop, 15000);
    observer.observe({type:"paint", buffered:true});
  } catch { stop(); }
})();
</script>`;
