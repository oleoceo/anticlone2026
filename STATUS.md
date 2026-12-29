# M4A • Incidentes e tendência de aberturas
Referências locais preservadas em docs/Briefing anticlone.md e legacy/ (LEGACY-INTEGRACAO.md, script-referencia-legacy.md e V2anticlone-monitor.zip). Revisão estática integral confirmada pelo Arquiteto Maestri, incluindo 17 arquivos do ZIP. Sem execução histórica. Parecer incorporado em ARCHITECTURE. D3 definido. D4 exige visibilidade no detalhe, coleta e retenção pendentes. D5 aprovado para original e cópia controlada, com autorização de laboratório independente da lista de originais.
WSL2, Node 24.24.0, Docker 29.8.0, Compose 5.5.1, Git 2.53 e gh 2.46 autenticado. Environment.md indisponível no caminho indicado. Repositório privado oleoceo/anticlone2026. MCP Hermes não localizado nesta sessão.
M1 #1 integrado no PR #2 (644717e). CI 49052873072 validou lint, tipos, build, auditoria npm, 50 testes unitários, SQL repetível em banco vazio, concorrência e Chromium entre origens. Sem esquema anterior para upgrade. Revisão independente de API e banco pelo agente Contratos. Testes compilados excluídos da descoberta após falha na primeira CI.
M2 #3–5 integrado no PR #6 (ff28159), CI 49053961087 aprovada. Fontes v1, worker PostgreSQL e caixa SMTP local. Operação no README. A revisão identificou confiança excessiva em relatos e ambiguidade SMTP. O laboratório exige página servida em origem provisionada e confere recibos locais. Sem validação externa, redirecionamento, painel ou deploy. Próximo marco M3 inclui diagnósticos de instalação, evidências por incidente, falha SMTP sem recibo e cenários restantes de T2.
M3 #7 integrado no PR #9 (cd47ab9), CI 49054856413 aprovada. Evidências e diagnóstico local, testes T2/T3 e controle de preview conforme README. Revisão independente corrigiu isolamento entre projetos e preservação do incidente após expurgo. T4 administrativo segue em M4A #8. Coordenação por conclusão sem agendamento periódico.
M4A #8 implementa acesso efêmero local ao relatório sintético, com sessão, CSRF e logout. T4 parcial. O painel completo, MFA e túnel SSH continuam pendentes. Não disponibilizar este laboratório fora do loopback.
M4A #8 integrado no PR #10 (e014ede). #11 e #12 integrados no PR #13 (54d8592), CI 49055862985 aprovada. Cadastro e detalhes via React/Vite no listener privado. Migração 004 preserva IDs e origens dos projetos anteriores. T4 cobre sessão, CSRF, tela de 360 px, dados vazios, projetos homônimos e isolamento das instalações.
#14 e #15 integrados no PR #16 (57abde7), CI 49056408830 aprovada. Consulta privada de incidentes, evidências sintéticas e resumo temporal por projeto. Sem paginação além dos 50 mais recentes. Não há estimativa de visitantes a partir de eventos. Dashboard consolidado e novos fluxos de instalação seguem pendentes.
#17 e #18 integrados no PR #19 (b35e35f), CI 49056777355 aprovada. Migração 005 reaplicável, identificação de solicitações por projeto e diagnóstico por fonte. Contadores e horário de recebimento atualizados na mesma consulta. Laboratório em loopback, sem instalação automática ou ingestão de novos projetos. Gerenciamento de endpoints e aliases continua pendente.
#20 integrado no PR #21 (ba3a68f), CI 49057252224 aprovada. Verificação privada sob demanda de oito rotas fixas do laboratório. T4 remapeia apenas portas para servidores descartáveis, verifica SHA-256 contra o build e exercita os estados de falha. Edição de aliases e qualquer configuração de infraestrutura continuam fora desta entrega.
#22 integrado no PR #23 (af3bb95), CI do PR 49057477124 aprovada. Histórico privado por projeto com até 50 alertas iniciais. T4 cobre isolamento, UTC, estados, desempate, sessão, falha de atualização e consistência com o incidente. Configuração de notificações, templates e dashboard seguem pendentes.
#24 integrado no PR #25 (fbae9fd), CI 49057887889 aprovada. O alerta local inclui identificação do incidente, nome do projeto, origem, host e primeira observação válida disponível na tentativa de envio. O teste T3 confere a mensagem capturada no SMTP, inclusive datas invertidas e ausentes. Sem alteração de destinatário ou provedor.
#26 integrado no PR #27 (8ed61be), CI 49116018668 aprovada. Preview validado no Chromium com contadores estáveis após processamento da cópia. B16.2 e B17.4 parciais. POST privado /lab/notifications/test sem parâmetros, CSRF obrigatório, três solicitações por minuto por IP. Recibo UTC do coletor local separado da fila, histórico e contadores. T4 com Chromium e PostgreSQL cobre entrega, concorrência e indisponibilidade. SMTP externo, Brevo e gestão de credenciais continuam pendentes.
#28 integrado no PR #29 (1f6ea79), CI 49116591922 aprovada. B5 parcial. Visão geral privada com filtros por projeto e janela móvel, contagem de cadastros e incidentes e acesso aos projetos das cinco últimas aberturas. T4 cobre consulta consistente, escopo, intervalo, desempate, filtro vazio, tela de 360 px e navegação. Cadastro não comprova instalação ativa. Sessões, ações, estimativas e saúde consolidada continuam pendentes.
#30 integrado no PR #31 (ac33d5c). Preview conferido no Chromium com horários idênticos na visão geral e nos detalhes. B5 e B9.5. A visão geral e os detalhes da instalação mostram cobertura de recebimento e últimos horários UTC por fonte. Os dados retidos determinam a cobertura, inclusive após expurgo. T4 em PostgreSQL 17 e Chromium, 66 testes unitários e 15 de integração aprovados localmente. Revisão independente sem bloqueios. Medir custo da agregação em volumes maiores antes de homologar. A indisponibilidade atual exige evidências adicionais.
#32 integrado no PR #33 (ec59d0f), CI 49117595057 aprovada. B6.2 parcial. Formulário normaliza origens de loopback e aceita descrição de até 500 caracteres, visível nos detalhes privados. Migração 006 reaplicável preserva os cadastros anteriores. T4 cobre a leitura após recarregar, a validação e o limite Unicode. Permanecem pendentes origens adicionais, descrição editável, ticket médio e taxa de conversão.
#34 e #35 integrados no PR #37 (55d746f), CI 49118388704 aprovada. Ticket e taxa persistidos no preview após recarga.  B6.2, B6.5 e B14.2. Migração 007 aditiva. Edição privada com revisão por UUID, rascunho preservado em conflito e campos opcionais de ticket e taxa. T4 valida concorrência, CSRF, isolamento, persistência de instalações e incidentes, cancelamento e recarga. Revisão independente, 131 unitários e 18 testes de integração locais aprovados. O cálculo de recuperação aguarda métricas reais. Próxima entrega de pesquisa e filtros em #36.
#36 integrado no PR #39 (1bb6df0), CI 49118758756 aprovada. Pesquisa conferida no preview. B6.5 parcial. Pesquisa local e filtro por cobertura no cadastro privado. T4 cobre homônimos, acentos, UUID, origem, estados, fontes distribuídas, falha de rede e retenção dos filtros ao voltar. Próxima entrega de pausa e reativação de alertas em #38.
#38 integrado no PR #40 (3ed1824), CI 49119117002 aprovada. Pausa e reativação verificadas no preview. B6.5 parcial. Migração 008 para pausa de alertas por projeto e supressão do alerta inicial na abertura. Recebimentos, evidências e histórico permanecem disponíveis. T3/T4 incluem disputa com entrega, isolamento, reativação e integridade SQL. Revisão independente e 151 testes locais aprovados. Pausa de políticas de página e CTA depende de M4B/C.
#41 integrado no PR #42 (1a84851), CI 49119474926 aprovada. Arquivamento e restauração verificados no preview. B6.5. Arquivamento reversível por revisão. A migração 009 preserva os projetos existentes na lista principal. T3/T4 validam preservação de histórico, preferências, filtros de arquivo, edição bloqueada e concorrência com entrega e instalação. Revisão independente e 155 testes locais aprovados. Exclusão definitiva pendente.
#43 integrado no PR #44 (196de1a), CI 49119926883 aprovada. Página preservada após arquivamento no preview. B6.4 parcial. Catálogo manual de páginas por projeto. Migração 010 reaplicada no PostgreSQL 17 UTF-8 do laboratório. T4 inclui NFC, idempotência concorrente, arquivo somente leitura, CSRF, isolamento e persistência após arquivar. Revisão independente incorporada e 158 testes locais aprovados. Verificar a classificação de caracteres na configuração regional do banco de homologação. Sem descoberta automática ou acesso a URLs.
#45 integrado no PR #47 (a213a01), CI 49120659933 aprovada. Preview validado com evidência de vendas, oito endpoints e SMTP local. B6.4 e D4. Caminhos opcionais do laboratório nas evidências. Revisão independente incorporada. 174 testes unitários e 28 integrados aprovados, incluindo Chromium com v1.0.0, aliases v1.1.0 e chamada anterior de três argumentos. Próxima tarefa #46.
#46 integrado no PR #48 (78ca707), CI 49120993990 aprovada. Preview confirmou descoberta exclusiva do original e horários nas duas rotas. B6.4. Migração 011 reaplicada e 205 testes locais passaram. Descoberta limitada ao original. Revisão independente incorporada com teste de respostas fora de ordem e horários capturados antes da espera pelo banco. Próximo passo é comparar o caminho declarado com o catálogo do próprio projeto.
#49 integrado no PR #50 (f180334), CI 49121248047 aprovada. Revisão independente e UUID da página no preview conferidos. B6.4 e D4. Comparação privada por evidência, no mesmo snapshot e projeto. Revisão de SQL e 205 testes locais passaram. T4 inclui consulta após cadastro manual, arquivo, isolamento e expurgo. A relação consultada pode mudar com o catálogo. Ainda falta consolidar as rotas do incidente além das 50 evidências recentes.
#51 integrado no PR #52 (970f9b3), CI 49121650870 aprovada. Preview conferido com as duas rotas e UUID da página. B6.4 D4. Resumo de rotas e detalhes no mesmo snapshot. Revisão independente aprovada. T4 inclui um incidente com 51 eventos, portas inválidas, arquivo, expurgo e isolamento. Um timeout inicial no Chromium não se repetiu. Limitada a espera da segunda aba e navegador encerrado antes do servidor. 205 testes locais e três repetições isoladas aprovados.
#53 integrado no PR #54 (630f94f), CI 49121896636 aprovada. Busca e limpeza confirmadas em 360px no preview. B6.5. Pesquisa privada e filtro local por estado da página, com totais, limpeza e consulta em projeto arquivado. Revisão do componente e T4 Chromium em 360px com PostgreSQL real. Os 205 testes passaram localmente.
#55 integrado no PR #56 (54c389c), CI 49122311622 aprovada. Preview confirmou busca, edição e arquivo de projeto. B6.5. Nome opcional de página com controle de revisão, busca por nome, edição privada, conflito e preservação de rascunho. Migração 012 aplicada duas vezes. Revisão independente e 206 testes locais aprovados, incluindo janela de arquivamento, concorrência, 80 caracteres Unicode, espaços e limpeza de nome. Próxima etapa de arquivo reversível por página.
#57 integrado no PR #58 (afdba40), CI 49122752873 aprovada. Arquivo individual e restauração conferidos no preview. B6.5. Arquivamento reversível de página por revisão, migração 013, bloqueio de descoberta e edição, histórico preservado. Revisão independente incorporada com atualização do incidente aberto e conflito em edição desatualizada. 208 testes locais aprovados. O preview #56 precisou ser reiniciado após edição do script durante o boot. O Bash agora lê o bloco completo antes de iniciar serviços.
#59 integrado no PR #60 (345210f), CI 49123112158 aprovada. Preview confirmou ausência histórica preservada após descoberta. B6.4 D4. Migração 014 aditiva, sem inferência retroativa. Correspondência e estado da página no processamento gravados com a evidência. Revisão independente e 209 testes aprovados. T3/T4 verificam arquivo concorrente, comparação histórica no painel, reprocessamento, isolamento e expurgo. Próxima frente B10.2 de origens autorizadas do laboratório.
#61 integrado no PR #62 (fdc6897), CI 49123614151 aprovada. Preview conferido antes, durante e após revogação com 1, 1 e 2 evidências Runtime. B10.2 D3. Migração 015 repetível, API privada, painel com paginação local e worker com leitura explícita READ COMMITTED após bloquear o projeto. Revisão independente incorporada. 214 testes locais passaram. T3/T4 incluem autorização, revogação, reautorização, histórico, isolamento entre projetos, CSRF, sessão, página móvel e concorrência real com conexão configurada em REPEATABLE READ. Sem acesso externo ou mudança no escopo do laboratório.
#63 integrado no PR #64 (ea93c0d), CI 49124134607 aprovada. Preview validado em quatro etapas com contagens Runtime 1, 1, 2 e 3. B10.2 D3. Migração 016 repetível. Regras por caminho independente da origem inteira, listadas em consulta única no painel após revisão independente. 218 testes locais aprovados. T3/T4 verificam caminho autorizado, outra rota no mesmo servidor, eventos sem caminho, revogação, coexistência, isolamento e concorrência. Próximo passo B9.5 de diagnóstico de inatividade.
#65 integrado no PR #66 (9452925), CI 49124659227 aprovada. Preview confirmou ambas as fontes nas três janelas. B9.5. Diagnóstico privado de atividade por instalação para janelas de 1, 24 ou 168 horas. Cobertura histórica separada da atividade recente. Sem histórico retido, a instalação permanece sem diagnóstico. Revisão independente e 219 testes locais aprovados, incluindo bordas em microssegundos no PG17 e as três opções no Chromium, com expurgo. Próxima etapa B9.4 e B17.3 de integridade da distribuição local.
#67 integrado no PR #68 (e6aca9f), CI 49125347333 aprovada. Os 12 arquivos coincidiram com o manifesto no preview. B9.4 B17.3. Manifesto SHA-256 substituído atomicamente e diagnóstico privado das 12 rotas. A revisão independente motivou alerta de integridade no resumo de cada origem. 180 testes unitários e 45 integrados aprovados, incluindo respostas iguais incorretas nas duas origens, manifesto inválido, timeout e Chromium em 360px.
#69 integrado no PR #70 (a857443), CI 49125770116 aprovada. Ambas as origens carregaram Bootstrap 1.1.0 e Legacy 1.0.0. Aliases restaurados no preview. B9.1 B9.4. Seletor de Bootstrap e Legacy para a instalação conectada ao laboratório. Migração 017 repetível e controle de revisão. 230 testes locais passaram. Revisão independente incorporada, incluindo recuperação após bloqueio do banco, confirmação dos módulos carregados e restauração dos aliases no Chromium. Distribuição de scripts para outros servidores continua pendente.
#71 B9.4 B9.5. Versão esperada e última recebida por fonte, no mesmo snapshot, com horário UTC e revisão da configuração. Revisão independente incorporada para ocultar metadados de versão no diagnóstico, comparação, recebimentos e evidências. 181 testes unitários e 51 integrados aprovados. T4 cobre troca sem recarga, preservação do rascunho, nova visita, isolamento e expurgo.

