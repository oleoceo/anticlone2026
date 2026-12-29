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

### M4A #75 • B8.7 e B9 • base #73
- [X] Ingestao75 • Codex • ac/m4-ingestao75 • tests/ingestion-alias.test.ts. T3 verifica origem, limite e deduplicação entre portas locais.
- [X] Painel75 • Antigravity • ac/m4-painel75 • apps/web/endpoint-fields.tsx. T4 verifica seleção compartilhada, individual e bloqueio durante gravação.
- [X] Maestro • ac/m4a-endpoints75 • migração, API privada, integração web e laboratório. T4 PostgreSQL 17 e Chromium com persistência, concorrência e recebimento por fonte. Catálogo fechado default e alternate, sem destinos externos.

### M4A #76 • B3 • feedback do proprietário
- [X] Frontend • ac/m4-painel-ux • base #73, paralelo à #75. Impacto visual transversal. apps/web/style.css, dashboard.tsx e DESIGN-SYSTEM.md. Melhorar navegação, hierarquia, leitura e responsividade. Maestro valida T4 com #75 em 360, 860 e 1440 px, teclado, contraste AA e ausência de transbordamento.

### Segunda etapa • #75 e #76
- [X] Ingestao75 • db/019.sql, apps/admin/endpoint-selection.ts e tests/endpoint-selection.test.ts. Revisão concorrente, isolamento e migração repetível.
- [X] Painel75 • apps/web/endpoint-editor.tsx. Leitura e gravação autenticadas, conflito e arquivo.
- [X] Frontend • tests/dashboard-layout.test.ts. T4 Chromium, teclado e largura em três telas.
- [X] Maestro • integrar as entregas e revisar antes de atualizar o preview. Manter terminais abertos e conferir entregas ao receber aviso.

### Retorno das revisões #75/#76
- [X] Frontend • status acessível, contexto de botões e teste com nome longo.
- [X] Painel75 • rascunho, anúncio de persistência e validação de respostas em endpoint-editor.tsx.
- [X] Ingestao75 • tests/endpoint-flow.test.ts com tráfego sintético por fonte e conflitos.
- [X] Maestro • conferir conflito 409, executar a suíte integrada e validar o preview antes de concluir.

### #78 B3 • Período personalizado após #77
- [X] Ingestao75 • ac/m4-ingestao75 • overview-period.ts e testes de calendário.
- [X] Painel75 • ac/m4-painel75 • custom-period.tsx, datas obrigatórias com limites inclusivos.
- [X] Frontend • ac/m4-painel-ux • custom-period-flow.test.ts, limites UTC, isolamento e 360 px.
- [X] Maestro • ac/m4a-period78 • dashboard, API privada, consulta e validação integrada T4.

### #80 B3 • Domínio de incidente após #79
- [X] Ingestao75 • ac/m4-ingestao75 • overview-domain.ts e validação de nomes ASCII.
- [X] Painel75 • ac/m4-painel75 • overview-domain.tsx e limpeza acessível.
- [X] Frontend • ac/m4-painel-ux • overview-domain-flow.test.ts em 360 px.
- [X] Maestro • ac/m4a-domain80 • consulta parametrizada, API privada e painel. Revisão independente sobre isolamento e entradas inválidas.

### #82 B15.3 • Filtros por projeto após #81
- [X] Ingestao75 • ac/m4-ingestao75 • incident-filter.test.ts, 51 registros recentes, fuso e microssegundos.
- [X] Painel75 • ac/m4-painel75 • incident-filters.tsx com datas opcionais em conjunto.
- [X] Frontend • ac/m4-painel-ux • incident-filter-flow.test.ts e revisão independente.
- [X] Maestro • ac/m4a-filters82 • integração do painel e consulta antes do limite de 50. Relevância e sessões continuam dependentes das métricas do motor.

### #84 B15.3 • Recebimentos após #83
- [X] Ingestao75 • ac/m4-ingestao75 • tests/incident-receipts.test.ts, retenção e isolamento.
- [X] Painel75 • ac/m4-painel75 • apps/web/incident-receipts.tsx com horários UTC ou estado vazio.
- [X] Frontend • ac/m4-painel-ux • tests/incident-receipts-flow.test.ts, lista, detalhe e teclado no Chromium.
- [X] Maestro • ac/m4a-receipts84 • agregar primeiro e último received_at das evidências retidas antes do limite, integrar painel e validar T4.

### #86 B15.1–3 • Central de incidentes após #85
- [X] Ingestao75 • ac/m4-ingestao75 • tests/incident-center.test.ts, paginação e isolamento PG17.
- [X] Painel75 • ac/m4-painel75 • apps/web/incident-center-cards.tsx, identificação de projeto e horários.
- [X] Frontend • ac/m4-painel-ux • tests/incident-center-flow.test.ts, navegação e filtros em 360 px.
- [X] Maestro • ac/m4a-center86 • consulta paginada, GET privado /incidents e integração da lista e detalhe. Revisão e testes PostgreSQL e Chromium.

### #88 B15.5 • Linha do tempo após #87
- [X] Ingestao75 • ac/m4-ingestao75 • tests/incident-timeline.test.ts, dados retidos e isolamento.
- [X] Painel75 • ac/m4-painel75 • apps/web/incident-timeline.tsx, horários UTC e marcos reais.
- [X] Frontend • ac/m4-painel-ux • tests/incident-timeline-flow.test.ts, 360 px e tentativa sem confirmação.
- [X] Maestro • ac/m4a-timeline88 • integrar detalhe e histórico do alerta inicial no mesmo snapshot e validar T4.

### #90 • Revisão de cobertura após #89
- [X] Ingestao75 • contratos, persistência e testes B8–9 e B15–17.
- [X] Painel75 • notificações e configuração B16–17.
- [X] Frontend • navegação e fluxos B3–7 e B15.
- [X] Maestro • ac/m4a-coverage90 • consolidar lacunas, evidências e dependências no plano. Revisores em leitura da main, sem edições concorrentes.

### #90 • Resultado da revisão da main fe7f3df
| Prioridade e referência | Evidência e impacto | Próxima entrega e dependências |
|---|---|---|
| P1 B3–7 e B15 | main.tsx e dashboard.tsx reuniam resumo e lista. Abertura recente exigia procurar o incidente outra vez. | #91 quatro áreas, acesso direto e retorno por teclado. Sem nova API. |
| P1 B16.5–6 e B17.4 | worker/index.ts e alerts.ts expõem tentativa e confirmação. Uma rejeição comprovada aparece como entrega incerta. | #92 persistir resultado sanitizado e recibo autenticado por tentativa. Depois, histórico global filtrado e saúde da fila em Configurações. |
| P2 B8–9 e B17.3 | lab/index.ts vincula uma instalação. db/019.sql guarda as escolhas atuais. | Kit local reproduzível, segunda instalação isolada, histórico de destinos, rotação e consulta privada dos contextos sintéticos previstos em D3. Não ativar coleta fora do laboratório. |
| P2 B5, B7 e B15 | activity.tsx e incidents.ts exibem 50 itens por lista. | Mostrar ID na lista do projeto, abrir central pré-filtrada, paginar evidências com chave completa e exibir instalação. Validar expurgo e empates. Agregar tendências por período e inatividade por projeto. |
| P2 B9.5 e B16.2 | inactivity.ts calcula janelas sobre dados retidos, sem persistir transições. | Definir janela, retorno, deduplicação e retenção antes de emitir alertas de inatividade. |
| P2 B6 e B17 | archive.ts mantém restauração reversível. | Armazenamento dedicado, revisão de integridade antes de exclusão com confirmação explícita. Mudança de origem e caminho exige autorização e histórico. |
| Motor B5, B7, B15 e B16 | Aberturas e contagem de evidências não medem sessões. | M4B/C para atribuição, relevância, políticas e pausas, ações, CTA, métricas e avisos de mudança de checkout. |
| Ambiente B4, B16–19 | sessions.ts e smtp.ts usam chave efêmera e coletor local. | Sessão local e controles de conta no painel. SMTP externo, cofre, domínio, DNS, HTTPS, túnel e MFA dependem de ambiente autorizado com Hermes. Integrações de checkout permanecem futuras. |

### #91 • Navegação privada
- [X] Painel75 • ac/m4-painel75 • primary-nav.tsx e primary-nav.css.
- [X] Frontend • ac/m4-painel-ux • tests/navigation-flow.test.ts.
- [X] Maestro • ac/m4a-coverage90 • integração dos fluxos e testes existentes. Critérios de teclado, separação, filtros e larguras 360/860/1440.
- [X] Ingestao75 • parecer #92 somente leitura. Implementação após #91.

### #94 • Revisão móvel da navegação
- [X] Maestro • ac/m4a-nav-mobile • primary-nav.css e navigation-flow.test.ts. Impedir quebra de palavras a 360 px sem reduzir a altura útil abaixo de 44 px.

### #92 • Diagnóstico SMTP local
- [X] Ingestao75 • ac/m4-ingestao75 • classificador, testes de falha e recibos.
- [X] Painel75 • ac/m4-painel75 • AttemptResult.
- [X] Frontend • ac/m4-painel-ux • attempt-result-flow e revisão do cartão.
- [X] Maestro • ac/m4a-smtp92 • 020, worker, coletor, API e integração. T3/T4 com PG17, rejeição comprovada, recibos após reinício e isolamento.

### #96 • Ampliação de texto após #94
- [X] Painel75 • ac/m4-painel75 • primary-nav.css. Preservar 16 px, evitar transbordo a 320 px e 200%.
- [X] Frontend • ac/m4-painel-ux • navigation-flow.test.ts. Medir botões em Chromium, inclusive a 360 px sem quebra.

### #97 • Histórico global em Configurações
- [X] Ingestao75 • ac/m4-ingestao75 • tests/notification-history.test.ts. T4 com cursor, filtros, legado e isolamento.
- [X] Frontend • ac/m4-painel-ux • tests/notification-history-flow.test.ts. T4 privado com navegação e 360 px.
- [X] Painel75 • ac/m4-painel75 • apps/web/notification-cards.tsx. Cartões acessíveis com destinatário somente se conhecido.
- [X] Maestro • ac/m4a-history97 • API, consulta, contratos e controles do painel após #92. Totais por estado e projeto antes da paginação.

### #100 • B15.5 • Evidências retidas
- [X] Ingestao75 • ac/m4-ingestao75 • tests/evidence-pagination.test.ts, PG17, empates, expurgo e isolamento.
- [X] Frontend • ac/m4-painel-ux • tests/evidence-pagination-flow.test.ts. T4 Chromium com teclado, página seguinte e retorno.
- [X] Painel75 • ac/m4-painel75 • apps/web/evidence-navigation.tsx. Botões acessíveis e página atual.
- [X] Maestro • ac/m4a-evidence100 • revisão da API de ac/m4a-ingestao-api100 e integração do detalhe.

### #101 • B7 e B15 • Central a partir do projeto
- [X] Ingestao75 • ac/m4-ingestao75 • tests/project-center.test.ts. Validar equivalência da primeira página e continuação da consulta.
- [X] Frontend • ac/m4-painel-ux • tests/project-center-flow.test.ts. 360 px, filtros e segunda página.
- [X] Maestro • ac/m4a-project101 • ID na lista, controles e transferência dos filtros aplicados após #100.

### #102 • B5.5 • Tendência de aberturas
- [X] Ingestao75 • ac/m4-ingestao75 • tests/overview-trend.test.ts. Somas, limites UTC, filtros e períodos extensos.
- [X] Painel75 • ac/m4-painel75 • apps/web/opening-trend.tsx e opening-trend.css. Gráfico acessível e tabela de dados em 360 px.
- [X] Frontend • ac/m4-painel-ux • tests/overview-trend-flow.test.ts. Dashboard, período personalizado e largura.
- [X] Maestro • ac/m4a-trend102 • consulta e integração usando as mesmas aberturas do resumo.

### #105 • B17.6 • Armazenamento
- [X] Ingestao75 • ac/m4-ingestao75 • revisão do contrato de restauração e conflito, somente leitura.
- [X] Frontend • ac/m4-painel-ux • tests/storage-flow.test.ts. Arquivado, confirmação, conflito e foco a 360 px.
- [X] Painel75 • ac/m4-painel75 • apps/web/storage.tsx. Lista, confirmação e atualização em Configurações.
- [X] Maestro • ac/m4a-storage105 • integração privada com revisão, CSRF e recarga. Exclusão definitiva em tarefa separada.

### #106 • B6.5 e B17.6 • Revisão das dependências de exclusão
- [X] Ingestao75 • mapa de vínculos PostgreSQL e concorrência em leitura.
- [X] Frontend • revisão de confirmação, estado e acessibilidade em leitura.
- [X] Maestro • consolidar critérios, impacto no histórico e decisões de produto. Nenhuma exclusão nesta tarefa.

### #108 • B6.5 • Confirmação após conflitos no arquivo
- [X] Frontend • ac/m4-painel-ux • tests/archive-conflict-flow.test.ts. Projeto alterado após abrir confirmação, foco, conflito e recarga.
- [X] Ingestao75 • ac/m4-ingestao75 • tests/page-archive-conflict.test.ts. Página, revisão vencida, estado preservado e nova decisão.
- [X] Painel75 • ac/m4-painel75 • apps/web/archive-control.tsx. Desarmar confirmação de projeto, foco e cancelamento.
- [X] Maestro • ac/m4a-conflict108 • integrar recarga do projeto e página, testar e publicar após validação.

### #110 • B5 e B9.5 • Inatividade por projeto
- [X] Painel75 • ac/m4-painel75 • project-activity.tsx, diagnóstico acessível em UTC.
- [X] Frontend • ac/m4-painel-ux • project-activity-flow.test.ts, sessão e teclado em 360 px.
- [X] Ingestao75 • ac/m4-ingestao75 • project-activity.test.ts, isolamento e expurgo no PG17.
- [X] Maestro • ac/m4a-inactivity110 • consulta, rota privada e integração. Classificar todas as instalações incluindo as sem histórico.

### #112 • B9/B17.3 • Histórico de destinos locais após #110
- Maestro ac/m4a-destinos112 • db/021.sql, scripts, endpoint-selection, server e integração. GET privado endpoints/history, 25 mudanças reais, inclusive arquivados. Revisão independente e check.sh.
- Painel75 ac/m4-painel75 • endpoint-editor.tsx com base na main 4a8bd02, consulta sob demanda e horários UTC.
- Frontend ac/m4-painel-ux • tests/endpoint-history-flow.test.ts, T4 privado e Chromium 360 px.
- Ingestao75 ac/m4-ingestao75 • tests/endpoint-history.test.ts, T4 PG17, concorrência, isolamento e rollback.

