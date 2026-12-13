import { displayVersion } from "../../packages/contracts/index.js";
import type { Pool } from "pg";

// Compare only the fields allowed in v1. Never send raw payloads to the page.
export async function diagnostic(
  db: Pool,
  installation: string,
  origin: string,
) {
  const { rows: sources } = await db.query(
    `
   SELECT DISTINCT ON (source) source, received_at, payload->>'artifactVersion' AS version,
          payload->>'observedAt' AS observed_at,
          count(*) OVER (PARTITION BY source)::int AS total
   FROM observations WHERE installation_id=$1 AND payload->>'origin'=$2
   ORDER BY source,received_at DESC,event_id`,
    [installation, origin],
  );
  const { rows: incidents } = await db.query(
    `
   SELECT i.id,i.opened_at,i.closed_at,
     count(*) FILTER (WHERE e.source='legacy')::int AS legacy,
     count(*) FILTER (WHERE e.source='runtime')::int AS runtime,
     CASE WHEN i.alert_suppressed THEN 'Pausado na abertura' WHEN a.id IS NULL THEN 'Sem alerta' WHEN a.sent_at IS NOT NULL THEN 'Entregue localmente'
          WHEN t.smtp_code BETWEEN 400 AND 499 THEN 'Rejeição temporária'
          WHEN t.smtp_code BETWEEN 500 AND 599 THEN 'Rejeição permanente'
          WHEN a.attempted_at IS NOT NULL THEN 'Sem confirmação'
          WHEN p.alerts_paused OR p.archived THEN 'Fila pausada' ELSE 'Na fila' END AS delivery
   FROM installations ins JOIN projects p ON p.id=ins.project_id JOIN incidents i ON ins.project_id=i.project_id
   LEFT JOIN incident_evidence e ON e.incident_id=i.id AND e.installation_id=ins.id
   LEFT JOIN outbox a ON a.incident_id=i.id AND a.type='initial'
   LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
   WHERE ins.id=$1
   AND (a.installation_id=ins.id OR e.installation_id IS NOT NULL) GROUP BY i.id,a.id,p.id,t.outbox_id ORDER BY i.opened_at DESC LIMIT 10`,
    [installation],
  );
  for (const entry of sources) entry.version = displayVersion(entry.version);
  return { sources, incidents };
}

export const diagnosticPanel = `
<style>
body{margin:4vh auto}h2{font-size:18px;margin:0 0 8px}
#diagnostic{margin-top:18px;font-size:15px}
#diagnostic article{padding:9px 0;border-top:1px solid #344460;overflow-wrap:anywhere}
#diagnostic b{color:#6ee7c3}#diagnostic p{margin:3px 0;color:#c7d4ec}
</style>
<section id="diagnostic"><h2>Instalação nesta página</h2><div id="sources">Consultando…</div>
<h2>Incidentes da instalação · últimos 10</h2><div id="incidents"></div></section>
<script>
const fields=(title,...details)=>{
 const row=document.createElement('article')
 for(const [index,text] of [title,...details].entries()){
   const item=document.createElement(index?'p':'b')
   item.textContent=text
   row.append(item)
 }
 return row
}
const utc=value=>new Date(value).toISOString().replace('T',' ').replace('Z',' UTC')
async function diagnose(){
 const sources=document.querySelector('#sources'), incidents=document.querySelector('#incidents')
 try {
   const response=await fetch('/diagnostic',{cache:'no-store'})
   if(!response.ok) throw Error()
   const data=await response.json()
   sources.replaceChildren(...['Runtime','Legacy'].map(name=>{
     const s=data.sources.find(row=>row.source===name.toLowerCase())
     return s ? fields(name+' · '+(s.version?'v'+s.version:'Versão ausente')+' · '+s.total+' registros',
       'Recebido em '+utc(s.received_at),
       s.observed_at?'Observado em '+utc(s.observed_at):'Horário do navegador ausente')
       :fields(name+' · Sem registro nesta origem')
   }))
   incidents.replaceChildren(...data.incidents.map(i=>fields((i.closed_at?'Encerrado':'Confirmado')+' · '+utc(i.opened_at),
     'Runtime '+i.runtime+' · Legacy '+i.legacy+' · '+i.delivery, i.id)))
   if(!data.incidents.length) incidents.textContent='Nenhuma evidência vinculada.'
 }catch{sources.textContent='Diagnóstico indisponível';incidents.replaceChildren()}
 finally{setTimeout(diagnose,2000)}
}
diagnose()
</script>`;