#71 integrada no PR #72 (360e2fd), CI 49126174273 aprovada. Preview confirmou divergência e restauração dos aliases.
#73 B9.4 B17.3. Migração 018 repetível, histórico transacional e consulta privada. Revisão independente concluída. 181 testes unitários e 55 integrados passaram com PG17 e Chromium. O teste de rollback pode bloquear temporariamente escritas na tabela do banco descartável.

#73 integrada em 19810f8 pelo PR #74. Chromium confirmou duas alterações e retorno aos aliases. #75 em construção nos andares Ingestao75 e Painel75, conforme BACKLOG.

#76 • Frontend dedicado à experiência do painel em paralelo à #75. Revisão visual integrada pendente.

#75 e #76 • Primeira entrega conjunta em ac/m4a-endpoints75, scripts/check.sh aprovado (181 unitários e 57 integrados). Segunda etapa distribuída conforme BACKLOG. Terminais mantidos abertos. Aviso imediato ao Maestro e rotina Maestri 826471 de reserva a cada 5 min, pulando se ocupado. Preview permanece no PR #74.

Segunda rodada #75/#76 • 181 unitários e 62 integrados passaram antes da conexão do editor, incluindo repetição de 019 e T4 de layout. Revisões cruzadas recebidas. API, editor e laboratório conectados na branch, typecheck aprovado. Pendentes nova execução completa com correções, T4 de fluxo e revisão antes de integrar.

#75/#76 • Revisões cruzadas aplicadas. O navegador recusou o sufixo de rota experimental. A segunda porta local preservou os artefatos e o caminho canônico. scripts/check.sh passou com 181 unitários e 63 integrados, incluindo 019 reaplicada, 409 com rascunho preservado, fallback sob bloqueio, quatro combinações nas duas origens, foco e nomes longos em 360/860/1440. Próximo passo após CI é conferir o preview integrado.

#75 e #76 integradas pelo PR #77 em 10b8ef0. Preview atualizado, três portais restaurados. Após abrir a cópia, Chromium confirmou evidências, atividade, histórico, versões, largura 360/860/1440 e alternância de destinos com retorno ao padrão.
#78 B3 • Aberturas recentes e total por intervalo UTC inclusivo. Estado ativo e cobertura continuam atuais. 181 testes unitários e 90 em tests/ passaram com scripts/check.sh, incluindo o T4 com limites de microssegundos e retorno aos últimos sete dias.

Revisão independente #78 aplicada. Limites de ano em ambos os campos, erro de período específico e verificação de largura em 360, 860 e 1440 px. Suíte repetida com 271 testes aprovados. CI da main de #77 aprovada (49133668946).

#78 integrada em 86d19f8 pelo PR #79. Preview validado nos três tamanhos. Período personalizado e retorno aos sete dias confirmados com incidente sintético.
#80 B3 • O domínio exato restringe os incidentes ativos, aberturas e itens recentes. A cobertura permanece por projeto. A revisão encontrou remoção indevida de espaços Unicode no cliente. O painel agora envia toda entrada não vazia para validação pela API.

#80 • scripts/check.sh aprovado após correções. 181 unitários e 128 na suíte de integração, incluindo datas personalizadas, domínio inválido e repetido, subdomínio, botão de limpeza, estado vazio e isolamento.

#80 integrada em 1fe1082 pelo PR #81. Confirmados no preview o estado vazio, a busca pelo hostname sintético e a limpeza. O teste de login atingiu o limite de oito chamadas por minuto. Repetição após a janela passou, sem alterar os controles.
#82 B15.3 • Status, domínio e período combináveis. A consulta usa a mesma normalização dos registros do worker. Revisão independente aplicada. A primeira execução revelou ambiguidade no seletor de data do resumo, corrigido para o rótulo exato.

#82 • scripts/check.sh aprovado com 181 testes unitários e 130 em tests/. T4 verifica navegação, limpeza, combinações inválidas, UTC e isolamento.

#82 integrada em 44bec74 pelo PR #83 com CI aprovada. Preview confirmou filtro, detalhe, retorno, limpeza, endpoints e períodos. #84 distribuída entre os três terminais do Maestri.

#84 B15.3 • A lista e o detalhe exibem os extremos UTC de received_at sobre todas as evidências retidas, antes do limite de 50. Após expurgo total os campos voltam a nulo. Revisão independente sem bloqueio. scripts/check.sh passou com 181 testes unitários e 132 em tests/, incluindo PG17 e Chromium em 360 px.

#84 integrada pelo PR #85 (d79d81a). CI do PR aprovada. Preview confirmou os dois horários UTC iguais na lista e nos detalhes. #86 distribuída nos três andares ativos.

#84 • CI da main aprovada em 49135655802.
#86 B15.1–3 • Central privada e GET /incidents, inclusive projetos arquivados. Lista paginada por horário e UUID, filtros antes do limite e detalhe compartilhado com a tela de projeto. A revisão identificou a necessidade de recarregar projetos, limpar a seleção e restabelecer o foco. Relevância, sessões e métricas comerciais permanecem pendentes.

#86 • scripts/check.sh aprovado após revisão, com 181 unitários e 134 em tests/. T4 cobre cursor de microssegundos, 54 registros em duas páginas sem duplicação, filtros, estado arquivado, limpeza, foco, 400, 401 e 404 cruzado.

#86 integrada pelo PR #87 em ad78823, CI do PR aprovada. Preview validou central em três larguras, detalhe e restauração de foco. #88 atribuída aos três andares para linha do tempo privada.

#86 • CI da main aprovada em 49136387510.
#88 B15.5 • Consulta única de detalhes para lista do projeto e central. API calcula a cronologia, interface usa o mesmo contrato e não reordena os marcos. Revisão independente aplicada para rótulos, precisão e restauração de foco no projeto.

#88 • scripts/check.sh aprovado novamente com 181 unitários e 136 em tests/. T4 cobriu expurgo, alerta extra, entrega parcial, UTC, textos dos marcos, empates e retorno por teclado nas duas telas.

#88 integrada pelo PR #89 em fe7f3df. CI do PR aprovada. Linha do tempo e retorno por teclado validados no preview. Revisão #90 distribuída aos três agentes.

#90 • Revisões de cobertura sobre fe7f3df consolidadas no BACKLOG, incluindo dependências e requisitos parciais. #91 em integração. #92 com desenho de tentativa local em revisão.

#91 • A revisão identificou duas falhas de expiração. /logout diferencia sessão ausente ou vencida (401) e CSRF inválido em sessão válida (403). Voltar não reaplica estado de projeto após expiração. O login seguinte abre o Dashboard. Os testes de retorno por teclado e expiração passaram.

#91 • scripts/check.sh aprovado com 181 unitários e 137 em tests/. T4 verifica as quatro áreas, menu lateral e móvel, os seis atalhos de projeto, filtros e foco em 360/860/1440, saída e retorno com sessão expirada.

#90 e #91 integradas pelo PR #93 em 62c5f50. Preview validado com as quatro áreas e retorno ao incidente. Inspeção visual detectou quebra de palavra em Configurações a 360 px. #94 corrige a largura útil do botão e acrescenta teste de linhas, largura e alvo de toque.
#94 • 318 testes locais aprovados, incluindo medidas em 360, 860 e 1440 px.

#94 integrada pelo PR #95 em 2d00367. Smoke das quatro áreas, teclado e captura de 360 px aprovados. #96 amplia a cobertura para 320 px e texto a 200%.

#92 • Revisão independente identificou repetição de recibos e rejeição tardia. O coletor agora registra apenas o primeiro recibo e o worker protege a prova persistida. Testes de pausa e arquivo agora validam o identificador da tentativa reservada em vez do ID público do alerta.
#92 • scripts/check.sh aprovado com 181 unitários e 155 em tests/, migração 020 repetida, Chromium, SMTP local 421 e 550, concorrência e reinício do coletor.
#96 • 336 testes locais aprovados após integração. Chromium validou botões em 320, 360 e 433 px com 16 e 32 px. #97 distribuída para componentes e testes.

#92 e #96 integradas pelo PR #98 em 867d98c. CI do PR aprovada. Preview conferido nas três larguras, com alerta local e linha do tempo.

#97 • Histórico em Configurações. A consulta privada retorna 50 alertas iniciais por página e totais antes do filtro de situação. Revisão solicitou testes HTTP negativos e ida e volta pelo cursor na interface. O custo da contagem global precisa ser medido antes de volumes de produção.
#97 • 338 testes locais aprovados, inclusive PG17 e Chromium com 51 registros, foco, retorno, reset, parâmetros inválidos e acesso sem sessão.

#97 integrada pelo PR #99 em 9fc963b com CI aprovada. #100 reúne API do Ingestao75, navegação do Painel75 e T4 do Frontend no detalhe compartilhado por Dashboard, Central e projeto.

#100 • A primeira execução identificou perda da atualização de arquivo no detalhe. A alteração de catálogo agora atualiza as evidências visíveis. Nova execução passou com 181 unitários e 162 testes integrados. O teste de Chromium foi ampliado para cobrir posição independente na Central, falha de avanço e expurgo durante a navegação.
#100 • 343 testes aprovados após revisão. Três entradas exercitadas em Chromium, pilhas independentes, erro 400 recuperável, expurgo e foco. Mudanças de catálogo anteriores à abertura não sobrescrevem a leitura atual.

#101 • A lista do projeto mostra o ID após o domínio e o estado para preservar o nome acessível do botão. Abrir na Central usa os filtros aplicados e move o foco para o resumo de resultados. A execução inicial expôs regressão no nome acessível e usou o build anterior à correção do foco. Validar novamente com build completo.
#101 • Validação limpa com 181 unitários e 164 integrados, lint, tipos, build e auditoria. Chromium confirmou foco no resumo nas três etapas da navegação 50 → 1 → 50.

#100 e #101 integradas pelo PR #103 em f4cf1c2 com CI aprovada. Paginação por instalação nas três entradas do detalhe e atalho do projeto à Central.

#102 • Revisão independente da agregação e três testes focados de PostgreSQL aprovados, incluindo o intervalo de 0001 a 9999. A escala do gráfico é proporcional ao pico. Intervalos sem abertura têm altura zero.
#102 • scripts/check.sh aprovado com 181 unitários e 166 testes integrados, incluindo 360 px com a tabela aberta e fechada e a data de 29/02 sem aberturas.

#102 integrada pelo PR #104 em 77b3688 com CI aprovada. #105 em integração sobre o mesmo contrato privado de arquivamento. A revisão motivou aviso explícito se a atualização da lista falhar após conflito.
#106 • Levantamento concluído, decisão de retenção pendente. Nenhuma exclusão implementada ou executada. #105 passou no T4 de restauração. O teste administrativo passou a buscar o cartão apenas na região Diagnóstico da cópia após encontrar também cartões de arquivo.
#105 • 348 testes locais aprovados, incluindo cancelamento, projeto já ativo, conflito de revisão, recarga, nova confirmação e foco após restauração em Chromium.

#105 e levantamento #106 integrados pelo PR #107 em 1727608, CI aprovada e preview validado. A decisão sobre o histórico segue pendente.

#108 • Revisão independente identificou risco de sobrescrever uma edição concorrente. O editor conserva a revisão do início do rascunho e bloqueia o salvamento após mudança externa. A recarga da página verifica também o estado do projeto.
#108 • scripts/check.sh aprovado com 350 testes locais. Chromium validou cancelamento por Enter, foco, revisão concorrente, rascunho preservado, filtros e novo consentimento nos dois fluxos.
#108 • CI 49143619455 falhou ao pressionar Enter durante recarga do rascunho. O teste espera o formulário fechar e o botão ser habilitado antes do segundo ciclo de confirmação.

#108 integrada pelo PR #109 em 6a78cab. Após a correção da espera do editor, 350 testes locais, CI do PR 49143894584 e CI da main 49144195528 aprovados. Preview validado. #110 em análise, independente da decisão sobre retenção.

#110 • Resumo por projeto em Instalações com janelas de 1, 24 e 168 horas. Consulta GET privada em /projects/:id/installations/activity?hours=24. Leitura também em projetos arquivados. O painel invalida o resultado ao alterar a janela ou cadastrar instalação. Os horários são os últimos recebimentos retidos por fonte.
#110 • Revisão independente sem bloqueios. scripts/check.sh aprovado com 181 testes unitários e 171 em tests/, incluindo PG17, expurgo, limites de microssegundos e Chromium em 360 px.