### #114 • B16.5 e B17.4 • Diagnóstico global da fila local
- Maestro ac/m4a-fila114 • apps/admin/queue-health.ts e server.ts, main.tsx. GET /lab/queue-health privado sem parâmetros. getQueueHealth(db: Pool) retorna Promise<QueueHealth> com checkedAt ISO UTC, horários UTC ou null oldestQueuedAt, lastAttemptAt, lastAcceptedAt, oldestPendingJobAt (available_at), contagens pendingReconciliation, unfinishedAttempts, temporaryRejected, permanentRejected, pendingJobsReady, expiredLeases, quarantinedJobs. Snapshot único, somente initial para alertas.
- Painel75 ac/m4-painel75 • apps/web/queue-health.tsx, QueueHealthPanel({busy,request,run}) sob demanda, região Saúde da fila local, botões Consultar saúde da fila / Atualizar saúde da fila, time UTC, sem inferir entrega.
- Frontend ac/m4-painel-ux • tests/queue-health-flow.test.ts T4 HTTP 401/400/200, teclado, Configurações, 360 px.
- Ingestao75 ac/m4-ingestao75 • tests/queue-health.test.ts T4 PG17, elegibilidade, reconciliação, horários e jobs, isolar via baseline ou transação.

### #116 • B8–9/B17.3 • Contextos retidos por instalação
- Maestro ac/m4a-contextos116 • apps/admin/installation-contexts.ts e server.ts, installations.tsx. listInstallationContexts(db: Pool, projectId: string, installationId: string) retorna Promise<ContextSummary[] | null> para GET privado /projects/:id/installations/:installation/contexts sem parâmetros. null se ausente, [] se vazio, arquivado legível. ContextSummary = {source: "runtime"|"legacy", context: "http"|"https"|"file"|"srcdoc"|"unknown", originState: "absent"|"null"|"empty"|"present", count: number, lastReceivedAt: string}. Ordem source, context, originState ASC. Apenas agregados dos registros retidos, sem payload, sem origem bruta ou nova coleta.
- Painel75 ac/m4-painel75 • apps/web/installation-contexts.tsx, InstallationContexts({path,busy,request,run}) com path incluindo /contexts, região Contextos retidos, botões Consultar contextos / Atualizar contextos, time UTC, estado vazio Nenhum contexto retido. Sem inferir publicação.
- Frontend ac/m4-painel-ux • tests/installation-contexts-flow.test.ts T4 HTTP 401/400/404, Chromium 360 px por teclado no projeto do laboratório.
- Ingestao75 ac/m4-ingestao75 • tests/installation-contexts.test.ts T4 PG17, fontes, estados da origem, isolamento, arquivo e expurgo.

### #118 • B9 • Kit manual local
- Maestro ac/m4a-kit118 • contrato e integração privada. Usar a configuração salva e URLs reais, sem credenciais. Testar isolamento e ausência de coleta ao consultar.
- Ingestao75 ac/m4-ingestao75 • revisão de leitura do snapshot em apps/lab/index.ts, contrato, disponibilidade e isolamento entre revisões. Sem edições.
- Painel75 ac/m4-painel75 • revisão de acessibilidade da cópia e invalidação de blocos nas telas existentes. Sem edições.
- Frontend ac/m4-painel-ux • parecer #90 recebido. T4 após definição do contrato. Validar modo manual isolado sem injeção automática, em Chromium.

Contrato #118 • GET privado /projects/:id/installations/:installation/kit sem query. startAdmin recebe local.kit como 7º argumento opcional. local.kit(projectId,installationId) retorna Promise<InstallationKit | null> (null 404, falha 503). Tipo InstallationKit exportado por apps/lab/kit.ts = {projectId:string,installationId:string,distributionRevision:string,endpointRevision:string,mode:"shared"|"individual",bootstrap:string,legacy:string}. Blocos completos <script type="module">...</script> com imports relativos e destinos reais. Apenas projeto ativo do laboratório. Modo ?mode=manual em / e /vendas sem injeção.
- Painel75 ac/m4-painel75 • só apps/web/installation-kit.tsx, InstallationKitPanel({path,busy,request,run}) como InstallationContexts. Região Kit de instalação, Gerar kit / Atualizar kit, textarea readonly Bloco Bootstrap e Bloco Legacy, Copiar Bootstrap / Copiar Legacy com fallback. Sem execução. Maestro cuida de desmontar ao salvar.
- Frontend ac/m4-painel-ux • só tests/installation-kit-flow.test.ts T4 360 px login, 401/404, abrir e obter blocos por teclado sem tráfego, executar apenas os blocos gerados pelo servidor em páginas do laboratório local ?mode=manual com Playwright, validar um POST por fonte por página. Sem HTML externo.
- Ingestao75 ac/m4-ingestao75 • só tests/installation-kit.test.ts T4 PG17 local.kit, isolamento, mudança de cada revisão, alias/fixa e alternativo, arquivo, erro de banco sem cache se viável. Sem mock de URLs.

### #120 • B9 • Isolamento entre duas instâncias do laboratório após #118
- Maestro ac/m4a-isolamento120 • revisar e executar checks em PG17 e Chromium após #119. Sem alterar elegibilidade ou endpoints.
- Ingestao75 ac/m4-ingestao75 • apenas tests/kit-isolation.test.ts. Dois lab(db) reais, configurações distintas, IDs cruzados, leituras paralelas, arquivo de A sem afetar B, fechamento garantido.
- Frontend ac/m4-painel-ux • apenas tests/kit-isolation-flow.test.ts. Chromium em páginas manuais de dois lab(db) vivos. Blocos cruzados em ambas as direções sem POST ou observação, controles positivos próprios em abas novas por fonte e destino. Aguardar conclusão real dos módulos e restringir dados por instalação, sem drain.

### #122 • B15–16 • Abrir incidente a partir dos alertas
- Maestro ac/m4a-alertas122 • activity.tsx, notification-history.tsx e main.tsx. Usar GET privado do par projeto/incidente e IncidentView. Ação Abrir incidente, retorno Voltar aos alertas nos dois históricos. Foco ao abrir, retornar e em falha, preservar filtros e página. 404 com mensagem Incidente indisponível. Atualize o histórico.
- Painel75 ac/m4-painel75 • apenas apps/web/notification-cards.tsx, base main f2a8f65. Adicionar props busy:boolean e onOpen:(item:NotificationItem)=>void. Botão Abrir incidente contextualizado, id notification-open-${item.id}. Sem rede.
- Frontend ac/m4-painel-ux • só tests/notification-incident-flow.test.ts T4 global 360 px página 2 filtrada, Enter, detalhe correto, retorno à página e foco. Usar histórico e botão Voltar aos alertas.
- Ingestao75 ac/m4-ingestao75 • só tests/alert-incident-flow.test.ts T4 360 px no histórico do projeto, Enter, detalhe, retorno e foco. Simular 404 apenas na segunda abertura, conferir mensagem e foco no acionador.

### #124 • B4 • Expiração do painel privado ocioso
- Maestro ac/m4a-sessao124 • apps/admin/server.ts, apps/web/main.tsx. GET /report inclui remainingMs numérico calculado ao final, 401 sem conteúdo se expirado ou revogado durante o relatório. Limpar painel ao vencer e ao retomar, descartar respostas anteriores. Aviso Sessão expirada. Entre novamente.
- Ingestao75 ac/m4-ingestao75 • apenas tests/report-expiry.test.ts T4 HTTP de prazo restante, não renovação, expiração e revogação durante relatório pendente, relógio injetado.
- Frontend ac/m4-painel-ux • apenas tests/idle-session-flow.test.ts T4 Chromium com page.clock e relógio injetado. Conferir expiração sem clique, login limpo e descarte de resposta antiga de projeto retida até novo login.
- Painel75 ac/m4-painel75 • revisar acessibilidade da expiração e foco no login, leitura apenas.

### #126 • B9 • Explicar disponibilidade do kit
- Painel75 ac/m4-painel75 • apenas apps/web/installation-link.tsx, componente InstallationLink({linked,archived}) booleanos. Se !linked, explicar “Instalação sem vínculo com o laboratório ativo.” e ausência do kit. Se linked e archived, “Kit indisponível enquanto o projeto estiver arquivado.” Se ativo e vinculado retornar null. Sem CSS global.
- Frontend ac/m4-painel-ux • apenas tests/installation-link-flow.test.ts. T4 360 px, confirmar kit ativo no laboratório, criar instalação irmã, aviso e ausência do botão nela, arquivar e verificar aviso do vínculo arquivado. Conferir largura.
- Maestro ac/m4a-vinculo126 • integrar em installations.tsx e validar T4 em PG17 e Chromium.

### #128 • T4 • Fechamento dos recursos de isolamento
- Ingestao75 ac/m4-ingestao75 • apenas tests/close-resources.ts. export async function closeResources(actions: Array<()=>Promise<unknown>>):Promise<void>. Percorrer na ordem fornecida, aguardar cada ação mesmo após falhas, reportar AggregateError com todas as falhas.
- Frontend ac/m4-painel-ux • apenas tests/close-resources.test.ts. T4 sem serviços, conferir sequência, continuidade, falha síncrona e assíncrona, AggregateError e sucesso. Importar de ./close-resources.js.
- Maestro ac/m4a-recursos128 • integrar nos dois testes kit-isolation, navegador antes dos laboratórios, pool por último, validar T4.

### #130 • B5 • Foco após atualização da visão geral
- Perda de foco reproduzida em 520 × 296 ao usar Enter. Painel75 em ac/m4-painel75 corrige dashboard.tsx. Frontend em ac/m4-painel-ux cobre sucesso, 503 e nova tentativa em dashboard-focus-flow.test.ts. Maestro integra em ac/m4a-foco130 e valida PG17 e Chromium. Preservar foco na carga inicial e retorno do detalhe.

### #133 • B17.6 • Restauração de homônimos
- Frontend ac/m4-painel-ux • tests/storage-homonyms-flow.test.ts. Cancelar A, restaurar B e conferir identidades, revisões e incidentes em 360 px.
- Ingestao75 • revisão independente. Maestro ac/m4a-homonimos133 • associar Cancelar ao resumo em apps/web/storage.tsx e testar os três controles com nome e origem iguais no PG17 e Chromium.

### #135 • B6.5 e B17.6 • Exclusão definitiva sem retenção
- [X] Decisão do proprietário #106. Impacto alto e irreversível. Arquivamento permanece reversível.
- [ ] Ingestao75 em ac/m4-ingestao75 • especificar casos T4 para ocorrências compartilhadas entre páginas, registros sem vínculo e isolamento. Frontend em ac/m4-painel-ux • verificar cópias em memória e no navegador. Revisões somente leitura.
- [ ] Maestro • separar página e projeto, definir tratamento dos vínculos compartilhados, filas em curso, cópias de segurança e restauração sem reintrodução. Se o expurgo integral e isolado não for garantido, impedir a operação antes da escrita.
- [ ] T4 com fixtures sintéticas • confirmação por alvo e revisão, cancelamento sem efeito, conflito sem repetição, concorrência, rollback, ausência de dados do alvo e preservação dos demais. Nenhuma exclusão em ambiente real.

#### #135 • Primeira etapa • Projetos arquivados
- [X] Maestro em ac/m4a-projeto135 • apps/admin/delete-project.ts, server.ts, apps/web/main.tsx e storage.tsx. POST privado /projects/:id/delete com CSRF e {revision, confirmId}. Sucesso 204, entrada inválida 400, ausente 404 e conflito 409. Bloquear projeto ativo, vínculo ao laboratório em execução e referências cruzadas.
- [X] Ingestao75 em ac/m4-ingestao75 • tests/delete-project.test.ts para isolamento, conflitos e rollback em PG17.
- [X] Painel75 em ac/m4-painel75 • apps/web/delete-project.tsx para confirmação por UUID, aviso irreversível e cancelamento.
- [X] Frontend em ac/m4-painel-ux • tests/delete-project-flow.test.ts para teclado, homônimos e envio único em Chromium a 360 px.

#### #135 • Abas da mesma origem
- [X] Frontend em ac/m4-painel-ux • tests/delete-project-tabs.test.ts. Maestro em ac/m4a-abas135 • main.tsx e storage.tsx. Ingestao75 revisou sessão e concorrência. Testado no Chromium com duas abas, confirmações concorrentes, retomada e 401.

#### #135 • Página arquivada
- Maestro ac/m4a-pagina135 • apps/admin/delete-page.ts, server.ts, apps/web/pages.tsx e main.tsx. Exclusão em projeto ativo de laboratório desvinculado, com POST privado, UUID e revisão, sem remover página irmã nem regra independente. Recusar conflito de isolamento.
- Ingestao75 ac/m4-ingestao75 • tests/delete-page.test.ts. Frontend ac/m4-painel-ux • tests/delete-page-flow.test.ts. Aceite PG17 e Chromium em dados sintéticos com confirmação por teclado, cancelamento, preservação de irmã e bloqueio de incidente compartilhado.

### #139 • Encerramento do preview
- [X] Frontend ac/m4-painel-ux • tests/lab-shutdown.test.ts. Maestro ac/m4a-encerramento139 • listeners em apps/admin/server.ts, apps/public/app.ts e apps/lab/index.ts. Ingestao75 revisou encerramento efetivo dos seis sockets e falhas parciais.

### #142 • M4B B5 • Cobertura das métricas de sessões
- Maestro ac/m4b-metricas142 • packages/analytics/session-metrics.ts, apps/admin/overview.ts, apps/web/dashboard.tsx e tests/overview.test.ts. Sem alterar ingestão v1. Contar evidências retidas por recebimento UTC e incidente filtrado, sem presumir sessões. Ocultar taxa parcial por padrão.
- Ingestao75 ac/m4-ingestao75 • packages/analytics/session-metrics.test.ts com T5 puro para disponibilidade, contagens, taxa e invariantes.
- Painel75 ac/m4-painel75 • apps/web/session-metrics.tsx. Acessibilidade, distinguir zero, cobertura parcial e desconhecida.
- Frontend ac/m4-painel-ux • tests/session-metrics-flow.test.ts para API privada e painel, duas fontes v1, filtros, 360 e 520 px. Revisão e validação PG17 e Chromium pelo Maestro.

