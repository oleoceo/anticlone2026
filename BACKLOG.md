# Backlog proposto
Cada ID é branch ac/<id> e unidade de rastreio em issue, PR, commit, teste e release. Referências B indicam briefing e L integração. Todos após aprovação M0. T corresponde a TESTING.

|ID e fonte|Depende|Responsável e arquivos|Aceite|
|---|---|---|---|
|D5 B11–14|Aprovado para laboratório|Maestro, escopo do motor|Validar original intacto e políticas na cópia controlada.|
|M1 B1–2,8,18–19 L3 D2|M0|Maestro packages/contracts, db, raiz e .github|v1, CI, banco vazio e upgrade passam T1|
|M2A B8–9,11 L5|M1|Navegador packages/bootstrap e runtime|manifesto v1, carga única e falha segura T2|
|M2B B8 L1–7 D1|M1|Legacy packages/legacy|artefato v1 independente T2|
|M2C B9–10,16,18 L3–4 D3|M1|Backend apps/public e worker|ingestão v1, confirmação automática conforme D3 e outbox T1,T3|
|M3 B19–21 L6|M2A–C|QA lab, tests/e2e e scripts/preview|T2–4 em conjunto, promoção local|
|M4A B3–7,9,15–17|M3|Admin apps/admin e web|login, projetos, aliases, verificação, detalhes de incidentes conforme D4, configurações, templates e histórico T4|
|M4B B5,10–14 D4–5|M4A|Motor packages/analytics e policies|cadeia, DNS/ASN autorizados, atribuição, percentuais, CTA individual e estimativas T5|
|M4C B11–14,16.4|M4B e escopo autorizado|Navegador runtime e web|modos página, CTA e combinado em laboratório T5. Alerta de alteração de checkout futuro em tarefa separada|
|M5 B17–19|M4B, M4C e aceite D5|Operações deploy e scripts/backup|T6 e homologação delegada|
|M6 B20–21|M5 e escopo da versão aprovado|Maestro release|DoD e autorização explícita|