#110 integrada em 4a8bd02 pelo PR #111. CI 49145041439 e 49145347678 aprovadas. Preview validado em 360, 860 e 1440 px.
#112 em desenvolvimento no andar Destinos112. Parecer de Painel75 revisado. A migração 021 registra apenas mudanças futuras. T4 e integração do editor em andamento. A decisão sobre retenção da #106 continua pendente.
#112 • API, migração e editor integrados no andar. Lint, tipos, build, 181 unitários e 9 regressões com PG17 e Chromium aprovados. Aguardando T4 específicos do histórico antes da validação completa.
#112 • Painel75 aprovou a revisão independente do backend sem bloqueios. Conferiu atomicidade, isolamento, reaplicação da migração e contrato do editor. Pendentes os T4 específicos e a execução integral de scripts/check.sh.
#112 • T4 integrados. Quatro testes PG17 e um fluxo Chromium com verificação de modo e omissão do destino inalterado. Validação completa iniciada em scripts/check.sh.

#112 integrada em 322f9d2 pelo PR #113. scripts/check.sh aprovou 181 unitários e 176 testes com PG17 e Chromium. CI do PR 49147516703 aprovada. Histórico no preview validado em 360, 860 e 1440 px.
#114 em desenvolvimento no andar Fila114. Diagnóstico privado sob demanda, sem reenvio ou mutação.
#112 • CI da main 49147812921 aprovada.
#114 • Consulta e T4 integrados. Primeira execução com 181 unitários e 179 testes em tests/ aprovada. Revisão independente aplicada para registros sem instalação, recibos, rejeições acumuladas e tarefas futuras. Revalidação integral em andamento.

#114 integrada em 74fed2c pelo PR #115. 181 unitários e 179 testes com PG17 e Chromium aprovados após ajustes, CI 49148201814 aprovada. Consulta no preview validada via teclado em 360, 860 e 1440 px. Iniciar via /usr/bin/env bash scripts/preview.sh no systemd-run para preservar argv esperado pelo controle.
#116 em desenvolvimento no andar Contextos116. Sem nova coleta.
#114 • CI da main 49148450084 aprovada.
#116 • Consulta privada aprovada em revisão independente e T4 PG17 de isolamento e expurgo. Cobertura adicional para registros legados fora do contrato e no-store.

#116 integrada em 32d165f pelo PR #117. 362 testes locais, 181 unitários e 181 em tests/. CI do PR 49148849727 aprovada. Preview em 360, 860 e 1440 px com resposta vazia 200 e dados sintéticos testados no T4 isolado.
#118 em preparação no andar Kit118. Escopo restrito à instalação ativa no laboratório.

#116 • CI da main 49149137508 aprovada.
#118 • Revisão do backend aplicada. Leitura limitada a uma consulta pendente por instância. A primeira simulação de falha SQL substituía a conexão do pool. O T4 PG17 passou com timeout e recuperação reais, origem divergente, arquivo e troca de revisões. Painel e validação completa pendentes.
#118 • T4 PG17 e Chromium aprovados após separar rótulos e campos de texto. Verificados os destinos mistos, quatro páginas manuais sem módulos automáticos, POST de cada fonte, incidente apenas na cópia e ausência de tráfego na geração. Validação completa adiciona cópia nativa em Chromium isolado.

#118 integrada em 08d37d2 pelo PR #119. Após correção de rótulos e teste de timeout, 364 testes locais e CI 49149818845 aprovados. Preview em 360/860/1440 com blocos conferidos contra a resposta privada. Regenerar depois de mudanças e reinício.
#120 • As duas instâncias ativas foram validadas em PG17 e Chromium. Em ambas as direções os blocos cruzados terminaram sem POST nem observações. Os controles próprios gravaram Runtime e Legacy pelos destinos configurados. 366 testes locais, depois lint, tsc e os dois T4 repetidos após ajuste na limpeza de recursos. Sem habilitar uma segunda instalação na interface da mesma instância.

#120 integrada em f2a8f65 pelo PR #121. CI do PR 49150187541 e revisão independente aprovadas. Preview do #119 conferido após o merge sem reinício. Melhoria defensiva pendente no fechamento dos recursos dos testes se um deles falhar.
#122 em desenvolvimento no andar Alertas122. Acesso ao detalhe pelo par projeto e incidente nos dois históricos, sem nova API.

#122 • Abertura e retorno em ambos os históricos validados. Revisão independente aplicada para contextualizar o 404 e devolver o foco na falha de paginação. A CI da main 49150543333 falhou no teste de fila aguardando a seção de Configurações. O teste agora aguarda as métricas da visão geral antes da navegação por teclado. Revalidação em andamento.

#120 • Reexecução da CI da main 49150543333 aprovada. #122 integrada em 536ef67 pelo PR #123 com 181 unitários e 187 testes em tests/. CI 49151015413 aprovada. Preview com incidente sintético da cópia, abertura e retorno por teclado em 360, 860 e 1440 px.
#124 em andamento no andar Sessao124. Prazo absoluto de 30 minutos e validação no servidor preservados.

#122 • CI pós-merge 49151307122 aprovada.
#124 • T4 HTTP e Chromium integrados. Revisão aplicada para o relatório revogado durante login e a falha de carregamento inicial dos projetos. Primeira execução falhou no aviso após login, com a versão anterior do painel. Revalidação com build atualizado em andamento.

#124 integrada em c58619b pelo PR #125. CI 49152784492 e 371 testes locais aprovados incluindo relatório revogado durante o login, prazo após erro de projetos e descarte de resposta tardia.
#126 • Cartões distinguem cadastro sem vínculo e instalação vinculada em projeto arquivado. Revisão independente aprovada. O primeiro seletor do T4 também incluía os blocos internos do kit. Após restringir aos cartões de instalação, o teste passou. Revalidação inclui restauração sem recuperar blocos anteriores.

#126 integrada em 4ad60e2 pelo PR #127. CI e 372 testes locais aprovados. Preview validado em 360, 860 e 1440 px.
#128 • Revisão independente e 375 testes locais aprovados (181 + 194). Recursos encerrados em ordem mesmo em falhas parciais, pool por último.

#128 integrada em ca627b6 pelo PR #129, CI 49153603958 aprovada.
#130 • Dashboard devolve foco ao status após consulta manual. T4 em 520 × 296 cobre sucesso, 503 e recuperação, com navegação de retorno já coberta em navigation-flow. Revisão independente e 376 testes locais aprovados (181 + 195).

#130 • Primeira CI 49154128389 com timeout no 404 interceptado do histórico de alertas. Interceptação mantida até fechar a página isolada e foco e disponibilidade conferidos imediatamente antes do Enter. Seis execuções consecutivas do T4 passaram. Causa exata não reproduzida localmente.

## M4A • Verificação após PR #131
- [X] #130 integrada em 99c7aff. Após o timeout inicial, os 376 testes locais passaram. CI do PR 49154520993 e pós-merge 49154814463 aprovadas. Preview validado em 360, 860 e 1440 px. Em 520 × 296, Enter em Atualizar visão geral transferiu o foco para overview-status.
- [X] Preparação T5 • Conferência de B5, B13 e B14 com o contrato v1. A categoria de tráfego direto ou desconhecido descreve atribuição insuficiente. Sem vínculo de sessão confiável, a contagem de sessões permanece desconhecida. Não usar o total de eventos como substituto.
- [  ] M4B • Definir cortes de período para métricas de sessões. Duração e escopo registrados em #154.
- [X] #106 • Proprietário definiu retenção zero após exclusão definitiva.
- [  ] #135 • Implementar e validar a exclusão integral com confirmação explícita. Arquivamento e restauração seguem disponíveis. Nenhuma exclusão executada.

#133 • B17.6 • O T4 em 360 px verifica os três controles por descrição acessível, cancelamento sem POST e restauração de um único UUID com nome e origem iguais. Revisões e incidentes conferidos no PG17. Revisão e nova conferência independente aprovadas. 377 testes locais passaram (181 + 196). Nenhuma exclusão.

#135 • Primeira etapa validada em banco sintético isolado. Exclusão de projeto arquivado em Configurações, Armazenamento. Confirmação por UUID e revisão, sessão privada e CSRF. Bloqueio de laboratório vinculado, dados cruzados, tarefas reservadas e envios incertos. Limpeza transacional dos registros relacionais das 13 tabelas. Não há garantia de eliminação física de WAL, backups ou cópias externas nesta etapa.
- [X] Correções após lint e revisão • rota de arquivo preservada, confirmação invalidada ao recarregar e transação abortada diante de disputa com worker. Reavaliações independentes aprovadas. 380 testes locais (181 + 199), PG17 e Chromium em 360 px. Sem exclusão de dados do proprietário.
- [  ] Página, incidentes compartilhados, outras sessões abertas e política operacional de backup e recuperação seguem em #135.

#135 • PR #137 integrado em 7017ec4, CI pós-merge 49165823644 aprovada. Abas da mesma origem com BroadcastChannel recebem aviso genérico sem identificadores e remontam o painel após exclusão. Uma escrita em curso termina antes da atualização. A remontagem descarta rascunhos locais. Sessões em outros navegadores e dispositivos não recebem esse aviso.
- [X] Revisão independente e 381 testes locais (181 + 200). Chromium com login único, foco no título, descarte da confirmação, duas exclusões concorrentes e 401 após revogação. Somente dados sintéticos.

#135 • PR #138 em b12a435, CI pós-merge aprovada. T4 de páginas passou com PG17 e Chromium em 360 px, 385 testes locais incluindo as etapas anteriores. Página arquivada em projeto local ativo sem vínculo ao laboratório. A exclusão alcança observações por caminho exato no projeto, inclusive anteriores ao cadastro, e por vínculo histórico. Preserva regras de autorização independentes e registros sem associação. Ocorrências compartilhadas, vínculos contraditórios ou disputas de bloqueio impedem a escrita. Tarefas reservadas e alertas incertos são verificados no projeto inteiro. Não há exclusão em dados reais.

#139 • Timeout reproduzido em portas efêmeras com pré-conexões HTTP e SMTP sem QUIT. Após correção, os seis clientes encerraram dentro do prazo de dois segundos em T4. O teste cobre essa causa possível, sem atribuir o travamento histórico a um socket específico.

## Fechamento local da M4A
- [X] 024a263 • PR #140, CI 49168387963 aprovada. 386 testes locais (181 + 205). Preview validado em 360, 860 e 1440 px. O encerramento da versão anterior exigiu novo sinal. A versão corrigida encerrou em 1,23 s com o portal aberto e reiniciou com sucesso.
- [X] Exclusão lógica integral dos registros atribuíveis ao alvo no banco sintético, condicionada ao isolamento. Arquivar primeiro foi uma decisão de implementação. Quando uma ocorrência pertence a mais de uma página, a exclusão individual fica bloqueada. Autorização por rota tem ciclo independente.
- [  ] M4B • Atribuição e métricas em laboratório. Ações de proteção e pausas por página dependem das políticas do motor. Sessões não podem ser inferidas de eventos sem vínculo.
- [  ] M5 • #135 segue aberta para garantias de retenção zero em recuperação, WAL, réplicas e cópias. Não habilitar exclusão definitiva fora do laboratório até ensaio de recuperação e verificação com Hermes. Nenhum acesso à VPS ou dado real.