### #143 • M4B T5 • Vínculo sintético explícito
- Maestro ac/m4b-vinculo143 • packages/analytics/session-links.ts. Agregar apenas evidências únicas de uma janela de teste. Sem ingestão nova. Respeitar instalação, origem e identificador autorizado. Não inferir elegibilidade.
- Ingestao75 ac/m4-ingestao75 • packages/analytics/session-links.test.ts. Duas fontes, contextos distintos, vínculo ausente, ordem, entradas vazias e contagens.
- Frontend ac/m4-painel-ux • revisão independente do contrato e riscos de interpretação. Validar com suíte isolada e CI antes da integração.

### #146 • M4B B13.1–3 • Atribuição sintética
- Maestro ac/m4b-trafego146 • packages/analytics/traffic.ts. Contrato puro para sinais normalizados de uma observação autorizada. Não receber URLs, identificadores brutos ou inferir sessões.
- Ingestao75 ac/m4-ingestao75 • packages/analytics/traffic.test.ts. Matriz T5, conflitos, ordem e duplicatas.
- Frontend ac/m4-painel-ux • packages/analytics/traffic-validation.test.ts. Rejeição de campos e valores inválidos sem vazamento.
- Painel75 ac/m4-painel75 • revisão independente de classificação e privacidade. Suíte completa e integração pelo Maestro.

### #147 • M4B B13.4 • Percentuais por categoria em laboratório
- Maestro ac/m4b-percentuais147 • packages/analytics/percentages.ts. Configuração sintética completa por ação e categoria, sem execução de ações.
- Ingestao75 ac/m4-ingestao75 • packages/analytics/percentages.test.ts. Matriz T5 de independência, cópia imutável e consulta.
- Frontend ac/m4-painel-ux • packages/analytics/percentages-validation.test.ts. Negativos, passos incorretos, incompletos, campos extras e valores não numéricos.
- Painel75 ac/m4-painel75 • revisão de contrato. Validação integrada pelo Maestro.

### #149 • M4B B11 • Percentuais salvos por projeto
- Maestro ac/m4b-politicas149 • db/022.sql, scripts de migração, apps/admin/project-percentages.ts, server.ts e integração no painel. Uma matriz por projeto local com revisão própria, início zerado, bloqueio de arquivado e remoção junto do projeto.
- Ingestao75 ac/m4-ingestao75 • tests/project-percentages.test.ts. Isolamento, conflitos, arquivo e no-op.
- Painel75 ac/m4-painel75 • apps/web/percentage-fields.tsx. Oito seletores independentes responsivos e acessíveis, sem chamadas HTTP.
- Frontend ac/m4-painel-ux • tests/project-percentages-flow.test.ts. Edição por teclado em 360 px e persistência após recarregar. Nenhuma ação ativada.

### #151 • M4B • Seleção percentual estável
- Maestro ac/m4b-selecao151 • packages/analytics/traffic-selection.ts e DECISIONS.md. SHA-256 com bucket uniforme estável por projeto, instalação, origem, sessão, ação e categoria. Ampliar o percentual mantém seleções anteriores.
- Ingestao75 ac/m4-ingestao75 • packages/analytics/traffic-selection.test.ts. Repetição entre fontes, isolamento dos escopos, monotonicidade, bordas, ausência e indisponibilidade.
- Frontend ac/m4-painel-ux • revisão somente leitura da saída e privacidade.
- A saída de seleção não comprova elegibilidade, autorização ou mitigação. Sem navegação ou aplicação real.

## #154 • M4B T5 • Sessões locais

- Maestro no andar Sessao154, ac/m4b-sessao154. Contrato opcional, Runtime, Legacy, ingestão, migração 023 e testes de navegação.
- Ingestao75 entregou tests/session-ingestion.test.ts. Frontend revisou a persistência. Dúvidas técnicas seguem ao Maestro.
- Aceite em PG17 e Chromium com isolamento, abas, navegação, repetição, vencimento e preservação de evidências.

## #153 • Avaliação local das políticas

- Maestro em Politicas153, ac/m4c-politicas153. packages/policies/evaluate.ts e evaluate.test.ts. Dependências #146, #149, #151, #154.
- Frontend revisa somente leitura. T5 cobre original, escopo, autorização, pausas, prazo, destino, sessão e percentuais independentes. A execução no navegador e a persistência das políticas seguem pendentes.

- Continuação #153 no andar Politicas153, branch ac/m4c-vinculo153. Maestro integra apps/lab/incident-session.ts e compartilha o cálculo do hash de apps/public/session-links.ts. Frontend revisa a leitura. T5 em tests/incident-session.test.ts com ingestão HTTP, worker e PostgreSQL.

## #153 • Configuração das políticas por projeto

GET e POST privados em /projects/:id/policies. Regras independentes de página e CTA com habilitação, pausa e caminho original. Gravação com revisão e histórico das 25 mudanças mais recentes.

- Maestro em ac/m4c-config153 integra db/024.sql, API, scripts, painel e T5.
- Frontend em ac/m4-painel-ux escreve tests/project-policies-flow.test.ts para login, gravação, histórico e largura. Ingestao75 em ac/m4-ingestao75 escreve tests/project-policies.test.ts para concorrência e isolamento. Painel75 em ac/m4-painel75 escreve apps/web/project-policies.tsx com conflito, histórico e leitura em arquivo.

## #153 • Pausa das duas políticas numa página

- Maestro em Pausa153, ac/m4c-pausa153. Migração 025, apps/admin/pages.ts e server.ts, painel Pages, verificação local e scripts. POST /projects/:id/pages/:pageId/pause com revision e paused boolean. Histórico por página sem retenção após exclusão.
- Frontend em ac/m4-painel-ux cria tests/page-pause-flow.test.ts para teclado, recarga e isolamento em 360 px. Ingestao75 em ac/m4-ingestao75 cria tests/page-pause.test.ts para concorrência e isolamento PG17. Painel75 revisa somente leitura.

## #153 • Cadastro de CTAs por página

- Maestro em Ctas153, ac/m4c-ctas153. Migração 026, API privada, catálogo local de links e integração do painel. Chave por página e caminho, revisão individual e remoção em cascata.
- Painel75 em ac/m4-painel75 cria apps/web/page-ctas.tsx. Frontend em ac/m4-painel-ux cobre edição e persistência em tests/page-ctas-flow.test.ts. Ingestao75 em ac/m4-ingestao75 cobre isolamento e concorrência em tests/page-ctas.test.ts.

- [ ] B12 • Reconhecer pontos de conversão nas páginas autorizadas, tratar links compartilhados por mais de uma oferta e suportar outros tipos de CTA. Validar a avaliação por ação e a execução separadamente.

## #153 • Reconhecimento de links no original do laboratório

- Maestro em Descoberta153 ac/m4c-descoberta153 integra leitura do HTML, migração 027, persistência e painel. Nenhum acesso a URL fornecida pelo usuário.
- Ingestao75 em ac/m4-ingestao75 cria tests/cta-discovery.test.ts para validar isolamento do catálogo. Frontend em ac/m4-painel-ux cria tests/cta-discovery-flow.test.ts com Chromium 360. Painel75 em ac/m4-painel75 revisa o fluxo em leitura.

## #153 • Contagem dinâmica no original local

- Maestro em Dinamicos153 ac/m4c-dinamicos153 implementa diagnóstico no HTML de apps/lab com teste Chromium em tests/cta-live.test.ts. O navegador conta as três rotas conhecidas após alterações no DOM, sem transmitir dados ou alterar o cadastro.
- Painel75 em ac/m4-painel75 revisa acessibilidade e isolamento em leitura. Validar 360 px, teclado, inclusão, alteração, remoção, base e ausência na cópia.

## #153 • Avaliação integrada em leitura

- Maestro em Avaliar153 ac/m4c-avaliar153 integra apps/lab/policy-evaluation.ts, packages/policies/evaluate.ts e tests/policy-evaluation.test.ts. Usar um snapshot PG17 da página servida, sessão, ocorrência, configuração e CTA. Conferir pausa, vínculo, destino, prazo e percentuais sem executar ações.
- Painel75 em ac/m4-painel75 revisa a integração em leitura, com atenção a isolamento e ausência de identificadores na saída.

## #153 • Avaliação no painel privado

- Maestro em Diagnostico153 ac/m4c-diagnostico153 integra POST privado /lab/policy-evaluation, formulário no projeto do laboratório e código de sessão sintética disponível sob demanda na cópia. Apenas leitura. Validar sessão, CSRF, projeto e campos fechados.
- Painel75 em ac/m4-painel75 entrega apps/web/policy-outcome.tsx para apresentar o resultado sem identificadores de sessão. Frontend em ac/m4-painel-ux revisa acessibilidade em leitura. Maestro cobre o fluxo em tests/policy-panel.test.ts com PG17, Chromium e teclado a 360 px.

## #153 • Ensaio manual dos destinos no painel privado

- Maestro em Ensaio153 ac/m4c-ensaio153 integra apps/lab/policy-evaluation.ts, apps/web/policy-outcome.tsx e tests/policy-panel.test.ts. Só oferecer os destinos selecionados da origem local em nova aba, sem transmitir sessão ou iniciar coleta. Validar teclado, bloqueios e URLs com Chromium e PG17.
- Painel75 em ac/m4-painel75 revisa isolamento e acessibilidade em leitura.

## #153 • Modo combinado no diagnóstico

- Maestro em Combinado153 ac/m4c-combinado153 integra modo configurado e seleção efetiva em packages/policies/evaluate.ts, apps/web/policy-outcome.tsx e respectivos testes. Cobrir quatro combinações, pausa, prazo e percentual zero, sem registrar mitigação.
- Painel75 em ac/m4-painel75 revisa clareza e acessibilidade em leitura.

## #153 • Execução de cenário privado

- Maestro em Cenario153 ac/m4c-cenario153 implementa em apps/admin/server.ts e apps/web/policy-panel.tsx uma navegação privada de teste com prioridade da página e CTA explícito quando selecionado sozinho. Cobrir uso único, sessão, prazo, ausência de referenciador e destinos reais em tests/policy-panel.test.ts.
- Painel75 em ac/m4-painel75 revisa isolamento e acessibilidade em leitura.

## #153 • Rodada explícita na cópia de laboratório

- Maestro em Copia153 ac/m4c-copia153 integra apps/lab/index.ts e apps/lab/copy-trial.ts com passagem privada em apps/admin, painel em apps/web/policy-panel.tsx, teste de isolamento em tests/copy-trial.test.ts e Chromium em tests/policy-panel.test.ts. Somente na cópia local, iniciar teste visível, usar sessão existente, ocorrência, políticas e destinos fixos. Verificar 303, CTA, pausa, origem e ausência de transmissão externa.
- Painel75 em ac/m4-painel75 revisa o diff em leitura.

## #153 • Prazo de chegada à cópia local

- Maestro em Prazo153 ac/m4c-prazo153 integra medição monotônica em apps/lab/copy-trial.ts e explicação em apps/web/policy-panel.tsx. Validar limite, repetição, CTA independente e ausência de navegação tardia em tests/copy-trial.test.ts.
- Painel75 em ac/m4-painel75 revisa em leitura os limites e o comportamento do CTA.

## #153 • Primeira renderização de conteúdo

- Maestro em Pintura153 ac/m4c-pintura153 implementa apps/lab/paint.ts e index.ts, tests/paint.test.ts e tests/policy-panel.test.ts. Conferir FCP em Chromium, destino do 303, fallback, 360 px e nenhuma transmissão da métrica.
- Painel75 em ac/m4-painel75 revisa em leitura o ciclo da medição e acessibilidade.

## #153 • Visita de teste iniciada na cópia local

- Maestro em Visita153 ac/m4c-visita153 integra apps/lab/visit.ts e index.ts com tests/visit.test.ts. Testar navegação por ação explícita sem painel, isolamento loopback, ausência de sessão, gravações e política inativa.
- Painel75 em ac/m4-painel75 revisa em leitura o isolamento e o formulário.

## #153 • Feedback do proprietário sobre painel confuso e testes bloqueados

- Impacto alto. A cópia mostrava a mesma resposta para falta de sessão, regras inativas, CTA ausente e percentual zero. O preview efêmero reiniciava sem regras ou ofertas. Depende de cadastro, sessão e política.
- Maestro em Ajuda153 ac/m4c-ajuda153 ajusta apps/lab, apps/web e testes de visita e painel. Preparar exemplo apenas na criação do preview sintético e dar atalhos e orientações. Validar ambos os botões e bloqueios no Chromium.
- Painel75 em ac/m4-painel75 revisa clareza em leitura.

## #153 • Feedback do proprietário sobre prioridade e organização do painel

- Impacto alto. Priorizar o motor e verificar que o exemplo a 100% não mascara regressões de configuração. Maestro no andar Aceite153 ac/m4c-aceite153 amplia tests/preview-example.test.ts no PG17 e Chromium. Validar fontes, ocorrência, alerta único, alteração independente por tráfego, pausa e retomada.
- Frontend em ac/m4-painel-ux avalia em leitura a jornada do proprietário em apps/web/main.tsx. Propor agrupamento por tarefa sem perder controles, acessibilidade ou rascunhos. A implementação visual depende do inventário de fluxos e dos critérios de regressão do motor.
- Painel75 em ac/m4-painel75 revisa em leitura a cobertura do aceite local.

## #153 • Atalhos por objetivo e continuidade da equipe

Impacto alto. Retomar paralelismo após aceite #173. Base 3dee4af. Maestro em Grupos153 ac/m4c-grupos153 integra main.tsx, style.css e scripts/check.sh. Painel75 ac/m4-painel75 cria apenas apps/web/project-links.tsx com ProjectLinks({lab:boolean}), mantendo grupo Seções do projeto, destinos e foco, quatro grupos por objetivo. Frontend ac/m4-painel-ux amplia apenas tests/policy-panel.test.ts para grupos, largura e teclado. Ingestao75 ac/m4-ingestao75 revisa somente em leitura a cobertura de visita comum e isolamento no laboratório. Sem modificar contratos nem execução.
Ingestao75 em ac/m4-ingestao75 implementa tests/original-example.test.ts para validar em Chromium o original intacto nas duas rotas com exemplo ligado. Maestro executa em PG17 isolado.