## M4B • Indicadores
- [X] #142 • Contrato de métricas e painel privado. Revisão independente sem bloqueios. scripts/check.sh passou com lint, tipos, build, auditoria, 200 testes unitários e 208 de integração, incluindo PostgreSQL 17 e Chromium em 360 e 520 px. A v1 mede evidências sem vínculo. Sessões e taxa seguem indisponíveis no preview até existir medição autorizada.
- [X] #143 • Agrupamento sintético com identificador compartilhado explícito. Sem alteração no protocolo público.
- [X] #142 integrada pelo PR #144 em 9329d77. CI 49170275592 aprovada. Preview conferido em 360, 860 e 1440 px e Portal Admin com duas evidências sintéticas sem vínculo.
- [X] #143 • Revisão independente e scripts/check.sh aprovados com 217 testes unitários e 208 de integração. O agregador é puro e depende de entradas autorizadas, sem replays, da mesma janela. Sem acoplamento à coleta.
- [X] #146 • Classificação sintética B13.1–3 revisada. scripts/check.sh passou com 272 testes unitários e 208 de integração. O preview continua sem atribuição real. CI pós-merge da #143 aprovada.
- [X] #147 • Configuração sintética de oito percentuais e consulta pela categoria da #146. scripts/check.sh passou com 308 testes unitários, 208 de integração, PostgreSQL 17, Chromium, lint, tipos, build e auditoria. Nenhum efeito sobre a coleta ou o preview.
- [X] #146 e #147 integradas no PR #148, 17fee05, CI 49172065442 aprovada. Módulos puros sem mudança no preview.
- [X] #149 • Matriz privada por projeto, migração 022 reaplicada e editor acessível. scripts/check.sh passou com 308 testes unitários e 212 de integração. Chromium em 360 px confirmou persistência, conflito sem reenvio e recuperação do foco. Não há ativação de ações.
- [  ] M4B • Estabilidade da seleção percentual, elegibilidade, pausas e autorização de medição. M4C depende do motor e de destinos de laboratório autorizados.
- [X] #151 • Seleção percentual estável por escopo sintético. SHA-256 com bucket uniforme de 0 a 99; ajuste de percentual preserva os casos já incluídos. Revisão independente sem bloqueios. scripts/check.sh passou com 316 testes unitários e 212 de integração, PostgreSQL 17, Chromium, lint, tipos, build e auditoria. Nenhuma ação é executada.
- [X] #153 • Avaliador puro revisado. scripts/check.sh passou com 339 testes unitários e 214 de integração, PG17, Chromium, lint, tipos, build e auditoria.
- [X] #153 • Leitura do vínculo por incidente e rota, sem renovar a sessão. Revisão Frontend e proteção contra renovação após expiração sob lock. Disputa real entre duas conexões coberta em tests/session-lock.test.ts. 339 testes unitários e 216 de integração passaram em scripts/check.sh com PostgreSQL 17 e Chromium.
- [X] #153 • Migração 024 repetível, API privada, painel e histórico de políticas por projeto. 339 testes unitários e 222 de integração aprovados com PostgreSQL 17, Chromium, lint, tipos, build e auditoria.
- [X] #153 • Pausa individual e histórico de mudanças. Migração 025 reaplicada. scripts/check.sh aprovado com 339 testes unitários e 227 de integração em PostgreSQL 17 e Chromium, lint, tipos, build e auditoria.
- [X] #153 • Cadastro manual de CTAs por página, revisão, histórico e migração 026 reaplicável. scripts/check.sh passou com 339 testes unitários e 233 de integração em PostgreSQL 17 e Chromium, lint, tipos, build e auditoria.
- [X] #153 • Reconhecimento dos três caminhos de checkout no HTML do original. 339 testes unitários e 236 de integração passaram.
- [X] #153 • Contagem dinâmica na aba original do laboratório. 339 testes unitários e 237 de integração passaram.
- [X] #153 • Avaliação interna por ocorrência, sessão, página e oferta. 339 testes unitários e 238 de integração passaram.
- [X] #153 • Avaliação de página e CTA no painel privado. 339 testes unitários e 239 de integração passaram.
- [X] #153 • Ensaio manual de destinos no painel privado. 339 testes unitários e 239 de integração passaram.
- [X] #153 • Diagnóstico do modo combinado e seleção por cenário. 343 testes unitários e 239 de integração passaram.
- [X] #153 • Cenário privado com HTTP 303 e oferta de teste. 343 testes unitários e 239 de integração passaram.
- [X] #153 • Ensaio iniciado pelo painel na cópia local com página, CTA e prioridade da página. 343 testes unitários e 240 de integração passaram.
- [X] #153 • Limite de chegada da página no ensaio local. 343 testes unitários e 241 de integração passaram.
- [X] #153 • FCP local nas páginas do laboratório e no destino do ensaio. 343 testes unitários e 242 de integração passaram.
- [X] #153 • Teste explícito de página e CTA iniciado na cópia. 343 testes unitários e 243 de integração passaram.
- [X] #153 • Feedback do proprietário. Preview com exemplo funcional, atalhos no projeto e orientação de bloqueios. 343 testes unitários e 244 de integração passaram.
- [  ] #153 • Execução em visitas comuns autorizadas.

- [X] #154 • Sessões locais entre páginas e abas por 24 horas de inatividade. scripts/check.sh passou com 319 testes unitários, 214 de integração, PG17, Chromium, migração repetida, lint, tipos, build e auditoria. Limites de sincronização e armazenamento registrados em ARCHITECTURE.md.

- [X] #153 • Aceite local do exemplo em duas abas, regras independentes por tráfego, pausa isolada, sessão única e alerta único. scripts/check.sh passou com 587 testes.
- [ ] Execução em visitas comuns autorizadas e reorganização do painel conforme PLAN.

- [X] #153 • Atalhos agrupados por objetivo com foco e largura conferidos em 360 px. Exemplo a 100% preserva os três checkouts nas duas rotas originais, sem incidentes ou alertas. scripts/check.sh passou com 343 unitários e 245 de integração.
- [ ] #153 • Simplificar conteúdo das seções e validar rascunhos e tela horizontal. Execução automática em visitas comuns permanece pendente.

- [X] #153 • O formulário de avaliação mantém os cinco campos em memória no projeto ativo. Resultados e links perdem validade ao mudar a configuração. Chromium confirmou foco, sucesso atrasado e falha atrasada. scripts/check.sh passou com 343 unitários e 245 de integração. Validação horizontal continua pendente.

## #153 • Prontidão para homologação

- [X] Monitoramento sem políticas e contagem correta de evidências sem vínculo. 343 testes unitários, 247 de integração, restauração sintética e readiness no banco separado passaram localmente.
- [X] Atalhos em 520 × 296 e 360 × 740 conferidos no preview da PR #175.
- [ ] Validação de métricas e execução em visitas comuns com políticas ativas. M5 ainda depende de empacotamento, privacidade, segurança, restauração com exclusões e rollback. Nenhum acesso à VPS.

- [X] #153 • Dashboard deduplica sessões vinculadas e reconhece vencimento antes da limpeza. 347 testes unitários e 249 de integração passaram, incluindo PG17, Chromium 360 px e restauração com readiness.
- [ ] Atribuição autorizada e confirmação de execução por sessão. Elegibilidade e taxa de mitigação seguem indisponíveis sem medição.

## #153 • Tráfego e pacote de laboratório
- [X] Em f934996, 347 testes unitários e 251 de integração, restauração PG17, compilação duplicada com bytes idênticos e pacote extraído com dependências de execução. A API respondeu em restore_check, os assets administrativos abriram e o relatório privado recusou acesso sem sessão.
- [X] Os oito cliques explícitos com sinais sintéticos verificam quatro chegadas pelo conteúdo e URL e quatro bloqueios a 0%. Diagnóstico com percentuais intermediários repetível sem renovar sessão.
- [ ] Atribuição e confirmação em visitas comuns autorizadas, separadas do ensaio explícito. Garantias de remoção após restauração, rollback N−1 e imagem de homologação ainda pendentes.

## M5 • Retorno de versão no laboratório
- [X] T6 com 0e4f2d0 → 483fa26 → 0e4f2d0 sobre banco restaurado. Escrita e leitura cruzadas de projeto, revisão, resumo, /ready, assets e bloqueio privado validados. Três alertas restaurados inalterados nas três etapas e zero conexões SMTP. scripts/check.sh passou com 598 testes.
- [ ] Voltar a artefato original assinado em homologação, validar esquema sob mudança e assegurar expurgo de backups e WAL com Hermes. O ensaio recompila revisões. Sem implantação externa.

## #135 • Ensaio de restauração depois de exclusões
- [X] eabbbaf • 347 testes unitários e 253 de integração. O backup sintético anterior à exclusão foi recusado antes da inicialização. O backup novo não continha as marcas de teste dos alvos. A página irmã permaneceu ativa. A troca de pacotes eabbbaf → f7b226a → eabbbaf preservou essas garantias e os três alertas sem reenvio.
- [ ] O ensaio depende da referência atual em uma origem íntegra. Validação externa, expurgo físico, WAL e perda da origem pendentes com Hermes em M5. #135 permanece aberta.
- [X] #216C • Configuração, seleção e chegada separadas na visita comum local. Fluxo explícito preservado.

## #153 • Seleção e chegada no laboratório
- [X] bdfb3b8 • Visita comum com as duas regras habilitadas, duas fontes e uma sessão. No ensaio explícito, perda da resposta 303 seguida de nova tentativa com chegada confirmada pelo Chromium. Um alerta. Taxa de mitigação indisponível. scripts/check.sh passou com 347 testes unitários, 254 de integração e T6 com retorno a e58eaec.
- [X] #216C • A primeira visita monitora. Uma nova visita com evidência anterior da sessão e da rota pode executar as ações autorizadas.
- [X] 7ea1164 • Após receber 303, o navegador chegou ao destino com HTTP 503 e nenhuma mitigação foi inferida. A terceira tentativa chegou ao checkout com HTTP 200 e conteúdo esperado. 601 testes locais e T6 aprovados.

## M5 • Assinatura e reinstalação locais
- [X] b06a886 • 347 unitários, 254 de integração e 7 verificações do executor node:test aprovadas. No T6, b06a886 → e58eaec → b06a886 em três instalações independentes. O pacote retomado manteve o mesmo digest e assinatura. Backup anterior à exclusão recusado, três alertas preservados e nenhuma conexão SMTP. Teste adicional com consumidor interrompido retornou falha controlada.
- [ ] Validação de confiança externa e homologação pendentes. A assinatura efêmera não estabelece confiança externa nem resolve expurgo de backups e WAL.

## M5 • Imagem e recuperação da fila
- [X] 4e05e62 • Imagem descartável com Node local, usuário 10001, raiz somente leitura, loopback exclusivo, sem portas publicadas. Painel privado e encerramento com código zero verificados.
- [X] a1f863b • Tarefa do original pendente durante falha de leitura e concluída após recuperação no mesmo processo. Nenhum incidente ou alerta registrado. 347 testes unitários, 254 de integração, 7 verificações de assinatura, restauração, retorno de versão e imagem passaram no laboratório.
- [ ] Próxima entrega local M5 • verificar inicialização diante de esquema incompleto e falha do banco, com limpeza de recursos. Imagem segregada para homologação, segredos externos e expurgo de backups continuam pendentes.

## M4B #215 • Painel após expiração e expurgo
- [X] `facaa27` sobre #213. O T5 em `tests/active-metrics-flow.test.ts` começa com duas fontes vinculadas, preserva uma evidência sintética sem vínculo, expira a sessão, executa `cleanupExpiredSessionLinks` no PostgreSQL de teste e consulta novamente o painel. Confere cobertura indisponível, taxa não calculada, duas observações preservadas, hash Runtime limpo e hash Legacy não relacionado preservado.
- [X] Revisão independente sem bloqueios; sugestão de inspeção por fonte incorporada. `bash scripts/check.sh` passou após a rebase: 347 testes unitários, 254 de integração, T6 e verificações da imagem local. PR ainda aguarda a fila sequencial da CarolCI após #212–#214.

## M5 • Inicialização do laboratório
- [X] 3758603 e 28f4631 • Recusa antes da carga de exemplo com banco fora do ar, sem 028, coluna ou gatilho esperado. Partida após correções, 347 testes unitários, 254 de integração e T6 local aprovados.
- [X] 6055ae9 • Sem DATABASE_URL, o processo compilado retirou a chave sintética e saiu com código 1 e diagnóstico fixo.
- [X] #185 • a82bdc9, eb1926c e b41ffed. Imagem recusou sete condições de inicialização, inclusive geração ausente e leitura negada da fila. Backup sem geração e referência inválida recusados. Conferidos retorno de versão, 347 testes unitários, 254 de integração e 7 verificações de assinatura. Frontend e Ingestao75 revisaram os ensaios. Preview preservado.
- [X] #186 • 48d084f e acdc955. Assinatura e leitura PG17 dos dois arquivos sintéticos antes da restauração. Recusados corrupção, truncamento, troca de geração e fragmento assinado. Revisões de Frontend e Ingestao75. T6 local, 347 unitários, 254 integrações e 14 verificações de assinatura passaram. Preview preservado.
- [X] #187 • a9dcca2 e 680bbce. Conflito após carga, rollback transacional, nova tentativa e comparação de índices, restrições, gatilhos e funções antes e após retorno de versão. Controle parcial rejeitado. Frontend e Ingestao75 revisaram. T6 local, 347 unitários, 254 integrações e 14 verificações de assinatura passaram. Preview preservado.
- [X] #188 • f643582 e 718a84c. Comparação de colunas e sequências antes e após retorno de versão. Onze alterações de coluna e nove de sequência detectadas no PG17. Ingestao75 e Frontend participaram. T6 local, 347 unitários, 254 integrações e 14 verificações de assinatura passaram. Preview preservado.
- [X] #189 • b90b9ea e 697abd0. Diagnóstico de leitura sem demonstração em imagem independente. Prontidão recuperada e ingestão bloqueada. Revisões Frontend e Ingestao75. T6 local, 347 unitários, 254 integrações e 14 verificações de assinatura passaram. Preview preservado.
- [X] #190 • f6a0cce a 3c163d5. Imagem de diagnóstico com 61 dependências, sem área gravável em /app, conteúdo conferido por SHA-256. Revisões Frontend e Ingestao75. Passaram 347 testes unitários, 254 integrações, 14 verificações de assinatura e 10 testes de dependências e conteúdo. Preview preservado.
- [X] #191 • 54658e7 a b8306c1. Pacote de diagnóstico independente, dois builds idênticos, assinatura por perfil e imagem sem reinstalação. Revisões Frontend e Ingestao75. Passaram 347 unitários, 254 integrações, 21 verificações de assinatura e 10 de dependências e conteúdo. Preview preservado.
- [X] #192 • 937dfd1 e cd618d7. Implementado ensaio de retorno do diagnóstico em PG17 restaurado com comparação de dados e sequências. Revisão Frontend e controles negativos em cluster separado. Integração condicionada ao T6 e à CI.
- [X] #192 • T6 local aprovado nos três ciclos, inclusive os dois controles negativos.
- [X] #193 • 235b488. Diagnóstico recusa escrita efetiva no esquema público. Revisões Ingestao75 e Frontend. T6 local aprovado com 347 unitários e 254 integrações. Revogar a escrita herdada restaurou a prontidão sem reinício.