## #153 • Rascunho da avaliação
Impacto médio. Base d6feede. Maestro em Rascunho153 ac/m4c-rascunho153 mantém formulário por projeto e invalida resultados inclusive respostas atrasadas em main.tsx e policy-panel.tsx. Frontend ac/m4-painel-ux amplia tests/policy-panel.test.ts. Ingestao75 ac/m4-ingestao75 revisa corridas e privacidade em leitura. Painel75 ac/m4-painel75 revisa foco e feedback em leitura. Validar Chromium e PG17.

## #153 • Distância até homologação
Impacto alto. Base 547cf55. Maestro em Prontidao153 ac/m4c-prontidao153 confere roadmap e ensaia backup e restauração somente no PostgreSQL descartável de scripts/check.sh. Ingestao75 ac/m4-ingestao75 revisa lacunas do motor e testes de sessão. Frontend ac/m4-painel-ux verifica cobertura dos fluxos de navegador. Painel75 ac/m4-painel75 verifica dependências da homologação. Revisões somente leitura. Sem acesso à VPS.
Frontend em ac/m4-painel-ux acrescenta tests/ordinary-monitor.test.ts. Validar Chromium na cópia local em monitoramento sem políticas, sem botões, cliques comuns e deduplicação após recarga. Maestro executa PG17.
Ingestao75 ac/m4-ingestao75 cobre mistura de evidências com e sem session_hash em tests/overview-links.test.ts. Maestro corrige apps/admin/overview.ts, preserva taxa indisponível sem prova.
Ingestao75 revisa em leitura o ensaio de restauração e readiness em scripts/check.sh.

## #153 • Sessões vinculadas no Dashboard
Impacto alto. Maestro em Sessoes153 ac/m4b-sessoes153 implementa overview.ts, session-metrics.ts e overview-links.test.ts. Base main 483fa26. BACKLOG Sessoes153. Somente vínculos ativos com projeto, instalação, origem e hash iguais. Sem vínculo ativo conta como evidência sem vínculo. Cobertura unavailable se zero sessões, partial se mista, complete se só vinculadas. eligible, mitigated, mitigationRate sempre null. Sem alterar coleta, serviços ou commits. Preserve demais entregas. Informe ao Maestro.
Frontend Crie apenas tests/active-metrics-flow.test.ts Chromium 360 px no seu andar ac/m4-painel-ux, lab com visita real e duas fontes, Dashboard Sessões vinculadas 1, taxa indisponível.
Ingestao75 Crie apenas tests/active-metrics.test.ts PG17 no seu andar ac/m4-ingestao75 para overview. Deduplicação, expiração antes da limpeza, isolamento, origem e limites.
Painel75 Atualize apenas apps/web/session-metrics.tsx no seu andar ac/m4-painel75 baseado em main. Mensagem clara sobre vínculos temporários de 24h e ausência de medição de ações quando sessions numérico mas eligible e mitigated null. Manter Sessões vinculadas e Taxa de mitigação indisponível, inclusive partial sem medição de ações.
Revisão cruzada de overview.ts por Ingestao75 e da mensagem de cobertura pelo Frontend.

## #153 • Matriz de tráfego e preparo de homologação
Impacto alto. Maestro em Trafego153 ac/m4b-trafego153 integra T5 e prepara pacote local reproduzível em scripts, sem VPS ou nova coleta. Base f2ef702.
Frontend • Crie em ac/m4-painel-ux somente tests/traffic-matrix.test.ts. T5 Chromium real com lab(db) prepareExample, duas fontes e visita explícita no / da cópia. Configure via repositório página 100 para paid e referral e 0 demais, conversão 100 para organic e unknown e 0 demais. Clique em ambas ações nas 4 categorias, verifique URL e corpo do destino final ou bloqueio por 0%, mesma sessão, incidente e alerta únicos. Sem parâmetros reais.
Ingestao75 • Crie em ac/m4-ingestao75 somente tests/traffic-scope.test.ts. PG17 com prepareExample, confirmedSession e diagnosePolicy para 4 categorias, unavailable e inválida, teste percentuais intermediários e determinismo e confira que avaliar não insere evidências, alertas ou observações e não renova sessão.
Painel75 • Revisão em leitura de lacunas e mínimo seguro de pacote versionado do build local para ensaio de restauração sem qualquer implantação. Examine scripts e configuração de build.
Revisão cruzada em leitura de scripts/package.sh e scripts/check-package.sh por Ingestao75 e revisão da matriz de tráfego por Frontend.
## #153 • Retorno de versão no banco restaurado
Impacto alto. Maestro em Retorno153 ac/m5-retorno153 integra scripts/check.sh, scripts/check-package.sh, scripts/package.sh e CI após #178. Somente laboratório isolado. Base dos agentes f2ef702.
Ingestao75 • Implemente em ac/m4-ingestao75 somente scripts/restore-alerts.sql, fixture T6 PostgreSQL17 isolada antes do pg_dump após testes. Projeto sintético ativo e instalação UUID fixo 53000000-0000-4000-8000-000000000153. Três incidentes com outbox initial e notification_attempts correspondentes, um accepted smtp, outro uncertain transport e outro pending sem recibo. Timestamps fixos. Use schema db até 027. Não crie itens elegíveis para envio.
Frontend • Implemente em ac/m4-painel-ux somente scripts/verify-restored-alerts.mjs. Script T6 lido via node --input-type=module em stdin, cwd raiz do pacote extraído com ./dist/apps/worker/index.js. DATABASE_URL exclusivo de restore_check validado pelo Maestro, conferir current_database antes. Verifique instalação UUID 53000000-0000-4000-8000-000000000153, três alertas initial aceito SMTP, uncertain transport e pending sem recibo, nenhum elegível. Compare estado antes/depois de deliverOne, retorno false e zero conexões em um servidor net loopback efêmero de teste que fecha cada socket imediatamente. Feche recursos. Sem registrar dados sensíveis.
Painel75 • Revisão curta somente leitura de rollback N−1 em scripts/package.sh e scripts/check-package.sh no andar Trafego153 d9484b5. Identifique garantias necessárias para executar a versão anterior em restore_check. Não editar.

## #135 • Validação de privacidade em restauração
Impacto alto. Maestro em ExclusaoT6 ac/m5-exclusao135 integra prova de snapshot antigo isolado e ausência de vestígio após exclusão em snapshot novo, usando PG17 efêmero e fixtures somente sintéticas. Proibido atuar no preview e VPS para estes testes. Base 3379a58. Cada agente atua apenas no arquivo a seguir.
Ingestao75 • Crie somente scripts/restore-project.sql em ac/m4-ingestao75. Fixture sintética T6 PG17 projeto A arquivado original http://127.0.0.1:53135. ID a1350000-0000-4000-8000-000000000001. TODOS os identificadores UUID de A devem começar por a1350000 (inclusive tokens, instalação, etc sempre que possível). Incluir página, instalação, observação + job, sessão, evidência vinculada a incidente, alerta accepted e tentativa, oferta e histórico. Garantir compatibilidade com deleteProject acionado pelo Maestro. SQL só insere, sem exclusões.
Frontend • Crie somente scripts/restore-page.sql em ac/m4-painel-ux. Fixture T6 PG17 projeto B ativo original http://127.0.0.1:53136 ID c1350000-0000-4000-8000-000000000001 com instalação e página irmã / de ID c1350000-0000-4000-8000-000000000002. Página alvo /vendas arquivada ID b1350000-0000-4000-8000-000000000001. UUIDs de dependentes exclusivos do alvo começam b1350000 (obrigatório incidente, observação, CTA, etc), demais de B começam c1350000. Sem vestígio b1350000 nos registros que sobrevivem a deletePage. Inclua CTA, histórico, pausa, incidente, evidência e observação exclusivos da página alvo. SQL só insere, sem exclusões.
Painel75 • Revisão só leitura da viabilidade de um marcador global aleatório de geração de backups no banco, trocado a cada exclusão definitiva e validado contra origem confiável antes de  restaurar. Considere expurgo de backups e perda do banco. Sem editar.
Revisão cruzada de db/028.sql e do ensaio de isolamento pelos três agentes, em leitura.

## #153 • Visita comum e comprovação de chegada
Maestro em Visita181 ac/m4c-visita181 integra tests/ordinary-active.test.ts. T5 separa seleção das duas ações em visita comum local e chegada observada em ensaio explícito, inclusive CTA sem interação e origem original. Nenhuma alteração da navegação automática ou da contagem de mitigação. Frontend em ac/m4-painel-ux revisa o teste em leitura.
Maestro também ajusta a orientação em apps/lab/visit.ts. Cobrir falha de chegada após 303 em navegador isolado, nova tentativa bem-sucedida e métricas após cada fase.

## #153 • Checkout indisponível após 303
Maestro em Chegada153 ac/m4c-chegada153 integra o caso ao T5 do PR #181 após aprovação. Ingestao75 em ac/m4-ingestao75 cria somente tests/checkout-failure.ts, falha única 503 limitada ao checkout premium da instância original do teste via fastify.initialization. Painel75 em ac/m4-painel75 revisa a comprovação da cadeia e do conteúdo em leitura. Sem mudar a aplicação, preview ou serviços externos.

## M5 • Assinatura local e reinstalação no retorno
- Maestro em Assinatura182 ac/m5-assinatura182 implementa scripts/lab-signature.mjs e integra scripts/check-package.sh. Assinatura Ed25519 local associada ao perfil, revisão e bytes do pacote. Verificar antes de extrair e repetir com árvore limpa ao retomar N. Sem exportar chaves nem alterar infraestrutura.
- Ingestao75 em ac/m4-ingestao75 cria scripts/lab-signature.test.mjs com node:test e dados temporários. Frontend em ac/m4-painel-ux revisa isolamento do retorno e Painel75 em ac/m4-painel75 revisa verificação da assinatura em leitura. Testar adulteração, troca de revisão, chave alheia, saída vazia nas recusas e T6 completo.

## M5 • Imagem descartável do laboratório
- Maestro em Imagem183 ac/m5-imagem183 integra scripts/check-image.sh, scripts/check-package.sh e scripts/lab.Dockerfile. Montar apenas a partir do pacote verificado e Node local, sem rede de build ou publicação. Verificar isolamento e depois inicialização e encerramento com PG17 sintético sem portas publicadas.
- Ingestao75 em ac/m4-ingestao75 cria scripts/verify-image.mjs para conferir processo e conteúdo isolados. Frontend em ac/m4-painel-ux cria scripts/verify-image-http.mjs para consultar o laboratório iniciado. Painel75 em ac/m4-painel75 revisa em leitura. T6 obrigatório.
- Segunda entrega M5 no mesmo andar. Maestro restringe a conta SQL da aplicação no PG17 temporário, interrompe e restabelece apenas SELECT em jobs nesse banco sintético e testa /live, /ready, acesso administrativo e recuperação do mesmo processo.
- Após revisão Frontend, Ingestao75 em ac/m4-ingestao75 cria scripts/image-job.sql para inserir uma observação sintética da origem original no banco recém-criado da imagem enquanto jobs está indisponível. Maestro verifica pending antes da recomposição e done depois, sem incidente ou alerta.

## M5 • Inicialização com banco indisponível ou incompleto
- Maestro em Inicio184 ac/m5-inicio184 integra apps/lab/start.ts, apps/lab/startup.ts e scripts/check-image.sh. Recusar antes de abrir portas e de popular o exemplo. T6 na imagem descartável sem rede externa, com esquema até 027 e completo.
- Ingestao75 em ac/m4-ingestao75 cria scripts/verify-startup-failure.mjs. Frontend em ac/m4-painel-ux revisa ciclo de vida e Painel75 em ac/m4-painel75 revisa SQL em leitura. Testar também rejeição de coluna ausente e recuperação completa.

## M5 • T6 geração ausente e leitura negada
- Maestro em Geracao185, ac/m5-geracao185, scripts/check-image.sh e scripts/verify-startup-failure.mjs. Validar recusa com tabela vazia, reparo por 028 e recusa sem SELECT de jobs, sem criar projetos. Revalidar partida normal após devolver acesso.
- Ingestao75 em ac/m4-ingestao75 revisa o isolamento e os controles de recuperação sem editar arquivos.
- Sequência local do Maestro em Geracao185, scripts/check.sh. No backup sintético já recusado, testar geração ausente e referência externa malformada com código 2, distinto de divergência válida com código 1. Frontend em ac/m4-painel-ux revisa o controle em leitura.

## M5 • Integridade do backup no T6
- Maestro em Backup186 ac/m5-backup186 implementa scripts/backup-integrity.mjs, scripts/check-backup.mjs e scripts/check.sh. Assinar arquivo PG17 em memória com geração e chave efêmera independente. Só repassar os bytes verificados ao pg_restore. Exercitar corrupção real e troca de geração antes de criar o banco alvo.
- Ingestao75 em ac/m4-ingestao75 escreve scripts/backup-integrity.test.mjs. Frontend em ac/m4-painel-ux revisa a integração sem edições. Node test, PG17 e T6 pelo Maestro.
- Segunda etapa do Maestro em Backup186, scripts/check-backup.mjs. Submeter arquivo incompleto assinado a leitura sem execução de SQL, exigir recusa pelo PG17 e leitura positiva do arquivo completo. Revisão Ingestao75 somente leitura.

## M5 • Falha intermediária e nova tentativa
- Maestro em Rollback187 ac/m5-rollback187 integra scripts/check-backup.mjs e T6 com conflito de índice após carga. Comparar restore_control sem transação e restore_check com transação usando os mesmos bytes verificados. Mover apenas a sentinela para outro esquema e repetir no mesmo destino.
- Ingestao75 em ac/m4-ingestao75 cria scripts/verify-rollback.sql. Frontend em ac/m4-painel-ux revisa em leitura. PG17, recuperação e comparação de dados pelo Maestro.
- Etapa seguinte do Maestro em Rollback187, scripts/check.sh e scripts/restore-structure.sql. Comparar índices, restrições e gatilhos públicos antes e depois do retorno de versão. Usar restore_control incompleto como controle negativo. Revisão Ingestao75 somente leitura.

## M5 • Contrato de colunas e sequências após restauração
- Maestro em Colunas188 ac/m5-colunas188 amplia scripts/restore-structure.sql e scripts/check.sh. Comparar ordem lógica, nome, tipo, nulabilidade, padrão e identidade. Segunda etapa confere parâmetros e vínculo das sequências. Testar divergências isoladas e rollback em PG17 descartável antes do T6.
- Ingestao75 em ac/m4-ingestao75 cria scripts/restore-column-cases.sql. Frontend em ac/m4-painel-ux revisa a integração em leitura. Maestro valida PG17 e compara os dois pontos de restauração.