- [X] #194 • 14f8d1b e d3c8bb2. Leitura mínima nos dois bancos e recuperação após revogação. Revisão Ingestao75. T6 e CI aprovados em f1e08ea.
- [X] #195 • f43805b e eca7dfc. O T6 local detectou dois UUIDs e dois hashes isolados, aceitou um hash parecido e detectou a pausa da página irmã. Revisão Ingestao75. Passaram 347 unitários e 254 integrações.
- [X] #196 • 0220145 e 3cfc2da. T6 bloqueou criação e restauração sem a origem, confirmou destino vazio e retomou após recuperação. Revisão Frontend. 347 testes unitários e 254 integrações aprovados.
- [X] #197 • ded1cb8 e fd3802f. T6 local aprovado. Geração antiga recusada sem criar destino. Com referência atual, restauração sem origem conferida por geração, resíduos e resumo de dados e sequências. Ingestao75 escreveu sete testes e Frontend revisou. 347 unitários e 254 integrações passaram.
- [X] #198 • 70fe605. Ingestao75 revisou a restauração dos bytes verificados. T6 local aprovado, 347 unitários e 254 integrações. Estado anterior autenticado recusado antes de criar destino, seguido de restauração atual.
- [X] #199 • 04b163d e a81356f. T6 local, 347 unitários e 254 integrações passaram. Exclusão única na réplica, geração alterada, zero sessões e conexão recusada. Revisões Frontend e Ingestao75.
- [X] #200 • 1b3df10. Sessão de teste ativa antes da exclusão, encerramento confirmado após bloqueio e conexão posterior recusada. Revisão Ingestao75. T6, 347 unitários e 254 integrações aprovados.
- [X] #201 • 95ecd61, 41ec042 e 1ff51f5. Perda da referência encerrou a sessão de teste e bloqueou o destino. Banco novo validado e conexão à quarentena recusada. Ingestao75 e Frontend revisaram. T6 local, 347 unitários e 254 integrações passaram.
- [X] #202 • 45f8368. Prova aceita no desafio original e recusada no novo. Isolamento após retomada confirmado. Frontend revisou. T6 local, 347 unitários e 254 integrações passaram.
- [X] #203 • ccbb0ab e 668d095. Referência isolada em PG17 sem rede. T6 local, 347 unitários, 254 integrações e três controles de falha do shell aprovados. Revisões Ingestao75 e Frontend.
- [X] #204 • ba5d639 e 3ffa7db. Ingestao75 implementou controles SQL e Frontend revisou. Após interrupção local por sinal, nova execução integral aprovada com T6, 347 unitários e 254 integrações. Concessão indevida de INSERT em coluna isolada detectada em PG17 descartável.
- [X] #205 • 09aa384 e 6938fe2. Ingestao75 revisou a barreira SQL. T6 local com dois publicadores, 347 unitários e 254 integrações aprovados. CI a cargo de CarolCI.
- [X] #206 • c09c7fd. Confirmação descartada depois do commit, repetição e publicação atrasada sem escrita, geração preservada e destino antigo bloqueado. Ingestao75 revisou. T6 local, 347 unitários e 254 integrações aprovados.
- [X] #207 • c707147 e a78af43. Encerramento sem commit, XID abortado, base intacta e retomada comprovados. Ingestao75 revisou. T6, 347 unitários e 254 integrações locais aprovados.
- [X] #208 • 1500c6f. Leitura revogada na conferência final, SQLSTATE 42501, sessão encerrada e destino isolado após recuperação. Frontend revisou. T6, 347 unitários e 254 integrações locais aprovados.
- [X] #209 • f990549. Reinício real da referência, identidade, geração e privilégios preservados. Ingestao75 revisou. T6, 347 unitários e 254 integrações locais aprovados.
- [X] #210 • ed36bb5. Reinício pós-exclusão, backup anterior recusado e novo restaurado sem a página. Dados e sequências conferidos, três quarentenas mantidas. Frontend revisou. T6, 347 unitários e 254 integrações locais aprovados.
- [X] #211 • c4adef9 e 7e906d0. Queda real durante UPDATE, XID abortado e geração preservada. Ingestao75 revisou. T6, 347 unitários e 254 integrações locais aprovados.
- [X] #212 • 2c94b62 e 5867024. Mesma transação da exclusão após queda e restauração sem a página. Primeira suíte detectou recibo válido antes da resposta SMTP. T3 corrigido, execução integral repetida com T6, 347 unitários e 254 integrações aprovados. Revisões Frontend e Ingestao75.
- [X] #213 • 216cf89, 5f43a33 e 6f89d7a. Regressão reproduzida no PG17 e corrigida. T5 de concorrência detectou caso legado sem origem na primeira suíte. Expurgo legado preservado, repetição integral com 347 unitários, 254 integrações e T6 aprovados. Ingestao75 revisou.
- [X] #214 • 28b974b. Reenvios renovavam prazo indevidamente no teste PG17. Prazo preservado, renovação por evento novo e bloqueio simultâneo confirmados. Ingestao75 revisou. 347 unitários, 254 integrações e T6 locais aprovados.

## M4B #216A • Contrato puro de execução local

Ingestao75 implementou `packages/policies/execution.ts` e seus testes unitários no andar `Confirmacao216A`, baseado em `d883e8d` (#215 sobre #213). A decisão mantém elegibilidade, seleção, percentual e revisões como campos distintos. `pageDeadline` representa cancelamento de página selecionada antes da navegação; CTA sem clique permanece sem execução. Um 303 não confirma chegada; a resposta final esperada distingue 200 de 503. A revisão independente não encontrou bloqueios após esse ajuste. Passaram 21 testes focados, 368 unitários totais, ESLint, TypeScript e Prettier. PR depende da fila exclusiva de GitHub do Antigravity Olhei.

## M4B #216B • Persistência e retenção de provas

Base `268b3fb`, branch `ac/m4b-proof-store216b`. Migração 029, repositório interno, startup, preview e validação PG17 implementados. A revisão encontrou retenção indevida quando o vínculo durava mais que a tentativa. A regressão foi reproduzida no PG17 e corrigida na limpeza atômica. A 029 inclui um índice por vencimento. O novo T5 verifica duas limpezas no mesmo vínculo, remoção física da tentativa vencida e de seus eventos, preservação da outra tentativa, do prazo da sessão e do hash da observação.

Revisão independente aprovou a correção P2 sem bloqueios P1/P2. Commit local `11506c2`; branch limpa, sem push. Após a correção, `bash scripts/check.sh` terminou com código 0, incluindo T6 e restauração em banco isolado. Passaram 34 testes focados, ESLint, TypeScript, 368 unitários, build, auditoria npm e 265 testes de integração. A repetição da 029 com provas preservou dados e sequências. Prettier e `git diff --check` passaram.

As lacunas P3 permanecem: não há teste com `refreshSessionLink` renovando efetivamente o vínculo antes de expirar uma tentativa, nem teste de rollback da limpeza após falha SQL; os testes também não forçam gravação de configuração simultânea ao início da ação. A revisão apontou ainda que `db.connect()` em `execution-store.ts` está fora do tratamento de erros.

O ensaio dos pacotes e imagens usou o histórico já confirmado em Git (`268b3fb`, `27b2681`, `268b3fb`). Repetir após integração para incluir os arquivos novos no pacote. A emissão dos sinais pelo servidor fica em #216C. As fixtures de restauração com provas diretamente ligadas aos alvos de exclusão ficam em #216D. Nenhuma visita comum foi habilitada.

## M4C #216C • Visita comum no laboratório

Andar Visita216C, branch `ac/m4c-visita216c`, base `11506c2`. A cópia prepara as decisões por documento e usa #216B para validar revisões e registrar eventos. O primeiro acesso monitora. A visita seguinte exige evidência anterior da mesma sessão e rota. O laboratório recebe sinais sintéticos por instância, com a categoria desconhecida para o conjunto vazio e indisponível para ausência de medição. A avaliação e a prova não renovam a sessão. Permanecem as regras normais de ingestão de #214.

A janela da página é conferida novamente no repositório após os bloqueios. O CTA depende de clique confiável no navegador. A resposta 303 é registrada após o envio. O servidor do destino observa a conclusão do GET para distinguir 200 de 503 sem modificar o HTML do original. Desafios e recibos são efêmeros e não sobrevivem ao reinício. A visita de teste continua em nova aba. Sem mudança na API pública, esquema, painel ou métricas.

A revisão identificou uma corrida entre a chegada e o 303. A promessa agora existe antes da publicação do recibo e só autoriza a chegada depois de finish e persistência dentro do prazo. Erro, fechamento prematuro, timeout e recibos ambíguos liberam a espera sem atribuir chegada. Chaves são geradas de forma assíncrona antes da abertura do listener. Um UUID inválido libera o ticket imediatamente. O banco fornece o corte e os instantes dos eventos internos. Eventos explícitos continuam com a validação original.

Os 33 testes focados passaram. Os 18 novos casos incluem ordem invertida, relógios divergentes, 257 recusas seguidas, conflito de cookies entre abas, Chromium em 360 px, disputa por oferta alterada, vencimento da página durante bloqueio, reenvio, reinício, isolamento e chegada com falha. Passaram ESLint, TypeScript, Prettier, 368 unitários, build, auditoria npm e 283 integrações.

`bash scripts/check.sh` completo terminou com código 0. T6 conferiu restauração, integridade, permissões e imagens. Os pacotes vieram do histórico Git (`11506c2` → `268b3fb` → `11506c2`). Repetir o ensaio de pacote após integrar #216C. Pronto para revisão independente, em especial a correlação de chegada, o tempo limite sob disputa e o isolamento do ensaio explícito. #216D e #216E permanecem separados.

## #216D • Falhas de conexão no registro de provas
Maestro em Prova216D, base 11506c2. Frontend revisou aquisição e descarte. A regressão falhou antes da correção. Após a revisão, também foi sanitizado TypeError durante a consulta e verificada a devolução do cliente após rollback bem-sucedido. Passaram 12 testes focados de conexão e persistência em PG17 descartável. O teste de falhas usa um pool sintético. Renovação real, rollback do expurgo e T6 de exclusão seguem pendentes.

### #216D • Diagnóstico da matriz de tráfego
Após timeout intermitente no T5, DiagnosticoT5 mantém 5 s e exige HTTP 202 por fonte. Informa fonte e último status ou ausência de resposta, sem dados da sessão. Revisão Painel75, Chromium 360 px com PG17, ESLint e tipos aprovados. Controle descartável ignorando o aceite Legacy confirmou a identificação da fonte. Causa original ainda indeterminada.

### #216D • Retencao216D em e1b9d39
- T6 em PG17 descartável conferiu três tentativas e nove eventos 029 na origem e no backup anterior. Após excluir o projeto e a página, verificou resíduos e preservação da prova da irmã no vínculo compartilhado. Controles negativos cobriram evento ausente, perda da tentativa, cascata e rollback. A restauração posterior à exclusão da irmã também conferiu ausência da prova.
- Ensaio focado aprovado. Primeira execução integral de `bash scripts/check.sh` parou com 267/268 integrações por timeout de 5 s em `tests/traffic-matrix.test.ts:42`. Repetição integral sem ajustes terminou com código 0, 368/368 unitários e 268/268 integrações, auditoria sem vulnerabilidades, repetição de 029, recuperação, pacotes, imagens e retorno e1b9d39 → 11506c2 → e1b9d39 aprovados. Nenhum SIGTERM observado nestas duas execuções.

## #216E • Chegadas confirmadas
Chegadas216E sobre 45c7fbc. Dashboard, API e 20 testes focados aprovados com PostgreSQL 17 e Chromium. O teste do painel usa provas sintéticas gravadas no banco. A integração com o emissor de Visita216C foi verificada em Aceite216.

## Aceite216 • Visita comum e visão geral privada

Andar Aceite216, branch `ac/m4c-aceite216`, HEAD combinado `492fcb7`. O T4 em `tests/ordinary-flow.test.ts` usa a mesma instância local e o mesmo PostgreSQL 17 para a visita Chromium em 360 px e o servidor administrativo. Um contexto separado confirma 401 sem sessão, autentica e consulta `GET /overview` para o projeto sintético, domínio 127.0.0.1 e período de sete dias. As provas vêm dos handlers da visita existente, sem inserção direta de tentativas ou eventos.

O monitoramento inicial e o ensaio explícito mantiveram página e CTA em 0/0. A chegada 200 de página levou a 1/0. A preparação sem clique e o checkout 503 mantiveram 1/0. O checkout 200 levou a 1/1. Em todas as leituras autenticadas houve uma sessão e os campos `eligible`, `mitigated` e `mitigationRate` permaneceram nulos.

Instalação offline, 18 testes focados, Prettier, ESLint, TypeScript, 368 unitários, build, auditoria npm e 288 integrações aprovados.

`bash scripts/check.sh` integral terminou com código 0. T6 validou reaplicação da 029 com provas, restauração em banco separado, prontidão, pacotes e imagens isoladas. O retorno de versão foi `492fcb7` → `31e1941` → `492fcb7`. SHA-256 do pacote do laboratório combinado `66ac6786652edd341362ea70021e3864531282c68aae04c8d9aaf3db4081fe53`. O teste de aceite rodou no worktree. O pacote contém o produto do HEAD combinado.

## Limites216 • Cobertura de chegadas
Base 492fcb7. 17 testes focados aprovados no PG17, TypeScript, ESLint e revisão Painel75. O teste cobre o dia bissexto em UTC até o microssegundo, arquivo na consulta global e individual e vencimento do vínculo antes do expurgo, preservando o outro projeto.

Em ed0cace, os limites foram cobertos. Em seguida, tests/arrival-flow.test.ts verificou no Chromium a resposta privada com Cache-Control no-store e sem chaves ou hashes de sessão das fixtures. Build, TypeScript, ESLint e teste PG17 a 360 px aprovados.

### M5 local · GatilhosM5
Sobre 16831e1, build e matriz focada aprovados no PostgreSQL 17 descartável com 001–029. Doze combinações de gatilho e duas ausências isoladas das tabelas de provas passaram com restauração transacional. Sintaxe Bash e diff limpos. A recusa da imagem sem execution_events.status aguarda T6 integral no commit.

Frontend concluiu bash scripts/check.sh em b817753 com código 0. Passaram 368 unitários e 289 integrações, T6 de inicialização, blocos 14/14, 14/14 e 10/10, restauração PG17, pacotes, imagens com recusa de coluna ausente e retorno. Auditoria npm sem vulnerabilidades. Painel75 aprovou a matriz de scripts/check.sh.

Continuação da matriz T6 em GatilhosM5. Em PG17 descartável com 001–029 passaram os 17 cenários, incluindo 42703 sem execution_attempts.expires_at ou execution_events.status e recusa com recovery_generation vazia. Cada rollback foi seguido por inicialização válida do esquema. Bash e diff limpos. A integral anterior corresponde a b817753.

### ContratoM5 sobre 75a9497
Reproduzida aceitação indevida de observation_insert com função de recuperação no PG17 sintético. Após a correção, 23/23 cenários passaram, incluindo função, evento, granularidade, condição e dois aliases de transição incorretos. Build, ESLint e Prettier do módulo, bash -n e diff aprovados. Revisão independente e integral pendentes.

### FuncoesM5 sobre c6ad8ef
Painel75 aprovou ContratoM5. Reproduzida falha na comparação estrutural T6 ao trocar somente a auxiliar pública. Corrigida em restore-structure.sql. No PG17 descartável passaram a matriz estrutural, as mudanças de função direta, auxiliar e sobrecarga, a recriação idêntica e a comparação após pg_dump e restauração de 001–029. Bash e diff limpos. Pendente revisão e integral. O ensaio não altera as condições de liberação em check-backup.mjs.

### OfflineM5 sobre 6f2768a
ContratoM5 c6ad8ef passou 657/657 e T6 completo. FuncoesM5 6f2768a aprovado na revisão estrutural por Ingestao75. OfflineM5 adiciona comparação nas restaurações sintéticas e teste de divergência antes da liberação. Ingestao75 aprovou a revisão estática. Acrescentada também a reconferência da quarentena logo após a nova tentativa. Build, ESLint, Prettier e diff passaram. Ensaio parcial interrompido por SIGTERM (143), sem conclusão. Integral pendente após FuncoesM5.

### ImediatoM5 sobre b0767e2
Reproduzida aceitação de observation_insert como restrição inicialmente adiada no PG17 descartável. Após a correção passaram 17 cenários de estrutura e 12 de definição, incluindo três restrições, BEFORE, argumento e tabela NEW. Build, Bash, diff, ESLint e Prettier do módulo passaram. Integral pendente após OfflineM5.

### M4B · Tráfego avaliado sobre f2722e8
OfflineM5 b0767e2 passou integral 657/657 e T6, incluindo quarentena e nova restauração. Ingestao75 aprovou o SQL compartilhado de tráfego. Passaram os testes focados de projeto, Central, filtros, visita real com HTTP e o novo T5 de paridade, isolamento, expiração e corte 50+1. Integração visual em andamento.

TrafegoM4B integra f11b49d com seletor nas duas listas. Oito testes focados passaram no PG17 sintético e Chromium, incluindo transferência por teclado em 360 px, limpeza, parâmetros inválidos e distinção entre unknown e unavailable com visita real. Build, tipos, lint e diff limpos. Suíte integral pendente.

### SessoesM4B sobre 557349b
Detalhe com contagem de sessões em todas as entradas. Revisão de Ingestao75 aprovada. Sete testes focados em quatro arquivos passaram no PG17 descartável e Chromium a 360 px, com 54 evidências, duas fontes, isolamento, paginação, expiração, expurgo e ausência de hash no detalhe. Build, tipos, lint, Prettier e diff aprovados. Integral após TrafegoM4B.

### M4C · Fallback231 sobre cab699d
Painel75 identificou o descarte prematuro do ticket. A regressão HTTP recebeu 204 no CTA após vencer o prazo de página sob bloqueio. Serializar as tentativas e consumir a página preserva ofertas selecionadas no mesmo documento até o prazo original. Ingestao75 revisou e apontou a conexão fechada antes do envio. O teste adicional interrompe o POST, exige registro incerto e aceita apenas um novo clique válido. Passaram 42 testes em 12 arquivos com PG17 descartável e Chromium, incluindo chegada ao checkout após prazo vencido e contagem no Dashboard. Sem alteração no original, preview, VPS ou produção.

### Aceite227 · main b2da2be
Olhei confirmou integração até #227 e Motor 49450588380 verde. As integrais de TrafegoM4B e SessoesM4B passaram com 658 e 659 testes respectivamente. Ao repetir quatro testes locais com PG17 e Chromium, ordinary-flow expirou ao procurar Buscar projetos. Atrasar a resposta de overview confirmou que Enter chegava com o botão desabilitado. Aguardar a conclusão do Dashboard resolveu o caso com o mesmo atraso. Sem atraso artificial, passaram duas repetições e o grupo de quatro testes. Build, ESLint e diff passaram. Preview preservado na instância anterior. B15.3 aguarda decisão sobre relevância.

### B15.3 · Numeros229 sobre cab699d
Motor 49453888142 passou após #228. Proprietário prioriza números e funcionamento das funções essenciais. Níveis secundários, sem bloqueio. Central exibe sessões vinculadas, cobertura parcial e evidências sem vínculo. Validação local com 368 unitários e 45 testes em 21 arquivos no PG17 descartável e Chromium, incluindo instalação, origens, ingestão, visita comum, percentuais, pausa, CTA, chegada 200, falha 503, alertas SMTP locais e Central em 360 px. Contrato atualizado para exigir indisponibilidade com três evidências sem vínculo. Build, tipos, lint, Prettier e diff passaram. Preview preservado.
Pendências de aceite incluem distribuição em domínios externos autorizados, notificações externas, acesso privado com MFA, recuperação estimada e homologação de restauração e retorno fora do laboratório. Chegada confirmada não mede receita recuperada. Sem alteração de VPS ou produção.

Revisão de Ingestao75 confirmou isolamento e apontou duas expectativas de contrato em tests/project-center.test.ts. Atualizadas para exigir cobertura indisponível sem evidências. Passaram 39 testes em 16 arquivos, incluindo paginação antes e depois do arquivamento.

### M4A · Tarefas230 sobre 0925c55
Frontend identificou diferença entre a ordem dos atalhos e os formulários. Conteúdo agrupado por tarefa na mesma tela. O aviso de arquivamento permanece no topo. A avaliação continua montada na navegação por atalhos. Passaram 44 testes em 20 arquivos com PG17 descartável e Chromium, incluindo ordem, foco visível e rascunho da avaliação em 360 × 740 e 520 × 296. Build, ESLint, tipos, Prettier e diff passaram. Preview preservado. CI pendente.

### M4C · Visitas232 sobre bd62604
A main integrou #229–231. Motor 49528398476 passou com 368 unitários e 292 integrações. Smoke conjunto 48/48 em PG17 e Chromium. Preview local iniciado em bd62604 com exemplo novo, API, diagnósticos, login e navegação conferidos.

Painel75 confirmou a lacuna em visitas comuns. Os três casos de tests/ordinary-traffic.test.ts cobrem pago em / com oferta principal, orgânico em /vendas com Básico e referência em / com Premium. A página fica a 0%. Cada oferta é exercitada a 0% e 100%. Ingestao75 apontou que ausência de eventos poderia ocultar falta de decisão. A consulta exige a revisão e a categoria corretas mesmo a 0%, quando #153 desativa a ação. Frontend revisou a sincronização do clique e a conferência de status e conteúdo. O teste verifica ainda a navegação na mesma aba, a cadeia de eventos, as chegadas e o filtro de tráfego. Não infere venda ou mitigação.
Passaram 45 testes em 13 arquivos no PG17 descartável e Chromium, build, tipos, lint, Prettier e diff. Sem alteração do produto ou do preview. A homologação em sites próprios e a estimativa comercial continuam pendentes.

### M4B · Estimativa233 sobre aa7c752
CarolCI integrou #232 com Motor 49532520128 aprovado. Repetição local dos três cenários de visita comum aprovada na main. B14 acrescenta estimate à visão geral privada e mostra vendas e faturamento estimados por projeto ou no global, com faturamento por categoria. Sem migração. Chegadas sem ticket ou taxa ficam fora da projeção. Nada disso confirma venda ou mitigação.
Ingestao75 revisou filtros e cálculo, Frontend revisou apresentação e Painel75 verificou requisitos e contratos. Cenários de dois projetos, arredondamento, cadastro incompleto, zero configurado, arquivo, expiração, domínio, período e navegação por teclado. Passaram build, tipos, lint, 371 unitários e 112 testes em 23 arquivos com PG17 descartável e Chromium. Preview anterior preservado. Não há atribuição por plataforma nas provas atuais. A homologação externa segue pendente.

### M4B · Acoes234 sobre 4060731
CarolCI integrou #233, Motor 49537876734 aprovado. Preview local atualizado para 4060731. Cadastro e chegada orgânica verificados em Chromium numa instância separada com 5% de R$ 97,00 e projeção de R$ 4,85 no projeto e no global.
Acoes234 acrescenta actionSessions à visão geral privada. Ingestao75 revisou a agregação, Painel75 os recortes por avaliação e destino e Frontend a tabela em tela estreita. Passaram 371 unitários e 114 testes focados em 23 arquivos com PostgreSQL 17 descartável e Chromium, incluindo transição UTC, arquivo, expiração, múltiplas ofertas, CTA a 0% e 100%, 503, reavaliação e texto ampliado. A fixture inicial usava datas além das 24 h permitidas e foi corrigida sem mudar o banco. Build, tipos, lint e diff passaram. Sem migração, mudança da estimativa ou promoção do preview. Homologação externa e taxa global de mitigação pendentes.

### Painel235 · M4A B3, B5–7 e B11 sobre 733f8d4
CarolCI integrou #234, Motor 49543623546 aprovado. O proprietário relatou dificuldade para descobrir o fluxo. Painel235 preserva as quatro áreas. O Dashboard destaca incidentes e resultados, Meus projetos mostra cartões com contagens e o detalhe alterna cinco abas mantendo formulários montados. Frontend trabalhou no Dashboard, Ingestao75 no contrato privado da lista e Painel75 no inventário dos fluxos. Maestro integrou a interface e migrou os testes. As contagens dos cartões refletem a última consulta e não comprovam mitigação.
Preview separado em localhost na porta 4341, com dados sintéticos. Chromium verificou a navegação com teclado, retorno do incidente, foco e rascunho nas trocas e ausência de rolagem horizontal em 360×740, 520×296 e desktop. A validação local é parcial. A suíte completa e o aceite de uso pelo proprietário permanecem pendentes. Sem alteração de esquema, produção ou VPS.
Nas rodadas locais, 44 testes selecionados passaram em 38 arquivos, incluindo as repetições dos casos interrompidos ou com timeout em paralelo. O cenário de tráfego por ocorrência passou isolado no limite padrão. Em 520×296, o atalho do primeiro incidente ativo abriu o detalhe e recuperou o foco ao voltar.

### Painel235 · refinamento B11–12
Após a primeira revisão visual do PR #235, Proteção passou a exibir dois cartões com tráfego, pausa, estado e gravação por ação. O POST privado /projects/:id/redirect preserva a outra ação e aplica regra e percentuais na mesma transação. O esquema 024 ainda exige um caminho legado para CTA habilitado. O destino efetivo continua definido por página e link, restrito às rotas de checkout do laboratório. A revisão de Ingestao75 conferiu transação, CSRF e mapeamento. Passaram build, lint, tipos e 15 testes em nove arquivos, incluindo conflito na segunda revisão com rollback da primeira, recarga, teclado e edição de links. Prévia desta revisão em localhost na porta 4342. A aprovação do Motor em 22e1251 se refere à versão anterior.

### Painel235 · inventário por página
O PR #235 teve Motor aprovado em 102babc. O refinamento seguinte separa o inventário de links da administração de páginas e mantém os rascunhos por página. A prévia local isolada usa a porta 4343 e o exemplo /vendas. As três rotas sintéticas de checkout permanecem como limite de descoberta. Chromium validou a ausência de rolagem horizontal em 360, 520, 780 e 1360 px. O teste passou a conferir que o botão não cobre o estado do mapeamento. Após falha intermitente ao arquivar, o retorno de foco respeita a aba em foco. Passaram 11 testes com PG17 e Chromium, mais cinco repetições de paths, build, tipos e lint.

### Painel235 · destinos digitáveis no laboratório
Após Motor aprovado em c29083c, B11–12 aceita endereço do original ou caminho. O painel envia somente o caminho validado. A migração 030 mantém os destinos anteriores e acrescenta /pagina/<nome> para página e /oferta/<nome> por CTA. O nome começa por letra minúscula ASCII ou número e aceita também hífen e sublinhado, até 64 caracteres. O original serve conteúdo de teste. A descoberta continua limitada aos três links conhecidos. Sem destinos externos. A revisão de Ingestao75 motivou a separação estrita no avaliador. Build, tipos, lint e 81 testes em 12 arquivos passaram, incluindo salvamento, recarga em 360 px, fallback e chegadas 200 no Chromium. A repetição de 030 passou em PG17 após a suíte. Prévia local isolada na porta 4344. Para voltar à versão anterior, usar a prévia anterior com seu próprio banco. O código antigo não interpreta os novos caminhos.

### PainelLimpo · M5 #153 sobre b3b9f2d
Entrada privada local start:admin separada da criação de projetos, instalações e políticas de exemplo. A revisão de Ingestao75 apontou o cookie compartilhado e a verificação incompleta da migração 030. O ensaio T6 agora verifica o cookie da prévia durante login e saída, a recusa de 029 e de 030 parcial, a chave exclusiva e o cadastro preservado entre reinícios. Passaram build, tipos, lint, ensaio com dependências de execução em PG17 e Chromium e 15 testes de regressão em 14 arquivos. O pacote ainda contém o laboratório. A homologação em hosts próprios requer configuração e serviços separados conforme DEPLOYMENT.

### FilaLocal · M5 #153 sobre c5d7f76
O processo start:worker usa instalação e origens locais, com transporte sintético. Ingestao75 identificou a possibilidade de reserva e reconciliação entre projetos. A guarda compartilhada agora exige vínculo com a instalação, inclusive na chamada do laboratório. O ensaio também cobre a chamada sem filtro opcional de origem. Passaram build, tipos, lint e 35 testes em 18 arquivos. T6 em PG17 confirmou recuperação após queda entre recibo e resposta SMTP, continuidade do processamento, seis controles intactos e ausência de reenvio. A ingestão autônoma ainda usa configuração fixa e o SMTP permanece de teste. A homologação externa segue pendente.

A primeira CI da FilaLocal passou nos dois ensaios de pacote e recusou a imagem pelo caminho dist/apps/local-db.js fora do padrão de subdiretórios. A conexão passou para apps/shared/local-db.ts sem ampliar a lista de arquivos permitidos.

### IngestaoLocal · M5 #153 sobre afa38f6
A entrada start:ingestion lê instalação e origens locais sem inicializar painel ou fila. A revisão de Ingestao75 identificou expurgo abrangente demais. As limpezas do perfil configurado agora incluem projeto, instalação e as duas origens. O pacote testa reenvio sem renovar a sessão, controle de arquivo, recusa de pagePath, vínculos vencidos de outro escopo e retomada da fila após encerrar a API. Passaram build, tipos, lint, Prettier e 44 testes em 14 arquivos, incluindo Chromium com quatro observações, duas fontes e uma sessão por origem. O ensaio é local. Comprovação de página servida, entrega externa e homologação em hosts próprios seguem separadas.

### RecibosLocal · M5 #153 sobre 2dd8615
O comando start:receipts permite testar o transporte da fila em loopback sem inicializar o laboratório. O recibo exige escopo de projeto, instalação e origem. Ingestao75 revisou a consulta e identificou pontos de encerramento e validação do cabeçalho. T6 passou com fila e coletor separados, recusas por instalação, origem, envelope, repetição e continuação de Message-ID, conexão ociosa e mensagem interrompida. Passaram 27 testes em 12 arquivos, build, tipos, lint e Prettier. O destinatário segue sintético. Não há encaminhamento externo ou autorização de implantação.

### ConjuntoM5 · M5 #153 sobre 3d2d80e
#239 integrado. T6 local em Chromium e PG17 passou com pacote services-local reproduzível, quatro entradas e banco vazio. O cadastro pelo painel levou a seis eventos. A origem original não abriu incidente. A cópia produziu quatro evidências, duas de cada fonte, um incidente e um recibo preservado após reinício da fila. Revisão de Ingestao75 incorporada nas verificações de origem, identidade do recibo e troca de assinaturas. Passaram 14 testes de assinatura, lint dos módulos alterados e build. Permanecem as condições de homologação de DEPLOYMENT, inclusive recuperação, menor privilégio e validação remota com Hermes.

### AlertasM5 · M5 #153 sobre 06d9695
Proprietário confirmou o recebimento do teste avulso. A fila independente ganhou opção Brevo com STARTTLS obrigatório e reserva única. O laboratório continua local. Revisão Ingestao75 incorporada na data por instalação e origem e na recusa antes da prontidão sem 031. Passaram 51 testes em 21 arquivos, build, tipos, lint e T6 de ingestão, fila, recuperação e reinício. SMTP externo simulado na suíte. Falta validar a entrega automática na caixa autorizada em homologação.

### PermissoesM5 · M5 #153 sobre 24a13fa
T6 com quatro logins independentes em PG17 e Chromium. O coletor restrito confirma apenas via função com escopo fixado pelo administrador do ensaio. A revisão de Ingestao75 levou a testes de revogação de escrita e leitura antes da prontidão. O teste de leitura do payload detectou uma lacuna corrigida com projeções explícitas. As sete recusas de configuração e o fluxo de seis eventos com um recibo após reinício passaram. Outros 50 testes em 21 arquivos, build, tipos e lint passaram. Escopo e limites em DEPLOYMENT. Prévia preservada.

### AcessoAdmin · M5 #153 sobre cc686d9
Prévia local isolada em 4346 com conta de demonstração e banco descartável. Formulário de usuário e senha opcional no painel independente, verificação scrypt e cookies separados. A revisão de Ingestao75 motivou a separação das variáveis da prévia e da administração. Seis testes em cinco arquivos passaram com PG17 e Chromium, incluindo credenciais incorretas, recusa da chave, sessão, CSRF, saída e largura de 360 px. Build, lint e tipos aprovados. O proprietário ainda avaliará a prévia. Sem alteração da VPS.

### AcessoAdmin · Revisão visual do kit
Prévia local em 4347. O kit mostra o destino efetivo e o tamanho em bytes de cada bloco, distingue o script principal do independente e agrupa revisões técnicas. A API deriva o destino e o código da mesma leitura. O painel rejeita divergências entre a URL indicada e o código. Passaram 18 testes em 11 arquivos, build, tipos e lint. A prévia mostra apenas destinos locais. O cadastro HTTPS, a compactação dos blocos e o aceite do proprietário seguem pendentes.

### M5 · B9 · Instalação no PR #243

A prévia apresenta destinos e versões, kit e verificação nessa ordem. Blocos de 121 e 124 bytes na versão atual do exemplo local, com carregamento independente. Cadastro privado de dois destinos HTTPS com revisão e escolha conjunta ou individual. A execução continua local. A revisão de acesso levou à validação de 032 na partida e ao mesmo escopo de projeto local na consulta e na gravação. Testes focados passaram em 13 arquivos (20 testes), com tipos, lint, build e inspeção em Chromium a 360, 520 e 1440 px. Homologação externa pendente.

### M5 B9 · Correção do modelo de script
O kit segue o modelo app.<identificador>.js e events.<identificador>.js com async, sem os nomes descritivos rejeitados pelo proprietário. As entradas têm 74 e 77 bytes no exemplo local. Cada uma importa seu próprio chunk e conserva a versão e o destino escolhidos. As rotas recusam Host, query ou instalação alheios. Prévia descartável em 4352.
Frontend executou 18 testes em 11 arquivos com PG17 e Chromium, incluindo cada fonte iniciando primeiro e envio ao destino correto nas duas origens. Após revisão estática de Ingestao75, acrescentamos a matriz das doze combinações e a inserção simultânea. Os três testes adicionais passaram. O controle Host usa node:http.get porque fetch do Node24 substituiu o cabeçalho no primeiro ensaio. Tipos, lint, build e inspeção a 360, 520 e 1440 px passaram. Homologação HTTPS permanece pendente. PR #243 continua sem merge.

### M5 B9 · Endereço completo e identificador curto
O proprietário pediu /events sem prefixo API, um bloco pronto por fonte e identificadores menores. Os trechos usam src absoluto no domínio selecionado. O destino serve o script e o chunk e recebe o POST. A apresentação retirou o campo separado de URL de envio. Os identificadores têm 12 caracteres hexadecimais derivados de SHA-256 por instalação, fonte, versão e destino. No exemplo local os blocos completos têm 75 e 78 bytes. Prévia descartável em 4355.
O primeiro ensaio de carga cross-origin revelou import relativo sem base no script clássico. O loader passou a usar URL absoluta, validada também no teste HTTP. Frontend aprovou 23 testes em 14 arquivos com PG17 e Chromium e três controles finais em dois arquivos. Ingestao75 não identificou bloqueios estáticos. Cobertura inclui simultaneidade, fontes independentes, matriz das doze combinações, bytes de cada versão, Host adulterado, CORS por origem, compartilhamento de versões distintas e limite/deduplicação entre portas e caminhos. O novo cenário de versões exigiu habilitar o leitor de kit na fixture. Build, tipos, lint e reflow em 360/520/1440 passaram. O caminho anterior e os arquivos imutáveis 1.0.0 foram preservados. Homologação HTTPS segue pendente, sem merge ou VPS.

A CI de 967deeb aprovou 305 dos 306 testes e apontou paths.test, cujo cenário trocava os artefatos por 1.0.0 mantendo a configuração atual do HTML. O cenário agora instala o trecho antigo completo sobre /vendas?mode=manual realmente servido, preservando os arquivos históricos. Na reprodução, cumprir a resposta HTML por interceptação provocou bloqueio de loopback no Chromium. O teste final mantém a rede da página real e intercepta apenas os artefatos antigos. Maestro e Frontend repetiram o teste com PG17 e Chromium, aprovado em ambos, sem alteração do código de execução.

### P04G6J · Segurança do parser HTML
Em validação local na branch ac/p04g6j. A correção do GHSA-wp8c-jm64-5g84 atualiza parse5 de 7.3.0 para 8.1.1 e entities de 6.0.1 para 9.0.0. npm ci, lint, tipos, build, 377 testes unitários, um teste de links de checkout e 38 testes auxiliares passaram. npm audit --audit-level=high retornou zero vulnerabilidades. Sem acesso ao Docker no sandbox, a integração com PG17 e Chromium depende da CI. Revisão independente e integração pendentes.

### P04G6M · Empacotamento histórico offline
Sobre e5e1a20, a preparação em cache vazio conferiu 215 artefatos do registro npm. Diagnóstico cf23cb8 e laboratório 7eb8da7 foram reproduzidos byte a byte. A instalação offline recusou o cache incompleto. Quatro testes específicos passaram e a auditoria atual permaneceu sem vulnerabilidades. Aguardando revisão, Motor com Docker e validação final do retorno.

### P04G6 · Homologação documental
Em andamento na branch `maestri/homologacao-p04g6`. O README descreve a reaplicação das migrações, a restauração de backups e a verificação dos pacotes. Publicação, revisão, CI, integração e validação final pendentes.

### P04G6Q · Atualização dos registros anteriores
O PR #245 integrou na main a correção de segurança do parse5 (P04G6J) e a preparação do cache para empacotamento histórico offline (P04G6M) no commit `4702ea3743db1601a2356a066b43f16eefde19aa`. O Motor aprovou o PR antes da integração.

A homologação documental P04G6 segue em andamento no PR #244. O merge local preserva a melhoria do README. A publicação da reconciliação, a CI do novo HEAD e a validação final do PR continuam pendentes.

### Retomada246 · M5 #153 sobre 218bf94
T6 local scripts/check-services.sh passou em PG17 descartável e Chromium. Seis eventos, um recibo após reinício e restauração em banco irmão com comparação de dados, sequências e escopo. Corrigidos escopo nulo e leitura indevida pelo worker apontada por Ingestao75. Sem ampliar permissões. Frontend orientou nova sessão para futuro aceite do painel restaurado. Painel75 identificou que o administrador do ensaio não exclui projetos. Ainda faltam exclusões preservadas no conjunto, retomada com os quatro processos no destino e retorno entre versões. Sem deploy.

### Retomada246 · segunda etapa
T6 aprovado em PG17 e Chromium com restauração e retomada dos quatro serviços do pacote local. O projeto sintético excluído pelo dono da fixture não voltou. Login novo, cartão de projeto, evidências e recibo único passaram. Revisão de Ingestao75, Frontend e Painel75 incorporada. A prova usa o mesmo cluster e a mesma versão. Próximos passos locais são o retorno de versão e a preparação do pacote de homologação. Testes em domínios próprios e SMTP real somente após instalação autorizada na VPS.

### Instalação247 • M5 #153
Frontend validou o pacote real e 11 testes. Ingestao75 comprovou instalação limpa, recusa de concorrência, banco ocupado e rollback na 032 em PG17 descartável. Painel75 revisou os riscos de extração e a confiança na chave. Maestro integrou o estágio privado e executou o T6 com pacote local assinado, banco vazio, Chromium e seis eventos. A versão anterior do diretório permaneceu intacta. Sem ativação ou instalação remota.

No ensaio combinado sobre bde5ab7, o pacote instalado retomou os quatro serviços no banco restaurado, com oito eventos e um recibo. Na revisão cruzada, Frontend apontou a possibilidade de destino libpq implícito. A instalação exige host, porta, usuário e banco e rejeita PGHOSTADDR e PGSERVICE. Os testes de migração passaram novamente e entram em scripts/check.sh. Ingestao75 revisou o estágio privado e motivou a recusa de destino simbólico pendente no teste.

### Retorno248 • M5 #153 sobre 7246c8d
PR #247 aprovado na CI 52376643928. T6 local com Chromium e PostgreSQL 17 passou na troca candidato, referência 218bf94 e candidato. A revisão de Frontend levou à comparação dos módulos por GET sem cache. A revisão de Ingestao75 levou a uma nova ocorrência após a retomada. Dezesseis eventos e dois recibos para duas ocorrências, sem repetir o alerta anterior. Painel75 confirmou a equivalência do código de aplicação e do esquema entre as revisões. Não há comprovação de reversão de migração, TLS externo ou Brevo real.

### Prontidão249 • M5 #153 sobre 6de2650
Painel independente com sondagens locais de processo e prontidão. Frontend orientou os controles de Host, login e prévia. Ingestao75 apontou o risco de edição indisponível com prontidão positiva. Painel75 revisou o ensaio. Passaram tipos, ESLint focado, três testes administrativos em Chromium, build e T6 PG17 com perda e recuperação de duas permissões, restauração, troca de pacotes, dezesseis eventos e dois recibos. A prévia não recebe essas rotas. Nenhuma alteração da VPS.

### Ingestão250 • M5 #153
Prontidão da ingestão separada agora valida novamente as condições de partida e planeja o UPSERT e o expurgo reais sem executar escritas. Frontend implementou os controles de disponibilidade, Painel75 conferiu contratos e Ingestao75 revisou permissões e o diff. Passaram tipos, lint focado, build e T6 PG17/Chromium com três revogações independentes, recuperação no mesmo processo, troca de versão, 16 eventos e dois recibos. Sem alterações de infraestrutura.

### Pré-instalação251 • M5 #153
As quatro entradas aceitam --check-config. Ingestao75 implementou fila e recibos, Frontend os controles T6 e Painel75 revisou os efeitos a evitar. Tipos, lint focado, build e T6 PG17/Chromium passaram no WSL. Conferência sem criar chave e sem movimentar a fila. Após a ativação normal, 16 eventos e dois recibos na troca dos pacotes. Validação real de hosts e SMTP segue para a VPS.

M5 #153 • Recuperação252. T6 local em 1e14dd2 aprovado com dois clusters PG17 descartáveis, autenticação por senha no pacote e por chave em separado, recusa das credenciais antigas, ACLs restauradas, retorno à referência e retomada com 16 eventos e dois recibos locais. Sem VPS, envio externo ou mudança de esquema. A prova entre clusters no mesmo host não inclui perda do host nem migrações incompatíveis.

M5 #153 • ACL253. T6 local de c467391 aprovado. Em dois clusters PG17 sintéticos, a comparação detectou a falta de UPDATE(description) e confirmou igualdade após rollback. Retorno e retomada no esquema 032 com 16 eventos e dois recibos. Revisão independente de Ingestao75 sem bloqueios. O aceite do conjunto local não abrange migrações incompatíveis, confiança externa da release ou homologação HTTPS.

M5 #153 • Origem254. T6 local de 46bc4ea aprovado com services_check indisponível no ciclo candidata → referência → candidata, 16 eventos e dois recibos no destino. Origem reaberta com contagens preservadas. Revisão independente de Painel75 sem bloqueios. O controlador continua conectado ao banco de manutenção do cluster descartável. Sem prova de perda do host ou validação externa.

M5 #153 • Imagem255. T6 local de 1d04ae9 aprovado, revisão de Painel75 sem bloqueios. Imagem descartável sem rede com inventário e quatro recusas de configuração confirmados. PG17 e Chromium fora da imagem passaram com origem indisponível, 16 eventos e dois recibos. Faltam validação positiva dentro da imagem e confiança externa sobre distribuição.

M5 #153 • Imagem256. T6 local de 26b9c6a aprovado com as quatro entradas da imagem em --check-config no PG17 restaurado. Painel75 revisou a integração sem bloqueios. Ciclo funcional fora da imagem aprovado com 16 eventos e dois recibos. Recursos descartáveis removidos. Não comprova escuta ou tráfego real dentro da imagem.

M5 #153 • Fila257. T6 em 9e40f1c aprovado com fila e coletor na imagem durante a última retomada. 16 eventos e dois recibos para duas ocorrências. Ingestao75 apontou risco de prontidão fragmentada, corrigido com leitura até fim de linha, prazo e três testes aprovados. Painel, ingestão e Chromium continuam no host. Sem entrega externa.

M5 #153 • HTTP258. T6 em d77802b aprovado com quatro contêineres simultâneos, 17 eventos e dois recibos. Primeiro ensaio falhou na sonda HTTP. Corrigido método de logout e incorporados controles de CSRF e retransmissão indicados por Frontend. Conferidas evidência única e sessão revogada. Chromium no host, HTTP interno via Node, sem TLS externo ou deploy.

M5 #153 • Confiança259. Em 7a080e6 o ensaio offline de scripts/test-stage.sh aprovou o pacote sintético com referência correta e recusou impressão divergente, truncada e vazia. Revisão independente de Painel75 sem bloqueios. A opção --trusted-key-sha256 pressupõe que Hermes receba a referência por canal independente. Nenhuma chave real definida ou distribuída.

M5 #153 • Encerramento260. Push de f313eaf excedeu 30 s em local-ingestion-flow. O log não isola a causa. Reproduzida espera de Fastify com TCP ocioso. Agora cada site sintético mantém uma conexão sem requisição e exige encerramento em 5 s, com liberação em finally após revisão Frontend. Três repetições finais aprovadas em Chromium e PG17, tsc e ESLint aprovados. Sem mudança de runtime ou aumento do limite geral.

M5 #153 • HTTPS261. Corrigido cadastro que podia normalizar silenciosamente segmentos relativos de caminho. Sem alteração dos dados existentes. T3 PG17 e Chromium 360 px passaram com 400, rascunho editável e recarga da revisão anterior. Frontend revisou e recomendou a prova de interface incorporada. Build, tsc e lint aprovados. Nenhuma ativação ou consulta aos destinos.

M5 #153 • Destinos262. Frontend implementou mensagens específicas e prova em Chromium, Ingestao75 implementou o contrato privado e T3. Painel75 aprovou o diff. Maestro validou build, tsc, ESLint e dois testes integrados PG17/Chromium a 360 px. Sem alteração de destinos persistidos ou ativação externa. CarolCI responde pela publicação e CI.

M5 #153 • Foco263. Frontend implementou foco e descrição local dos erros HTTPS. Ingestao75 cobriu campos, duplicata, edição e recarga em Chromium 360 px. Painel75 aprovou o diff. Maestro integrou CSS e validou build, tipos, lint e dois testes PG17/Chromium. Sem teste com leitor de tela real ou ativação de destinos.

M5 #153 • Homologação264. Resumo dos destinos persistidos com indicação de ativação pendente, aviso de origem compartilhada e validação comum ao servidor e editor. T3/T4/T5 com 24 testes em cinco arquivos, PG17, Chromium 360 e dois listeners TLS sintéticos passaram. Build, tsc, ESLint e revisão cruzada concluídos. A segunda origem continuou respondendo após parar a primeira. Ambas apontam para a mesma ingestão via inject e só encaminham sondas. Sem tráfego para destinos, prova de HTTPS externo ou mudança de configuração real.

M5 #153 • Conflito265. Editor protege o rascunho após 409 e exige decisão antes de novo salvamento. Revisão Painel75 identificou e confirmou correções para remoção concorrente e projeto arquivado. Dois contextos Chromium a 360 px, GET 503 seguido de recuperação, conflito repetido e remoção sintética passaram. PG17, build, tsc, lint e 25 testes em seis arquivos aprovados. Sem alteração da API ou ativação HTTPS.

M5 #153 • Prontidão266. Em 6b8b1a4, oito testes Chromium com PG17, build, tipos, ESLint, Prettier e revisão independente passaram. Cadastro manual preserva o CTA e distingue vínculo, rota servida e arquivo. O kit do projeto sem vínculo continua oculto e retorna 404. T6 empacotado passou com revogações isoladas, recuperação da prontidão, página ativa e CTA pausado com taxas diferentes. O banco restaurado preservou mapeamento, revisões e histórico nas três leituras com a origem indisponível, incluindo retorno à referência 218bf94. Ao final, 17 eventos e dois recibos para duas ocorrências. Sem mudança permanente de privilégios. Evidência local de configuração e recuperação. A homologação funcional em HTTPS externo segue pendente.

M5 #153 • Hermes267. Parecer documental favorável à homologação isolada condicionada, sem autorização de execução. Mantida a revisão de avaliação 6583076. O novo verificador externo aceitou a remessa original em memória e passou em cinco grupos sintéticos. O T6 foi executado com os scripts atualizados sobre o pacote dessa revisão para verificar a identificação OCI, o compartilhamento do namespace dedicado e os novos limites por serviço. Passou com dois clusters PG17, retorno à referência e retomada, 17 eventos e dois recibos. Painel75 revisou as mudanças. Aguardam confirmação administrativa a identidade, o canal de transferência, o acesso privado e a confiança no signatário. Continuam pendentes a distribuição e ingestão HTTPS externas e a homologação funcional autorizada. Sem alteração da aplicação nem do artefato avaliado.

M5 #153 • Origem268. Planejamento atualizado para construção futura pelo repositório oficial em área isolada, sem remessa de arquivos privados como dependência de build. No WSL, checkout novo da revisão fc143ed, HOME vazio, 213 artefatos verificados pelo lockfile, Node 24.24.0 e npm 11.21.3 produziram pacote com os 46 registros de conteúdo iguais aos de 6583076, excluído BUILD. Em 81803a0 o novo empacotador offline produziu bytes idênticos ao padrão da mesma revisão e recusou referência simbólica, SHA anterior, cache relativo e script modificado. Cinco testes de integração passaram em PG17 local, incluindo Chromium 360 e POST HTTPS sintético com controle de replay. Revisão independente aprovada. Não se comprovou build na VPS. Ainda pendem o ambiente de construção e custódia autorizados, assinatura, suporte a origens externas e homologação em hosts próprios. Sem instalação ou transferência.

M5 #153 • Distribuição269. Laboratório confere módulos antes da inicialização e usa os mesmos bytes nas rotas. Os dois destinos TLS sintéticos entregaram os quatro módulos, inclusive após interromper o primeiro e repetir a leitura no segundo. Sete testes de integridade e seis de integração aprovados, incluindo PostgreSQL 17 e Chromium. Treze casos do verificador de pacote aprovados. Verificador compatível com os pacotes 218bf94 e 6583076. Revisão independente de Painel75 concluída. Após reforçar a recusa de chaves duplicadas no laboratório, build e provas de carregamento e TLS passaram novamente. Continuam pendentes distribuição em hosts autorizados e visita completa fora do laboratório.

M5 #153 Aceite270 sobre 23bd9e4. Ingestão HTTPS sintética opcional e vínculo obrigatório na ingestão e fila. Cinco fluxos PG17 passaram localmente incluindo dois nomes .test, divergências, ausência e arquivo. verify-worker passou em banco descartável com reinício sem reenvio. Painel75 revisou. Sem mudança de schema, regras de página/CTA ou prévia. Exige atualizar configuração antes de trocar a versão. CI e reprodução da main identificadas pelo SHA de integração. Publicação HTTPS real, assinatura, instalação e homologação na VPS seguem fora desta execução.

Aceite270 • Ajustado o vínculo no cenário separado de recibos após a falha da CI 52431846476. verify-worker e verify-receipts passaram em sequência no mesmo worker_check descartável. Com a candidata 29ae9e9, reprodução dupla do pacote, instalação offline e provas de vínculo e TLS sobre as entradas empacotadas aprovadas. Ensaio complementar com t_ingest na imagem em namespace PG17 sem rede externa nem publicação de portas confirmou GET 200 e POST 202 por nome, duas observações e dois jobs. A correção altera apenas o ensaio e este registro.

### Continuidade na VPS • M4C #153

A revisão do Aceite270 foi sincronizada pelo Git. A instalação pelo lockfile e o build de desenvolvimento passaram com Node 24.24.0 e npm 11.21.3. A frente Visitas HTTPS inicia o mapeamento do fluxo de visita.

M5 #153 • Homologação por proxy. O perfil optativo aceita o par HTTPS explícito no painel, ingestão, fila e coletor. Listener dedicado para TLS recriptografado ou upstream HTTP privado, com dois hosts exatos, escopo de projeto/instalação e rotas limitadas. Nenhuma migração nova. Tipos, ESLint, build, 377 testes unitários e quatro testes focados em PostgreSQL 17 descartável passaram na VPS. Reaproveitar a CI para o conjunto completo. Origens reais das páginas e transporte do proxy aguardam confirmação. Sem infraestrutura ou deploy.

M4C #153 • Módulos HTTPS 1.2.0. Em Chromium e PG17 descartável, as duas fontes emitiram no par cadastrado. Seis eventos processados sem incidente. A origem externa ao par e a reutilização entre páginas não emitiram. A ativação e as ações continuam pendentes.

M4C #153 • Escopo HTTPS. A partida no modo proxy aceitava um destino coincidente com uma origem da página. Após correção, os dois transportes de homologação exigem nomes separados. Em PG17 descartável e Chromium, 17 testes focados passaram, incluindo o comportamento dos módulos em cópia HTTPS sintética não autorizada. O laboratório mantém as políticas de página e CTA. A visita completa em HTTPS autorizado permanece pendente. Sem migração, publicação de serviços ou mudança dos artefatos de navegador.

### Landing capilar • M5 #153

Frente de landing estática no repositório oficial, com checkout de demonstração e integração por configuração pública da instalação. O carregador reúne os dois módulos versionados preservando destinos, origens e fontes separados. O contrato e o aceite de publicação estão documentados em `landingpage/README.md`. A adequação do core HTTPS e as verificações do ingresso real permanecem frentes separadas.

### M5 #153 • Prova sintética de publicação e limites de execução

T5 lê o HTML da landing em TLS local com CA explícita. Uma chave Ed25519 efêmera do teste assina uma observação vinculada ao projeto, instalação, par HTTPS .test, caminho, digest, desafio e janela de até 60 segundos. O teste recusa troca de contexto ou conteúdo, expiração, revogação e repetição. A memória de desafios dura apenas o ensaio. Os controles de página e CTA distinguem decisão e evidência no laboratório e mantêm a recusa em HTTPS.

A prova não integra o pacote nem habilita incidentes ou ações. Uso externo depende de observador autorizado independente, custódia da chave, revogação e consumo persistente e atômico do desafio, inclusive após restauração. UUID, Origin e aceite de evento são insuficientes.

### M5 #153 • Ensaio integrado Nuvora

Em WSL, seis testes focados com Chromium e PG17 descartável passaram. A landing do repositório permanece inativa. Configuração sintética somente em memória. Os dois modos de upstream (HTTP privado e TLS com SNI e CA local) exercitam os módulos 1.2.0 e a ingestão compilada. Por modo, seis eventos da página mínima e seis da Nuvora persistidos e consumidos, sem incidente. A borda do navegador é interceptada. Nenhum aceite externo.

### M5 #153 • Vínculo e recuperação HTTPS

O painel privado identifica o vínculo do projeto ativo sem liberar o kit. O coletor HTTPS exige escopo restrito e o vínculo do projeto. Chromium 360 e testes focados com PG17 passaram. No T6, o backup já contém o escopo HTTPS. O ensaio exige sua retomada direta antes de alternar o destino descartável para N → N−1 → N em HTTP. Com a origem indisponível, os quatro processos usam a mesma configuração sintética e dois eventos HTTPS novos terminam sem incidente. Isso não detecta automaticamente duas configurações válidas diferentes distribuídas por um operador. Conferir a fonte comum antes de iniciar.