## M5 • Partida local de diagnóstico sem demonstração
- Maestro em Api189 ac/m5-api189 implementa apps/public/diagnostic.ts, package.json e scripts/check-image.sh. Perfil independente e somente leitura na imagem isolada. Validar esquema mínimo, recusa de ingestão, saúde, perda e retorno de acesso, encerramento e ausência de dados gerados. Preservar npm start e preview.
- Ingestao75 em ac/m4-ingestao75 escreve scripts/verify-diagnostic.mjs. Frontend em ac/m4-painel-ux revisa processo e autorização em leitura. Maestro executa PG17 e T6.
- Segunda etapa do Maestro em Api189, scripts/diagnostic.Dockerfile, scripts/check-image.sh e scripts/verify-image.mjs. Construir imagem de diagnóstico com apenas o executável compilado desse perfil e verificar o conteúdo isolado. Ingestao75 revisa em leitura.

## M5 • Dependências do diagnóstico
- Maestro em Deps190 ac/m5-deps190 separa contexto de build e manifesto em scripts/check-image.sh. Instalação offline de Fastify e pg a partir do lock verificado. Segunda etapa em scripts/verify-image.mjs e scripts/diagnostic-deps.mjs confere dependências transitivas e recusa pacotes extras, ausentes e links.
- Ingestao75 em ac/m4-ingestao75 cria scripts/diagnostic-deps.test.mjs. Frontend em ac/m4-painel-ux revisa em leitura. Maestro valida T6, PG17 e CI.
- Segunda etapa do Maestro em Deps190, scripts/check-image.sh, scripts/verify-image.mjs e scripts/verify-diagnostic.mjs. Remover a montagem gravável do diagnóstico e recusar links internos nas dependências. Ingestao75 revisa isolamento em leitura.
- Maestro em Deps190 acrescenta scripts/diagnostic-tree.mjs e testes sintéticos de conteúdo, com comparação do resumo do contexto e da imagem no T6. Frontend revisa em leitura.

## M5 • Pacote independente do diagnóstico
- Maestro em Pacote191 ac/m5-pacote191 cria scripts/package-diagnostic.sh e integra scripts/check-package.sh, check-image.sh, verify-image.mjs e lab-signature.mjs. Compilar somente diagnostic.ts de HEAD, incluir módulos de execução e lock reduzido, exigir dois arquivos idênticos, assinatura separada e imagem sem reinstalação.
- Ingestao75 em ac/m4-ingestao75 cria scripts/diagnostic-signature.test.mjs. Frontend em ac/m4-painel-ux revisa empacotamento em leitura. T6 e CI pelo Maestro.
- Segunda etapa do Maestro em Pacote191, scripts/check-package.sh e check-image.sh. Chaves temporárias independentes por perfil, conferir manifesto completo após extração e na cópia para a imagem. Ingestao75 revisa em leitura.

## M5 • Retorno do diagnóstico em restore_check
- Maestro em Retorno192 ac/m5-retorno192 integra apps/public/diagnostic.ts e scripts de pacote, imagem e check. Recusar geração inválida. Testar executáveis distintos N, N−1 e N com arquivo autenticado, PostgreSQL sintético e papel dedicado. Conferir estado após cada parada.
- Ingestao75 em ac/m4-ingestao75 cria scripts/diagnostic-state.sql. Frontend em ac/m4-painel-ux revisa retorno, chaves e isolamento em leitura. T6 e CI pelo Maestro.

## M5 #193 • Permissões efetivas
Maestro em Leitura193, ac/m5-leitura193. Em apps/public/diagnostic.ts e scripts/check-image.sh testar recusa de escrita efetiva em tabelas, colunas e sequências públicas, inclusive herdada, na partida e após concessão. Ingestao75 revisa matriz PG17 e Frontend revisa delta em leitura. T6 local e CI.


## M5 #194 • Leitura mínima do diagnóstico
Diagnóstico usa somente colunas necessárias. T6 prova que payload de observations e lease_token de jobs são negados à conta dedicada; PG17 local sintético, lint/typecheck e CI. Revisar Ingestao75 e Frontend.

## M5 #195 • Resíduos após restauração
Maestro no andar Residuos195, ac/m5-residuos195. Ampliar scripts/verify-removal.sql e scripts/check.sh com testes transacionais em PG17 descartável para UUIDs, hashes sem vínculo e preservação da irmã. Ingestao75 revisa em leitura. Exigir T6, comparação de estado e CI.

## M5 #196 • Origem indisponível
Maestro no andar Origem196 ac/m5-origem196. Em scripts/check-backup.mjs interromper conexões novas somente à origem sintética após autenticação e verificar bloqueio antes de criar e restaurar. Restabelecer em finally. Frontend revisa em leitura. PG17 e CI.

## M5 #197 • Referência de recuperação sintética
Maestro em Referencia197 ac/m5-referencia197 integra scripts/check-backup.mjs e scripts/recovery-reference.mjs. Ingestao75 em ac/m4-ingestao75 escreve scripts/recovery-reference.test.mjs. Frontend em ac/m4-painel-ux revisa em leitura. T6 usa chave independente, desafio único e geração publicada fora da origem. Rejeitar resposta antiga e divergência antes da restauração. Conferir dados e resíduos no destino isolado.

## M5 #198 • Backup antigo autenticado
Maestro em Backup198 ac/m5-backup198 ajusta scripts/check.sh e scripts/check-backup.mjs. Reexportar o estado anterior à exclusão antes do controle de corrupção, assinar em memória e validar na geração antiga. Com referência atual e origem indisponível, recusar a restauração antes de criar destino, aceitar o arquivo atual e conferir resíduos. Ingestao75 revisa. T6 e CI.

## M5 #199 • Mudança de geração durante a recuperação
Maestro em Geracao199 ac/m5-geracao199 integra scripts/check-backup.mjs. Após replay e antes de liberar, excluir página sintética em réplica descartável, publicar a geração nova e exigir recusa e bloqueio de conexões ao destino. Ingestao75 revisa em leitura. Frontend verifica as garantias e limites. T6 e CI.

## M5 #200 • Sessão sintética preexistente
Maestro em Sessao200 ac/m5-sessao200 modifica scripts/check-backup.mjs. Confirmar sessão de teste ativa no destino antes da exclusão. Bloquear conexões novas e encerrar apenas a sessão criada pelo ensaio. Exigir confirmação do encerramento e ausência de sessões. Revisão Ingestao75, T6 PG17 e CI.

## M5 #201 • Referência indisponível e retomada
Maestro em Perda201 ac/m5-perda201 altera scripts/check-backup.mjs. Interromper a referência na conferência final e exigir bloqueio, encerramento da sessão de teste e conexão recusada. Em seguida testar nova restauração mantendo o destino anterior bloqueado. Ingestao75 e Frontend revisam em leitura. PG17 sintético, T6 e CI.

## M5 #202 • Resposta repetida na conferência final
Maestro no andar Desafio202 ac/m5-desafio202 integra scripts/check-backup.mjs. Reusar prova válida da mesma geração diante de desafio novo, exigir bloqueio, recusa real e retomada com prova fresca. Frontend revisa em leitura. T6 e CI.

## M5 #203 • Instância separada da referência
Maestro no andar Testemunha203 ac/m5-testemunha203 integra scripts/check.sh e scripts/check-backup.mjs. Ingestao75 e Frontend revisam isolamento e limpeza. PG17 sem rede, identidade física distinta, nenhuma cópia de dados da aplicação na referência. T6 e CI.

## M5 #204 • Papéis da referência
Maestro em Papeis204 ac/m5-papeis204 integra scripts/check-backup.mjs. Ingestao75 em ac/m4-ingestao75 cria scripts/check-witness-roles.sql. Frontend revisa. Testar leitor sem escrita e publicador restrito à atualização da geração no PG17 descartável, executar T6 e CI.

## M5 #205 • Publicação concorrente
Maestro em Corrida205 ac/m5-corrida205 altera scripts/check-backup.mjs. Ingestao75 revisa. Duas conexões publicam a geração válida sobre a mesma base. Exigir um único retorno, recusar nova tentativa obsoleta com valor diferente e conferir pelo leitor. T6 e CI com CarolCI.

## M5 #206 • Confirmação perdida após exclusão sintética
Maestro em Retomada206 ac/m5-retomada206 altera scripts/check-backup.mjs. Ingestao75 revisa. Descartar resposta da publicação após exclusão, repetir condicionalmente e confirmar por leitura separada. Recusar publicação anterior atrasada e comprovar quarentena do destino antigo. T6 e CI.

## M5 #207 • Interrupção antes do commit
Maestro no andar Interrupcao207 ac/m5-interrupcao207 altera scripts/check-backup.mjs. Ingestao75 revisa. Encerrar o cliente depois do UPDATE sem COMMIT, exigir transação abortada, leitura da base intacta e publicação posterior confirmada no PG17 isolado. T6 e CI.

## M5 #208 • Revogação de leitura na conferência final
Maestro em Leitura208 ac/m5-leitura208 altera scripts/check-backup.mjs. Frontend revisa. Retirar SELECT(generation) somente do leitor sintético, exigir SQLSTATE 42501 sem fallback, encerrar sessão de prova e conferir quarentena após restaurar o privilégio. T6 e CI.

## M5 #209 • Reinício do cluster de referência
Maestro no andar Reinicio209 ac/m5-reinicio209 altera scripts/check-backup.mjs. Ingestao75 revisa. Reiniciar só o PG17 descartável da referência sem rede. Comprovar novo processo, mesmo cluster, geração e permissões preservadas. T6 e CI.

## M5 #210 • Restauração após exclusão e reinício
Maestro no andar Exclusao210 ac/m5-exclusao210 altera scripts/check-backup.mjs e scripts/diagnostic-state.sql para comparar dados e sequências. Frontend revisa. Após exclusão, reiniciar a referência, recusar backup anterior e restaurar o novo com a réplica indisponível. Conferir geração, ausência da página e presença de projeto e instalação. Preservar quarentena. T6 e CI.

## M5 #211 • Queda durante publicação
Maestro em Queda211 ac/m5-queda211 altera scripts/check-backup.mjs. Ingestao75 revisa. Interromper exclusivamente a referência T6 descartável sem rede, após UPDATE com transação aberta. Confirmar aborto, geração preservada e continuação das restaurações. T6 e CI.

## M5 #212 • Durabilidade da exclusão após queda
Maestro no andar Durabilidade212 ac/m5-durabilidade212 altera scripts/check-backup.mjs. Frontend revisa. Comprovar no PG17 descartável a sobrevivência da transação que publicou a exclusão, mesmo após interrupção de uma escrita seguinte. Validar restauração posterior e ausência da página. T6 e CI.
Achado T3 na validação #212 • Maestro corrige tests/pause.test.ts para comprovar o recibo persistido e a entrega única mesmo quando a reconciliação global vence a corrida. Ingestao75 revisa.

## M4B #213 • Expurgo por origem
Maestro em Expurgo213 ac/m4b-expurgo213 altera apps/public/session-links.ts e tests/active-metrics.test.ts. Ingestao75 revisa. T5 em PG17 com hash sintético igual em duas origens, apenas uma expirada, limpeza repetida, métricas e isolamento. CI com CarolCI.

## M4B #214 • Repetição de observação sem renovar a sessão
Reenvio idempotente de uma observação já aceita não estende `expires_at` nem `last_activity_at` da sessão sintética. Preservar a chave instalação/origem/sessão, atualização atômica e sem reenvio SMTP. `apps/public/app.ts` e `tests/session-ingestion.test.ts`; T5 cobre recebimento duplicado, prazo original, concorrência e rollback. Revisão independente e validação local concluídas; PR segue na fila da CarolCI após #213.

## M4B #215 • Painel após expiração e expurgo
Em `tests/active-metrics-flow.test.ts`, exercitar a UI e API reais com dados sintéticos: cobertura completa, evidência retida sem vínculo, cobertura parcial, expiração e `cleanupExpiredSessionLinks` efetivo, então cobertura indisponível. Comprovar por fonte que as duas observações permanecem, o hash da origem expirada é limpo e o hash não relacionado permanece; sem inferir mitigação ou alterar contagens de incidentes. `scripts/check.sh`, PG17, Chromium a 360 px, revisão independente e T6 locais aprovados em `facaa27` sobre #213. PR aguarda fila após #214 via Olhei.

## Próxima tarefa M4C #216 • Visita comum com políticas salvas no laboratório
Tarefa local, somente páginas e destinos sintéticos da instância autorizada. Separar monitoramento de visita comum, decisão elegível e execução confirmada; manter o ensaio explícito atual e a cópia comum sem redirecionamento até que as provas de sessão, sinais, regras, percentuais e destino estejam vinculadas à mesma instalação/origem/rota e dentro dos prazos. Não inferir confirmação pelo 303: exigir chegada observável no destino local e CTA realmente acionado. Testar controles negativos (política pausada, 0%, atribuição indisponível, sessão expirada, destino 503, revisão alterada, original intacto), sem ciclos, e cobertura/privacidade no PG17 e Chromium. Não habilitar origens externas nem dependências de checkout real.

### Fases técnicas para concluir #216 sem perder requisitos
- [X] #216A • Contrato puro `packages/policies/execution.ts`: snapshot de elegibilidade separado da seleção; decisão vinculada a projeto/instalação/origem/rota/sessão sintética e revisões; `pageDeadline` cancela uma página selecionada antes da navegação; histórico monotônico; 303 não confirma; chegada 200 e falha 503 do destino local são distintas. 21 testes focados, 368 unitários totais, lint, typecheck e revisão aprovados.
- [X] #216B • Persistir tentativas/provas de forma transacional e idempotente, com vencimento próprio mesmo após renovação do vínculo, isolamento por projeto/instalação/origem/sessão e remoção integral junto ao expurgo/exclusão. Não registrar UUID em claro, tráfego bruto, query, click ID ou erro bruto. Cobrir concorrência e T6 antes da integração ao laboratório.
- [X] #216C • Integrar somente no laboratório loopback: visita comum e ensaio explícito separados; CTA só após clique; página sujeita à janela anti-flicker; original permanece intacto; sem ciclos e sem renovação de sessão. T3/T4 PG17 e Chromium com falhas, reinícios e revisões concorrentes.
- [X] #216D • Validar restauração, rollback, migração repetida e retenção zero de todas as novas provas em T6. Complementar T5 com renovação real do vínculo antes do vencimento próprio da tentativa e falha SQL seguida de rollback da limpeza.
- [X] #216D • Maestro em Prova216D (ac/m5-prova216d), apps/lab/execution-store.ts e tests/execution-connection.test.ts. Sanitizar falhas de conexão e validar liberação após rollback.
- [ ] #216E • Exibir chegada confirmada separadamente no painel e manter taxa/estado de mitigação nulos até decisão do proprietário sobre o significado de mitigação e o denominador (todas as sessões elegíveis ou apenas as selecionadas).

### #216C • Visita216C
Base `11506c2`. A preparação depende de #216A, #216B, da evidência processada e da página servida. O navegador escolhe somente uma ação previamente selecionada pelo servidor. O ensaio explícito continua em `/visit-test`. A prova de chegada exige o GET local concluído. Cobertura em `tests/ordinary-visit.test.ts` e `tests/ordinary-flow.test.ts`, inclusive disputa com edição de oferta e prazo vencido sob bloqueio. Revisão independente antes da integração. A restauração com exclusão específica de provas segue em #216D e o painel em #216E.

Revisão #216C • A chegada antecipada aguarda a gravação do 303, com prazo e descarte em falha. Corte e sinais internos usam o PostgreSQL. A cobertura inclui a liberação após 403, relógios divergentes, ordem invertida, fechamento, timeout, validação explícita de eventos e colisão de recibos entre abas. A integração com o trabalho paralelo #216D deve preservar o tratamento de conexão dessa etapa ao conciliar `execution-store.ts`.

### #216E • Chegadas216E em ac/m4b-chegadas216e sobre 45c7fbc
Maestro integra overview.ts, dashboard.tsx e testes PG17. Frontend escreve apenas tests/arrival-flow.test.ts. Painel75 revisa. A resposta arrivals contém page e conversion, contagens de tentativas confirmadas com HTTP 200 no período UTC, somente provas vigentes por projeto e domínio. Sem taxas. Chromium 360 px e regressões do Dashboard.

### Aceite216 • ac/m4c-aceite216
Ingestao75 cobre em tests/ordinary-flow.test.ts a chegada real da visita comum até a visão geral privada, sem novas fixtures de prova. Comparar tentativas de página e CTA, 503 e HTTP 200, taxa nula. Validar Chromium, PG17 e suíte completa com pacote do HEAD combinado.

### Limites216 • ac/m4b-limites216
Maestro cobre em tests/execution-store.test.ts a validade do vínculo antes da limpeza, isolamento, arquivo e fronteiras UTC no PostgreSQL 17. Painel75 revisa.

### M5 GatilhosM5 · ac/m5-gatilhos
Maestro em scripts/check.sh sobre 16831e1. T6 em PG17 descartável antes da integração. Verificar os três gatilhos em modos local, sempre, réplica e inativo. Verificar cada tabela de provas ausente isoladamente e recuperar o esquema com rollback em cada caso.
Segunda etapa no mesmo andar sob responsabilidade do Maestro em scripts/check-image.sh. Exigir recusa da imagem sem execution_events.status e recuperar a coluna antes do controle positivo.
Continuação GatilhosM5 no mesmo script e andar. Maestro verifica diretamente 42703 por coluna de prova ausente e recusa por geração vazia no PG17 sintético, com controle positivo após cada reversão.

### M5 ContratoM5 · ac/m5-contrato-gatilhos
Maestro sobre 75a9497 em apps/lab/startup.ts e scripts/check.sh. Recusar gatilhos com nome e modo válidos mas função, evento, granularidade, condição ou tabela de transição incompatíveis com 001 e 028. T6 real PG17 com rollback e controle positivo, revisão Painel75.

### FuncoesM5 · ac/m5-funcoes
Maestro sobre c6ad8ef em scripts/restore-structure.sql e scripts/check.sh. T6 PG17 isolado para função direta, auxiliar pública e sobrecarga. Preservar digest após recriação idêntica e restauração. Escopo da comparação em check.sh, sem alterar liberação de backup.

### OfflineM5 · ac/m5-offline-estrutura
Maestro sobre 6f2768a em scripts/check-backup.mjs. T6 PG17 sintético deve recusar divergência de estrutura no limite de liberação offline e conferir recuperação pós-exclusão e nova tentativa. Revisão independente e controle positivo com estrutura íntegra.

### ImediatoM5 · ac/m5-gatilho-imediato
Maestro sobre b0767e2 em apps/lab/startup.ts e scripts/check.sh. Fixar contrato do gatilho comum de 001, rejeitar versões de restrição, inclusive adiáveis, e cobrir BEFORE, argumentos e transição NEW no T6 PG17 descartável. Revisão Painel75.

### M4B · Filtro de tráfego avaliado sobre f2722e8
Maestro em TrafegoM4B ac/m4b-trafegom4b controla apps/admin/incidents.ts e incident-center.ts e integração. Painel75 em FiltroPainelM4B ac/m4b-filtropainelm4b controla apps/web/incident-filters.tsx, activity.tsx e incident-center.tsx. Ingestao75 em FiltroPgM4B ac/m4b-filtropgm4b controla tests/incident-traffic.test.ts. traffic opcional paid, organic, referral, unknown ou unavailable. Aceitar somente evidência retida vinculada a sessão e tentativa vigentes no período da ocorrência. Filtro antes do limite, sem duplicar ou inferir causa. Validar PG17, teclado Chromium, lint e tipos.

### M4B · Sessões por ocorrência sobre 557349b
Maestro em SessoesM4B ac/m4b-sessoesm4b integra apps/admin/incidents.ts, apps/web/activity.tsx e fluxos de detalhe. Ingestao75 em ProvaSessoes ac/m4b-provasessoes cria tests/incident-sessions.test.ts. IncidentDetails.sessionMetrics usa linkedSessionMetrics com todas as evidências retidas da ocorrência antes de paginar. T5 PG17 e Chromium com isolamento, expiração, deduplicação e ausência de métricas inventadas.

### M4C · Continuidade do CTA após o prazo da página
Painel75 apontou descarte de todo o ticket em /ordinary/start mesmo sem saída da página. Maestro em Fallback231 ac/fallback231. Em apps/lab/ordinary.ts preservar somente ofertas já selecionadas após falha da página, sem ampliar prazo ou autorizações. Verificar lock, concorrência, replay e clique real em tests/ordinary-visit.test.ts e tests/ordinary-flow.test.ts no laboratório sintético PG17 e Chromium.

### Aceite227 · ac/aceite227
Maestro em tests/ordinary-flow.test.ts. Smoke local após #227 expirou em Buscar projetos. Reproduzir transição durante carregamento e aguardar conclusão do Dashboard antes do Enter, mantendo o prazo e HTTP real. Validar em Chromium e PG17.

### B15.3 · Números na Central
O proprietário prioriza funções essenciais e números visíveis. Níveis permitidos como complemento, sem bloquear o aceite. Maestro em Numeros229, ac/numeros229. Reutilizar vínculos de M4B no resumo da Central (apps/admin/incident-center.ts, incidents.ts e apps/web/incident-center-cards.tsx). Conferir paridade, isolamento, expiração e visita em 360 px em incident-center, incident-sessions e ordinary-flow. Revalidar alertas locais, pausa, página e CTA.

### M4A · Ordem de navegação por tarefa
Maestro em Tarefas230, ac/tarefas230. Frontend identificou seções intercaladas após os atalhos. Agrupar conteúdo de apps/web/main.tsx na ordem dos atalhos e preservar rascunhos sem desmontar formulários. Validar em tests/policy-panel.test.ts com Chromium em 360 × 740 e 520 × 296.

### M4C #153 · Visitas232
Painel75 apontou que a matriz sintética usava visita explícita e o fluxo comum só exercitava uma oferta em /vendas. Impacto possível em percentuais e destinos por categoria. Uma entrega no andar Visitas232, ac/m4c-visitas232 sobre bd62604. Maestro em tests/ordinary-traffic.test.ts, PLAN e STATUS. Dependências #216C e #231. Verificar tráfego pago, orgânico e referência, 0%, ambas as rotas, três CTAs e ausência de ciclos com Chromium e PG17 descartável. Ingestao75 e Frontend revisam evidências e navegação, Painel75 confere cobertura, CarolCI conduz GitHub e CI. Sem mudança de contrato ou ambiente externo.

### M4B B14 · Estimativa233
O proprietário prioriza números observáveis. B14 depende do cadastro #35 e das chegadas #216E. Entrega única em Estimativa233, ac/m4b-estimativa233 sobre aa7c752. Maestro responde pelo contrato de apps/admin/overview.ts, painel e testes de estimativa. Usar somente chegadas de CTA do laboratório e parâmetros atuais por projeto. Distinguir falta de configuração, cobertura parcial e zero. Revisão de Ingestao75 (cálculo), Frontend (interface), Painel75 (aceite) e GitHub com CarolCI. Verificar filtros, expiração, arredondamento, isolamento e Chromium em 360 px.

### M4B #153 · Acoes234
O aceite em DEPLOYMENT exige separar seleção, ação e confirmação. As chegadas #216E contam tentativas, sem deduplicação por sessão. Maestro em Acoes234 ac/m4b-acoes234 sobre 4060731 responde pelo contrato privado apps/admin/overview.ts, Dashboard e testes T4/T5. Exibir por ação sessões avaliadas, elegíveis, selecionadas, com 303 e com chegada 200. Recorte UTC por avaliação, vínculo e prova vigentes. Não inferir mitigação. Ingestao75 revisa SQL, Frontend a interface, Painel75 confere cobertura, CarolCI conduz o GitHub. Validar PG17, Chromium, filtros, reavaliação, múltiplas ofertas e 503.

### M4A B3 B5–7 B11 · Painel235
O proprietário não consegue descobrir o fluxo de uso. A implementação intercalou operação e diagnóstico e substituiu abas por rolagem. Corrigir o painel existente numa entrega em Painel235, ac/painel235 sobre 733f8d4. Base nos wireframes do briefing, preservando as quatro áreas. Maestro integra apps/web, dados privados e testes Chromium. Frontend revisa jornada e apresentação, Painel75 confere fluxos e testes, Ingestao75 revisa dados disponíveis e isolamento, CarolCI conduz GitHub. Validar nova entrada, projeto, conversões, proteção, instalação, incidentes, foco, rascunhos, telas estreitas e dados indisponíveis.

### M4A B11–12 · Feedback do proprietário após a prévia do Painel235
A navegação melhorou, mas a configuração de proteção continua confusa. Impacto alto na operação. A tela deve apresentar duas funções independentes, cada uma com seu estado, escolha de tipos de tráfego e percentual por tipo no mesmo bloco.

- **Redirecionamento de página** define o destino da visita à página.
- **Redirecionamento de CTA** atua no clique. Ao selecionar uma página autorizada, mostrar os links identificados, permitir escolher as URLs individualmente e associar a cada uma o destino correspondente. Exibir origem e destino lado a lado e distinguir links descobertos de mapeamentos salvos. Acesso direto ao inventário de Conversões a partir desta função.

Dependências observadas em 22e1251. O editor pede um destino geral de CTA, mas a visita comum usa o destino mapeado por página e link. Alinhar a validação e a apresentação antes de retirar o campo. A descoberta do laboratório cobre apenas três rotas de checkout sintéticas. O suporte a outras URLs autorizadas continua pendente.
Aceite em Chromium e PG17. Salvar e recarregar tráfego e percentuais distintos para cada função sem alterar a outra. Mapear dois links da mesma página para destinos diferentes, editar um, recarregar e verificar que o outro permaneceu intacto. Demonstrar cada função isolada e ambas juntas, inclusive quando a página permanece aberta e o CTA é acionado.
Execução na mesma entrega Painel235 e no mesmo PR. Maestro responde pela transação privada por ação, interface e testes. Ingestao75 revisou o contrato e o isolamento. Manter os destinos autorizados do laboratório. Descoberta de URLs externas depende de escopo e validação próprios.

### Painel235 · B12 Inventário de conversões
A entrada por Proteção ainda exige percorrer controles de cadastro, pausa e arquivo para localizar os CTAs. Maestro ajusta Pages e PageCtas na mesma entrega e preserva o contrato privado. Ao entrar pelo cartão de CTA, mostrar os links da página única ou permitir escolher entre páginas. Conservar o rascunho por página e separar o gerenciamento do catálogo. Validar em Chromium com PG17, teclado, duas páginas, mapeamento, filtros e recarga.

### Painel235 · B11–12 Destinos digitáveis
O proprietário aprovou a organização e pediu URLs de destino próprias para página e CTA. O contrato atual fixa os destinos no formulário, no motor e em três restrições SQL. Maestro responde por interface, contrato, migração 030 e testes no mesmo PR. Aceitar URL completa do original ou caminho, preservar a separação entre fontes conhecidas e destinos e testar gravação, recarga, navegação, recibos e rejeição de origem alheia. Novas rotas sintéticas /pagina/<nome> e /oferta/<nome> na instância original. Sem rede externa, VPS ou produção.

### M5 #153 · PainelLimpo
O laboratório cria projeto e instalação antes de preparar o exemplo. O proprietário autorizou separar a inicialização. No andar PainelLimpo, ac/m5-painel-limpo sobre b3b9f2d, Maestro responde pela entrada administrativa, perfil privado no servidor e interface, pacote e ensaio T6. Validar banco vazio e reinício com cadastro, autenticação, ausência de rotas sintéticas e preservação da prévia. Apenas loopback e PG17 descartável. Serviços públicos, instalação e infraestrutura ficam fora desta entrega.

### M5 #153 · FilaLocal
O ensaio avulso sobre c5d7f76 precisa de um processo de fila independente. Maestro no andar FilaLocal, ac/m5-fila-local, responde por apps/worker, conexão local compartilhada com o painel, comando do pacote e teste T6. Limitar à instalação configurada e origens locais, preservar a reserva antes do SMTP e recuperar recibos após interrupção sem reenvio. Verificar pacote com banco descartável e coletor sintético em loopback. Sem instalação externa.

### M5 #153 · IngestaoLocal
A fila independente ainda depende de uma entrada de ingestão com origens fixas. Maestro em IngestaoLocal, ac/m5-ingestao-local sobre afa38f6, responde por apps/public, comando e T6 no pacote. Manter o servidor de desenvolvimento, limitar o novo processo à instalação e às duas origens locais configuradas. Validar recusa fora do escopo, sessão, reenvio e processamento após encerrar a API. Sem comprovação de página servida, manter pagePath bloqueado. Sem exposição externa.

### M5 #153 · RecibosLocal
A fila depende do laboratório para persistir recibos antes do aceite SMTP. Maestro em RecibosLocal, ac/m5-recibos-local sobre 2dd8615, responde pela entrada de coleta em apps/worker, escopo do recibo, comando e T6 no pacote. Verificar uma entrega pela fila, isolamento entre instalações e origens, repetição e recusa de destinatário alheio. Somente loopback, destinatário sintético e nenhum encaminhamento.

### M5 #153 · ConjuntoM5
Pedido de fechar as pendências antes de testar na VPS. Maestro em ConjuntoM5, ac/m5-conjunto sobre 3d2d80e, responde pelo perfil de empacotamento sem entradas de demonstração e ensaio conjunto T6. Banco PG17 novo, cadastro pelo painel, duas origens sintéticas, ingestão, processamento, recibo, conferência pelo painel e reinício. Manter o ambiente local, sem instalação remota. Hermes e o proprietário definem escopo de infraestrutura conforme DEPLOYMENT.

### M5 #153 · AlertasM5
Proprietário confirmou recebimento avulso pela Brevo e priorizou as funções principais. Maestro em ac/m5-alertas sobre 06d9695 cuida da fila, migração, painel e testes. Transporte explícito por instalação, sem endereços reais no banco, sem envio externo durante os testes. Manter pausa, isolamento e reserva única. Validar página e CTA em Chromium e PG17.

### M5 #153 · PermissoesM5
Prioridade do proprietário nas funções principais. Maestro em ac/m5-permissoes sobre 24a13fa assume prontidão por serviço, concessões locais e T6. Exercitar painel, ingestão, fila e recibos com contas separadas, negar acessos cruzados e preservar as verificações estruturais. Sem alteração de VPS ou envio externo.

### M5 #153 · AcessoAdmin
Proprietário pediu acesso com usuário e senha e prévia rápida antes da VPS. Maestro em ac/m5-acesso-admin sobre cc686d9 assume autenticação opcional do painel, prévia descartável e testes. Preservar sessões, origem, CSRF e limitação de tentativas. Credenciais de demonstração somente no processo sintético, sem padrão para o painel independente.

### AcessoAdmin · Revisão do kit antes da aprovação
Proprietário pediu simplificação dos blocos, clareza dos nomes e escolha de dois endpoints. Maestro no mesmo andar e PR da prévia assume apps/lab/kit.ts, apresentação e testes. Identificar função, destino efetivo e tamanho de cada bloco, manter código auditável e independente e distinguir opções locais do cadastro HTTPS pendente. Preservar o transporte e a auditoria privada.

### AcessoAdmin · B9 e identidade da instalação
Pedido de aplicar o wireframe e compactar a instalação. Maestro no mesmo andar do PR #243 assume o kit, telas, registro dos dois destinos HTTPS para homologação e testes. Seguir os aliases documentados, estáveis por versão e origem local controlada. O cadastro HTTPS é preparação privada, sem envio externo. Manter as quatro áreas do painel, cores e foco do DESIGN-SYSTEM.

### AcessoAdmin · Correção dos aliases documentados
O proprietário reafirmou o modelo de arquivos app.<identificador>.js e events.<identificador>.js do briefing e pediu testes pelos agentes. Maestro mantém o PR #243, corrige gerador e rotas de entrada e módulos, preservando a configuração por instalação, versão e destino. Frontend verifica o kit em PG17 e Chromium, Ingestao75 revisa isolamento e CarolCI acompanha a publicação no mesmo PR. Nenhuma alteração de infraestrutura.

### AcessoAdmin · Endereço único no kit
Proprietário pediu substituir o caminho descritivo pelo caminho /events, sem prefixo API, e gerar um único bloco com o domínio escolhido. Maestro mantém o PR #243, assume contratos de rota, entrega dos scripts no destino, compatibilidade de versões e apresentação. Frontend valida os blocos prontos em Chromium e Ingestao75 revisa origem, limites e compatibilidade. Preservar o caminho antigo para arquivos imutáveis já publicados.

### P04G6J · Segurança do parser HTML
O alerta GHSA-wp8c-jm64-5g84 bloqueia a CI do PR #244. Íris assume package.json e package-lock.json em ac/p04g6j para corrigir parse5 sem mudar o contrato de leitura dos links. Maestro registra a tarefa em BACKLOG.md e STATUS.md. Validar instalação, auditoria alta, lint, tipos, build, unitários e leitura de CTAs. Revisão independente e CI integral antes da integração.

### P04G6M · Cache isolado para o ensaio de retorno
A CI do PR #245 não encontrou no cache atual uma dependência histórica. Maestro complementa ac/p04g6j em scripts/check-package.sh, package.sh, package-diagnostic.sh e prepare-package-cache.mjs com teste próprio. Preparar os artefatos dos lockfiles de ancestrais antes da instalação offline. T6 exige integridade, falha segura e reprodução dos pacotes sem alterar a auditoria atual.

### P04G6 · Homologação documental
Maestro atualiza a seção Verificação local do README.md e registra a tarefa em BACKLOG.md e STATUS.md. A branch administrativa `maestri/homologacao-p04g6` é uma exceção autorizada à convenção `ac/<id>`. Conferir a descrição com scripts/check.sh, preservar a orientação sobre o Chromium e revisar o diff dos três arquivos e executar `git diff --check`.

### P04G6Q · Reconciliação do PR #244
O PR #245 integrou P04G6J e P04G6M. Maestro preserva os três registros e a orientação do README sobre o Chromium. Conferir o diff documental contra a nova main e solicitar revisão independente antes de publicar o merge local.

### Retomada246 · M5 #153 · T6
Continuidade após transferência. Falta provar recuperação do conjunto sem perder dados ou permissões. Maestro em ac/m5-retomada246 implementa restauração em PG17 descartável e valida scripts/check-services.sh. Ingestao75 revisa escopo SQL, Frontend revisa aceite do painel, Painel75 verifica cobertura de exclusões e CarolCI confere base e CI, todos somente leitura. Retorno entre versões permanece separado.

Retomada246 • segunda etapa no mesmo PR. Maestro altera scripts/verify-services.mjs e extrai a restauração de scripts/check-services.sh para scripts/restore-services.sh. Provar retomada no banco irmão sem reaplicar grants, login novo, dois eventos novos e recibo inalterado. Frontend e Ingestao75 revisam de forma independente. Painel75 avalia próximos controles de exclusão. CarolCI acompanha a revisão publicada.

### Instalação247 • M5 #153
Preparar instalação local reproduzível para Hermes antes da VPS. Pacote services-local continua limitado a loopback. Maestro integra em ac/instalacao247, scripts/stage-services.sh, DEPLOYMENT e T6. Frontend em ac/verificador247 implementa scripts/check-release.mjs e scripts/check-release.test.mjs para conferir a árvore extraída. Ingestao75 em ac/migracao247 implementa scripts/migrate-services.sh e scripts/test-migrate-services.sh para banco vazio PG17 descartável com trava transacional. Painel75 revisa riscos do pacote e CarolCI monitora #246. Contratos de interface sob responsabilidade do Maestro. Sem alteração da VPS.

### Retorno248 • M5 #153
Maestro em ac/retorno248 integra scripts/check-services.sh e verify-services.mjs. Após recuperar no pacote atual, alternar os quatro processos para a referência assinada 218bf94 e voltar ao atual sem trocar o banco. Verificar progresso, geração, ausência do projeto removido, painel e recibo. Ingestao75 revisa segurança da restauração e Frontend o aceite no navegador. CarolCI acompanha 246/247. Sem VPS.

### Prontidão249 • M5 #153
Para detectar indisponibilidade após instalação, Maestro reutiliza o andar retorno248 em ac/prontidao249. apps/admin/start.ts e server.ts oferecem GET /live e /ready apenas no painel independente local. Reutilizar validação inicial sem abrir nova rota na prévia. Exercitar revogação e recuperação com t_admin em scripts/verify-services.mjs. Frontend revisa isolamento HTTP, Ingestao75 revisa banco e Painel75 revisa cobertura. Sem infraestrutura.

### Ingestão250 • M5 #153
O serviço pode anunciar /ready mesmo após perda de INSERT na fila. Reutilizar andar instalacao247, branch ac/ingestao250. Maestro mantém apps/public/app.ts e ingestion.ts e documentação. Frontend implementa só controles T6 em scripts/verify-services.mjs. Ingestao75 revisa privilégios da ingestão e Painel75 avalia regressões da prontidão. Testar PG17 e Chromium, sem serviços externos.

### Pré-instalação251 • M5 #153
Antes de ativar o pacote, validar ambiente, banco e escopo das quatro entradas por --check-config. Modo sem escuta, gravações, processamento ou SMTP. Argumento desconhecido deve falhar antes de ativar. Andar retorno248 ac/preflight251. Maestro controla contrato, apps/shared/check-config.ts, apps/admin/start.ts e apps/public/ingestion.ts. Ingestao75 altera apenas apps/worker/start.ts e receipts.ts. Frontend adiciona controles sintéticos a scripts/verify-services.mjs. Painel75 revisa efeitos colaterais. T6 PG17 e Chromium local.

### Recuperação252 • M5 #153
Andar retorno248, branch ac/recuperacao252. Maestro integra check-services.sh, restore-services.sh e verify-services.mjs para segundo cluster sintético PG17 com identidades e senhas novas. Frontend implementa scripts/check-admin-account.mjs, Ingestao75 scripts/check-restored-acl.sql. Painel75 revisa isolamento. Provar login sem criação de chave e recuperação com dados e permissões em cluster distinto. Sem VPS.

### ACL253 • M5 #153
Andar retorno248, branch ac/acl253. A auditoria de privilégios selecionados pode omitir diferenças por coluna entre origem e restauração. Maestro compara permissões e proprietários por nome em scripts/restore-services.sh e scripts/service-fingerprint.sql. T6 com controle negativo transacional sintético e revisão independente por Ingestao75. Sem tocar em contas ou dados externos.

### Origem254 • M5 #153
Andar retorno248, branch ac/origem254. A retomada ainda consulta services_check. Maestro altera scripts/verify-services.mjs para recusar conexões à origem sintética durante o ciclo de versões e verificar a origem após reabertura. T6 PG17 e Chromium. Revisão independente Painel75. Nenhuma alteração em contas ou credenciais.

### Imagem255 • M5 #153
Andar retorno248, ac/imagem255. Falta comprovar a imagem do conjunto de quatro serviços em isolamento. Maestro implementa scripts/services.Dockerfile, scripts/check-services-image.sh e integração em check-services.sh. T6 sintético sem rede, não privilegiado, inventário e carregamento das entradas. Painel75 revisa isolamento. Sem distribuição ou deploy.

### Imagem256 • M5 #153
Andar retorno248 ac/imagem256. Maestro integra scripts/check-services-image.sh, check-services.sh e verify-services.mjs para executar --check-config dos quatro serviços na imagem com o PG17 sintético restaurado, sem publicar portas. T6 com logins restritos existentes. Painel75 revisa isolamento e limpeza.

### Fila257 • M5 #153
Andar retorno248, ac/fila257. Maestro altera scripts/verify-services.mjs para executar worker e coletor em contêineres descartáveis no último ciclo restaurado, mantendo painel e Chromium locais. T6 com segunda ocorrência, recibo novo, primeiro preservado, parada limpa. Revisão independente Ingestao75. Sem portas novas ou SMTP externo.

### HTTP258 • M5 #153
Andar retorno248, ac/http258. Maestro integra scripts/verify-services.mjs e scripts/probe-services-image.mjs. T6 com quatro processos simultâneos na imagem, sondagens de ingestão e painel, sessão privada e contagens restauradas. Frontend revisa sessão e isolamento. Sem publicação de portas.

### Confiança259 • M5 #153
Andar retorno248 ac/confianca259. Maestro implementa em scripts/stage-services.sh a opção de comparar SHA-256 do PEM com referência independente antes da verificação, preservando a chamada local existente. scripts/test-stage.sh cobre aprovação e recusas com material sintético. Painel75 revisa vínculo dos bytes e falhas. Sem alteração de chaves, contas ou distribuição externa.

### Encerramento260 • M5 #153
Timeout recorrente em tests/local-ingestion-flow.test.ts (#246 e push #259). Andar retorno248 ac/encerramento260. Maestro limita encerramento dos dois sites sintéticos com conexão TCP ociosa. Revisão Frontend. T5 PG17 e Chromium com limite original de 30 s. Sem alterar aplicação.

### HTTPS261 • M5 #153
Andar retorno248, ac/https261. Maestro corrige apps/admin/https-plan.ts e mensagem de apps/web/main.tsx. URL com segmento relativo pode mudar de caminho ao salvar. Recusar segmentos . e .. e host DNS acima de 253 caracteres. T3 tests/https-plan.test.ts e Chromium em tests/installation-kit-flow.test.ts com dados sintéticos, revisão preservada e normalização válida. Frontend revisa. Sem ativação, DNS ou tráfego externo.

### Destinos262 • M5 #153
Após #261, o erro genérico não identifica qual endereço corrigir. Andar retorno248, ac/destinos262. Contrato do Maestro: POST privado https-plan responde 400 JSON {error:"invalid_https_plan",field:"first"|"second"|"both"|"plan"} sem valores enviados. first/second para URL inválida, both para duplicata canônica, plan demais erros. Ingestao75 implementa apps/admin/https-plan.ts e handler em apps/admin/server.ts com T3 tests/https-plan.test.ts. Frontend trata mensagem de campo em apps/web/main.tsx e tests/installation-kit-flow.test.ts com recarga e rascunho a 360 px. Painel75 revisa independentemente contrato e diff. CarolCI responde por GitHub, CI e integração com SHA liberado pelo Maestro. Sem rede externa de aplicação, VPS, contas ou credenciais.

### Foco263 • M5 #153
Andar retorno248 ac/foco263 sobre 1edd0ae (#262). A mensagem global não leva o teclado ao endereço inválido. Frontend implementa apps/web/main.tsx e apps/web/https-plan.tsx com erro tipado, aria-invalid, descrição local ligada por aria-describedby e foco após desbloqueio. Duplicata marca ambos e foca primeiro. Corrigir campo afetado ou recarregar limpa marcações. Preservar feedback global, rascunhos e erros genéricos. Ingestao75 implementa testes em tests/installation-kit-flow.test.ts. Painel75 revisa diff. Maestro ajusta contraste e foco em apps/web/installation-kit.css e integra Chromium 360 e PG17. CarolCI opera GitHub. Sem ativação externa.

### Homologação264 • M5 #153
Andar retorno248 ac/homologacao264 sobre f6ee446. Frente local de prontidão HTTPS, sem ativação. Ingestao75 implementa tests/https-loopback.test.ts, T5 TLS sintético em 127.0.0.1 com certificado efêmero exclusivo do teste, cliente Node com CA explícita e SNI .test, origem isolada, proxy local só GET /live e /ready da ingestão sintética, rejeitar nome divergente e CA ausente, negar /projects e demais rotas. Sem desabilitar verificação, sem resolver DNS, chaves reais, armazenamento permanente ou mudanças na aplicação. Frontend implementa apps/web/https-plan.tsx e installation-kit.css, resumo compacto dos destinos salvos por função, sem refletir rascunhos, estado explícito de não ativação e aviso de origem comum. Painel75 implementa regressão Chromium 360 em tests/installation-kit-flow.test.ts. Revisão cruzada após entregas. Maestro integra. CarolCI opera GitHub. Sem VPS ou alteração de contas.
Continuação 264. Para evitar divergência de validação, Ingestao75 extrai parseHttpsDestination(value: unknown): URL | null em apps/shared/https-destination.ts sem dependências Node e reutiliza em apps/admin/https-plan.ts. Frontend consome a mesma função em apps/web/https-plan.tsx, mantendo o valor original quando válido. Painel75 cobre mapeamento individual e origem comum. Maestro cobre sonda sem Origin e integra.
Cobertura complementar 264. Ingestao75 mantém regressões do parser em tests/https-destination.test.ts. Frontend revisa transição de destinos salvos entre instalações no componente pai. Próxima lacuna de homologação é demonstrar isolamento dos destinos sem ativá-los.
264 • Aceite adicional. Frontend implementa tests/https-installations-flow.test.ts com dois cadastros sintéticos isolados e corrige o aviso no painel. Painel75 alinha o texto no teste. Ingestao75 confere dois nomes TLS com confiança separada no teste local. Sem ativação externa.

### Conflito265 • M5 #153
Andar instalacao247 ac/conflito265 sobre 5c8387a. No editor HTTPS, se outro operador salva após a leitura, o erro 409 apenas recomenda recarregar e o operador pode perder o rascunho. Frontend implementa comparação local em apps/web/https-plan.tsx e apps/web/main.tsx. Após 409 ler a versão vigente por GET, exibir resumo atualizado, preservar rascunho, bloquear salvamento até escolha explícita entre carregar versão salva e manter rascunho usando a revisão consultada. Sem POST automático nem sobreposição silenciosa. Painel75 revisa. Ingestao75 implementa testes Chromium de concorrência em tests/https-conflict-flow.test.ts. Contrato visual: grupo "Conflito de endereços HTTPS", botões "Usar versão salva" e "Manter meu rascunho". Maestro integra PG17 e Chromium. CarolCI continua no #264. Sem ativação externa.
Maestro cobre duas escritas concorrentes via savePlan em tests/https-plan.test.ts, tanto cadastro inicial quanto atualização. A revisão e os dois destinos devem pertencer integralmente ao único vencedor.
Revisão 265 identificou risco de bloqueio se a revisão desaparecer. Distinguir GET 503 de GET 200 retornando o cadastro inicial vazio. Exigir escolha explícita e manter revisão nula apenas no segundo caso. Nenhuma exclusão pela UI nesta tarefa.

### Prontidão266 • M5 #153
Andar retomada246 ac/prontidao266 sobre 275e62b. Painel pronto sem escrita nas políticas e páginas e orientação inviável de descoberta sem vínculo. Ingestao75 implementa em apps/admin/start.ts o EXPLAIN sem ANALYZE das escritas de páginas, pausa, CTA e políticas, incluindo colunas de projects. Frontend corrige orientação em apps/web/pages.tsx, page-ctas.tsx e installations.tsx, sem ativar descoberta ou kit sem vínculo. Frontend cobre fluxo completo em tests/installation-link-flow.test.ts. Maestro implementa testes de revogação em scripts/verify-services.mjs e integra. Painel75 revisa. CarolCI opera GitHub. T4 Chromium 360 e T6 PG17 descartável, sem grants permanentes.
Frontend amplia tests/installation-link-flow.test.ts com /oferta manual no projeto vinculado. Ingestao75 prepara scripts/check-admin-policies.mjs para comprovar edição independente, conflitos e restauração no T6 empacotado. Maestro integra em verify-services.mjs. Equipe revisa sem ampliar privilégios.
Revisão 266 apontou orientação indevida em arquivo e flags de pausa idênticas no T6. Frontend cobre ausência de leitura em arquivo em page-ctas.tsx e installation-link-flow.test.ts. Maestro diferencia pausas no ensaio.

### Hermes267 • M5 #153
Parecer documental da remessa 6583076. Preparação exclusiva no WSL, sem autorização de infraestrutura. Andar retomada246, ac/hermes267. Preservar loopback em namespace dedicado sem host network. Ingestao75 implementa scripts/check-remittance.py e scripts/test-remittance.py para validar remessa externa fechada em memória antes da validação assinada. Frontend confere matriz de processos, dependências e limites em DEPLOYMENT.md. Maestro integra T6 mínimo, identidade da imagem por revisão e limites nos contêineres da aplicação em scripts/check-services*.sh e scripts/verify-services.mjs. Painel75 revisa. CarolCI opera GitHub. Não alterar artefato entregue, endpoints, segredos ou grants.

### Origem268 • M5 #153
Parecer de custódia confirma workspace isolado, sem canal de remessa nem autorização operacional. Andar retomada246 ac/origem268. Maestro prepara prova de build em checkout Git limpo, sem material privado, e documenta alternativas. Ingestão implementa ensaio de POST sintético HTTPS em loopback com isolamento em tests/https-ingestion-flow.test.ts, sem ativar origens externas. Frontend implementa indicação de prontidão de entrega em apps/web/https-plan.tsx e tests/https-installations-flow.test.ts sem alegar ativação. Painel75 revisa, CarolCI opera GitHub. Usar somente fixtures locais e não alterar a remessa já avaliada.
Para a construção na origem, scripts/build-services-offline.sh exige revisão exata e cache preparado, sem instalação ou publicação. scripts/check-services.sh reutiliza a segunda construção já prevista para conferir a igualdade e recusa de revisão divergente. Sem alteração no formato da release.

### Distribuição269 • M5 #153
Andar retomada246 ac/distribuicao269 sobre main 39a7dfe. Reduzir risco de servir versão errada entre o pacote e os dois destinos sintéticos. Maestro verifica os quatro arquivos de navegador antes de abrir o laboratório, compartilha bytes entre rotas e testa falha fechada em apps/lab/browser-assets.ts, apps/lab/index.ts e tests/browser-assets.test.ts. Ingestão cobre HTTPS com os dois sites sintéticos nas rotas versionadas, hashes e recusa de rotas privadas em tests/https-assets-flow.test.ts. Frente de empacotamento valida coerência de integrity.json com cada arquivo no pacote mesmo com manifesto externo válido em scripts/check-release.mjs e scripts/check-release.test.mjs. Painel75 revisa e CarolCI opera GitHub. Sem ativar destinos externos ou alterar a remessa privada.

### Aceite270 • M5 #153
Andar retomada246 ac/aceite270, base 23bd9e4. Preparação local sem implantação. Maestro WSL responsável por contratos, configuração e migrações (nenhuma nova). Perfil independente exige SERVICE_BINDING JSON com project, installation, original, copy nos processos de ingestão e worker. Conferir escopo completo no início com projeto ativo. HTTPS opcional de homologação em loopback para dois hosts sintéticos .test com SNI e Host estritos, distribuição e POST limitados, sem publicar sondas ou painel. Backend implementa apps/public/https-origin.ts. Ingestão cobre teste TLS/PG17 em tests/https-origin-flow.test.ts. Maestro integra ingestão e worker, provas de vínculo, documentação e build offline. Painel75 revisa. CarolCI opera PR/CI. Sem serviços externos, tráfego real ou assinatura de entrega.

### Visitas HTTPS • M4C #153

O Aceite270 comprovou distribuição e ingestão em dois hosts TLS sintéticos. O fluxo completo de visita, redirecionamento e chegada ainda depende das páginas HTTP em loopback do laboratório. A adaptação para origens HTTPS autorizadas afeta o vínculo por instalação, os recibos de chegada e o isolamento entre políticas de página e CTA.

Maestro VPS responde pelos contratos, pela configuração e por eventuais migrações. Primeira etapa em `apps/lab/ordinary.ts`, `apps/public/ingestion.ts`, `apps/public/https-origin.ts` e `apps/shared/service-binding.ts`. Revisão independente antes de integrar alterações nas rotas e no contrato de origem.

Aceite de desenvolvimento com fixtures sintéticas, PG17 e Chromium. Cobrir vínculo exato, original intacto, visita e chegada por HTTPS, página e CTA independentes, prioridade, pausas, 0%, falhas e ausência de ciclos. Reutilizar as evidências do Aceite270 para controles preservados. A validação em hosts reais de teste exige origens autorizadas e homologação pelo Hermes.

### Homologação por proxy • M5 #153

Maestro VPS responde pelos contratos e pela configuração. Maestro WSL coordena revisão e CI. Antes da homologação, confirmar as origens das páginas e o transporte entre proxy e aplicação.

O impacto abrange cadastro privado e verificação da instalação em `apps/admin` e `apps/web/main.tsx`, configuração comum em `apps/shared`, listener e ingestão em `apps/public` e escopo da fila e dos recibos em `apps/worker`. Nenhuma migração nova. Preservar `labOrigin` e confirmar escopo pelo projeto, instalação e origem. `tests/https-origin-flow.test.ts` cobre o perfil de laboratório, TLS recriptografado e upstream HTTP privado. Os procedimentos e limites ficam em `DEPLOYMENT.md`.

### Módulos HTTPS • M4C #153

Andar modulos-https153, branch ac/modulos-https153 sobre Escopo HTTPS. Maestro WSL responde pelo contrato das funções e entrega dos módulos em apps/public. Teste independente em tests/https-modules-flow.test.ts. Perfil optativo de homologação, só origens e instalação configuradas, ESM 1.2.0 para cada fonte. Sem sessão, heartbeat, prova de publicação, redirecionamento ou migração. Manter versões anteriores e navegador intacto em falha. Painel75 revisa e CarolCI integra após CI.

### Escopo HTTPS • M4C #153

Andar escopo-https153, branch ac/escopo-https153 sobre 35e7bee. Maestro WSL responde pela validação do core em apps/public/https-origin.ts. Reservar os dois hosts de distribuição para scripts e eventos, sem sobreposição com o par de páginas. Não ampliar o conjunto de origens aceitas. Cobrir recusa na partida em tests/https-origin-flow.test.ts e comportamento dos módulos em cópia não autorizada em tests/https-browser-boundary.test.ts. Preservar fluxos de página e CTA no laboratório. Sem migração ou mudança das versões distribuídas. Painel75 revisa e CarolCI integra após CI.

### Landing capilar • M5 #153

Landing estática original em `landingpage/` com produto fictício e checkout de demonstração. Maestro VPS responde apenas por página, contrato de configuração do navegador e `tests/landingpage-flow.test.ts`. Maestro WSL coordena a adequação do core em frente separada e a revisão independente e CI. O aceite local confere navegação, carregamento de imagem, layout móvel, chamada distinta às duas fontes e ausência de chamada em origem fora do par. A ativação real depende de módulos HTTPS aprovados, projeto e instalação exclusivos, origens explicitamente autorizadas e homologação com o proxy. Incidentes e políticas de página e CTA requerem suas próprias provas.

### Prova local de publicação • M5 #153

Andar escopo-https153 reutilizado, branch ac/prova-local153. Maestro coordena o contrato da prova sintética exclusivamente no executor de testes, sem chave persistente, endpoint, mudança de banco, worker ou navegação real. Ingestao75 implementa verificação de declaração assinada para a fixture em tests/publication-fixture.ts. Frontend cobre decisões e provas independentes para página e CTA em tests/https-policy-boundary.test.ts com os contratos existentes, mantendo recusa de execução HTTPS. Maestro valida assinatura, vínculo, expiração, revogação, repetição e conteúdo da landing em tests/publication-flow.test.ts. Painel75 revisa, CarolCI integra. Sem atestar sites reais.

### Ensaio integrado Nuvora • M5 #153

Andar modulos-https153 reutilizado, branch ac/ensaio-nuvora153. Maestro WSL responde pelo ensaio em tests/https-modules-flow.test.ts, sem alterar contratos, configuração entregue, landing ou migrações. Fechar a lacuna entre a prova da landing com módulos simulados e a dos módulos reais sem landing. Chromium 360, ingestão compilada e PG17 descartável. Exigir inatividade por padrão, recusa fora do par, independência das fontes, checkout inalterado e zero incidentes. Painel75 revisa e CarolCI coordena PR e Motor. Sem publicação de site.

A prova também deve cobrir o listener TLS com SNI e CA local além do upstream HTTP. Compartilhar a fixture de tests/https-origin-flow.test.ts em tests/https-certificate.ts. A borda do navegador permanece interceptada.

### Prontidão HTTPS • M5 #153

Andar modulos-https153 reutilizado em ac/prontidao-https153. Maestro coordena contratos, configuração, painel servidor, coletor e T6 em verify-services.mjs. Sem migração. Para distinguir cadastro de vínculo ativo, SERVICE_BINDING opcional no admin HTTPS durante cadastro, validado se presente. Relatório privado homologationBinding opcional {project, installation, original, copy}, sem liberar kit ou descoberta. Frontend implementa em apps/web/main.tsx e installations.tsx e testa em tests/https-panel-flow.test.ts. Ingestao75 entrega scripts/check-https-recovery.mjs para o segundo PG17, com os mesmos logins restritos e origem indisponível. Painel75 revisa. CarolCI integra após Motor. Somente fixtures locais.

### Retomada direta HTTPS • M5 #153

Andar landing-capilar reutilizado em ac/retomada-direta153, sem editar a landing. Maestro responde pelo T6 em scripts/verify-services.mjs. O teste anterior ajustava o escopo após restaurar. Preparar o escopo HTTPS no PG17 sintético antes do dump, exigir retomada direta com origem indisponível e só depois alternar o destino para o ensaio HTTP N → N−1 → N. Sem alteração de contratos, configuração entregue ou migrações. Painel75 revisa, CarolCI integra.
