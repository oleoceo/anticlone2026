# Plano de integração
D5 desbloqueado para laboratório controlado.
M0 termina com aprovação da arquitetura e D3–D5. M1 congela v1, fixtures, CI e migração inicial. M2 libera três frentes independentes conforme capacidade, começando com navegador e servidor. M3 exige fluxo integrado real e comparação das fontes. M4 libera administração privada e métricas. M5 ensaia restauração e homologação com Hermes. M6 depende de autorização de produção e release identificada por digest.
Maestri e maestri-manager para coordenação. maestri-workspace e maestri-portal para andares e previews quando houver build. Um andar e worktree por frente ativa. Maestro mantém main validada e serializa contratos e integração. Revisor independente sem autoria do PR. Manter os terminais abertos conforme orientação do proprietário. CI por push/PR sem duplicar execução na mesma revisão. Sem espera periódica entre tarefas. Ao receber a entrega pelo Maestri, revisar, validar e iniciar imediatamente a próxima tarefa liberada. Se houver bloqueio, avançar nas frentes independentes. Na retomada, conferir STATUS, issues, PRs e agentes ativos para não duplicar trabalho. GitHub via gh. MCP Hermes necessário na homologação.

## Roadmap de entregas

- [X] M0 • Arquitetura, decisões D1–D5 e repositório privado
- [X] M1 • Ingestão v1, PostgreSQL, fila e CI • PR #2
- [X] M2 • Bootstrap, Runtime, Legacy e worker local • PR #6
- [X] M3 • Evidências, diagnóstico e recuperação local • PR #9
- [X] M4A • Administração privada validada no laboratório local
- [  ] M4B • Atribuição, políticas, percentuais e métricas
- [  ] M4C • Página, CTA individual e modo combinado no laboratório autorizado
- [  ] M5 • Segurança, backup, restauração, rollback e homologação via Hermes
- [  ] M6 • Aceite e produção com autorização do proprietário

## Etapas de M4A

- [X] Sessão local, CSRF, revogação e diagnóstico • #8
- [X] Expiração automática do painel e descarte de respostas antigas • #124
- [X] Cadastro e detalhes de projetos e instalações • #11–12 e #17–18
- [X] Incidentes, evidências e resumo por projeto • #14–15
- [X] Verificação de endpoints e aliases fixos • #20
- [X] Histórico, modelo e teste de notificação local • #22, #24 e #26
- [X] Visão geral de projetos e incidentes com filtros • #28
- [X] Cobertura histórica por fonte e última comunicação • #30
- [X] Descrição opcional e cadastro simplificado no laboratório • #32
- [X] Edição privada de nome e descrição com controle de revisão • #34
- [X] Ticket médio em reais e taxa de conversão opcionais • #35
- [X] Pesquisa e filtros de projetos • #36
- [X] Pausa e reativação de alertas locais por projeto • #38
- [X] Arquivamento e restauração de projetos • #41
- [X] Armazenamento e restauração em Configurações • #105
- [X] Restauração por UUID com projetos de mesmo nome e origem • #133
- [X] Invalidar confirmações de arquivo após conflito • #108
- [X] Dependências de exclusão e histórico • #106
- [X] Decisão de retenção zero após exclusão definitiva • #106
- [X] Exclusão de projeto local arquivado com confirmação por UUID • #135
- [X] Invalidar abas conectadas da mesma origem após exclusão de projeto • #135
- [X] Página arquivada e bloqueio de incidentes compartilhados • #135
- [  ] M5 • Garantias de remoção em cópias de segurança e restauração • #135
- [X] Diagnóstico de inatividade por janela de observação • #65
- [X] Resumo da inatividade por projeto • #110
- [X] Histórico de destinos locais por instalação • #112
- [X] Saúde das filas de tarefas e notificações • #114
- [X] Contextos retidos sem exposição da origem bruta • #116
- [X] Kit manual do laboratório ativo • #118
- [X] Disponibilidade do kit por vínculo e arquivo • #126
- [X] Foco após atualizar a visão geral pelo teclado • #130
- [X] Encerramento sequencial dos recursos de teste • #128
- [X] Isolamento dos kits de dois laboratórios simultâneos • #120
- [X] Catálogo manual de páginas originais do laboratório • #43
- [X] Caminho sintético nas evidências • #45
- [X] Descoberta de páginas no original • #46
- [X] Comparação por evidência com o catálogo atual • #49
- [X] Resumo de todas as rotas do incidente • #51
- [X] Correspondência de página ao processar a evidência • #59
- [X] Pesquisa e filtros de páginas • #53
- [X] Edição de nome de página • #55
- [X] Arquivo reversível de páginas • #57
- [X] Pausa de políticas por página
- [X] Origens adicionais exatas no laboratório • #61
- [X] Caminhos exatos autorizados no laboratório • #63
- [  ] Domínios próprios em ambiente autorizado
- [X] Integridade de aliases e versões contra o build • #67
- [X] Seleção de alias ou versão fixa por componente • #69
- [X] Comparação de versões configuradas e recebidas • #71
- [X] Histórico de mudanças de versão • #73
- [X] Endpoints locais compartilhados ou individuais • #75
- [X] Dashboard responsivo e navegação por teclado • #76
- [X] Período personalizado de abertura em UTC • #78
- [X] Busca exata pelo domínio do incidente • #80
- [X] Status, domínio e abertura UTC antes do limite de 50 por projeto • #82
- [X] Primeiro e último recebimento das evidências retidas • #84
- [X] Central privada de incidentes entre projetos • #86
- [X] Linha do tempo privada do incidente • #88
- [X] Revisão de cobertura local e dependências do motor • #90
- [X] Quatro áreas privadas e acesso direto ao incidente • #91
- [X] Revisão dos rótulos do menu em 360 px • #94
- [X] Resultado sanitizado e reconciliação da tentativa SMTP local • #92
- [X] Navegação a 320 px e texto ampliado a 200% • #96
- [X] Histórico global de notificações e totais da fila • #97
- [X] Abrir o incidente pelos dois históricos e voltar ao alerta de origem • #122
- [X] Procedência e paginação das evidências retidas • #100
- [X] Central com filtros do projeto • #101
- [X] Tendência de aberturas por período • #102
- [X] Sessões vinculadas no detalhe do incidente com cobertura e expiração
- [X] Sessões vinculadas por ocorrência e evidências sem vínculo nos cartões da Central.
- [  ] Níveis de relevância opcionais, secundários aos números e aos fluxos essenciais
- [X] Filtro de tráfego avaliado nas sessões vinculadas aos incidentes do laboratório M4B
- [  ] Distribuição e configuração de endpoints externos autorizados
- [  ] Notificações externas e gestão de credenciais em ambiente autorizado
- [  ] Acesso privado por túnel SSH e MFA
- [X] Projeção comercial por projeto, global e por categoria nas chegadas confirmadas de CTA no laboratório (B14).
- [X] Sessões avaliadas, elegíveis, selecionadas, com tentativa, redirecionamento e chegada por ação no laboratório.
- [  ] Confirmar critério de mitigação antes de calcular a taxa global.

M4A entrega a base do painel. Os indicadores dependentes do motor e a validação de infraestrutura entram após as respectivas dependências. O histórico de validação fica em STATUS.md.

## M4B • Motor em laboratório
- [X] #142 • Distinguir contagens observáveis, ausência de vínculo e taxa calculável na visão geral.
- [X] #143 • Validar deduplicação de fontes com vínculos sintéticos explícitos e isolamento por instalação e contexto.
- [  ] Confirmar autorização e retenção das medições fora do laboratório. A duração local de 24 h está coberta por #154.
- [X] #146 • Classificação sintética por categoria e plataforma, incluindo conflitos e medição indisponível.
- [X] #147 • Configurar percentuais independentes por categoria em testes do motor.
- [X] #151 • Definir seleção percentual estável para sessão sintética, ação e categoria.
- [  ] Validar autorização, elegibilidade e pausas antes de aplicar políticas.
- [X] #149 • Persistir configurações com controle de revisão e disponibilizar edição no painel privado.
- [X] #151 • Seleção determinística e estável por escopo sintético, categoria e ação. Sem avaliar política nem executar ações.

- [X] #154 • Validar sessão de 24 horas entre páginas e abas no laboratório.
- [X] #215 • Confirmar que o painel passa de cobertura parcial a indisponível após expiração e expurgo real, preservando observações e hashes sem vínculo.
- [X] #216A • Fechar contrato puro de decisão, cancelamento pré-navegação e prova local. Elegibilidade é independente do percentual; 303 é tentativa, chegada 200 e falha 503 são estados separados, sem inferir mitigação.
- [X] #153 • Avaliação das políticas de página e CTA no laboratório.

- [X] #153 • Avaliador puro e testes de elegibilidade.
- [ ] #153 • Integrar configuração versionada, leitura de vínculo ativo, avaliação e confirmação no laboratório.

- [X] #153 • Consulta interna de sessão por ocorrência, instalação e rota. A integração com as políticas permanece pendente.

- [X] #153 • Configuração privada e histórico das duas políticas do projeto.
- [X] #153 • Pausa e retomada por página individual.
- [X] #153 • Cadastro manual de CTAs locais com revisões individuais.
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
- [X] #153 • Visitas comuns no laboratório local com página e CTA. Prazo da página e conexão interrompida cobertos em #231.
- [X] #153 • CTA a 0% e 100% em três cenários de tráfego sintético, um por oferta, nas duas rotas do laboratório. Homologação em sites próprios segue pendente abaixo.

## Organização do painel após validação do motor

- [X] Agrupar Políticas, Percentuais, Páginas e CTAs em Configurar proteção.
- [X] Reunir o guia e a avaliação em Testar, restrito ao laboratório.
- [X] Reunir Resumo, Incidentes e Alertas em Acompanhar.
- [X] Agrupar cadastro, origens e instalações em Administrar. Manter ações irreversíveis separadas.
- [X] Preservar rascunhos na troca de grupos e foco pelo teclado. Validar em 360 × 740 e 520 × 296.

- [X] #153 • Primeira etapa de navegação por tarefa. Quatro grupos de atalhos com foco no título. Testar aparece apenas no projeto ativo do laboratório.

- [X] #153 • Rascunho da avaliação preservado ao invalidar resultados no projeto ativo. Desmontar o formulário descarta o código.

## Caminho até a homologação • #153
- [X] Monitoramento em visitas comuns, políticas desligadas, duas rotas e três ofertas em Chromium.
- [X] Contagem de evidências sem vínculo verificada com dados mistos. A taxa continua indisponível sem comprovação de execução.
- [ ] M4B • Integrar atribuição autorizada, deduplicação por sessão e confirmação de ação. Validar cobertura parcial, expiração e expurgo.
- [ ] M4C • Visitas comuns com políticas ativas em sites próprios de teste. Verificar página, CTA, prioridade, pausas, 0%, falhas e ausência de ciclos.
- [ ] M5 • Pacote independente do laboratório, configuração segura, restauração com exclusões, rollback e entrega restrita ao Hermes. Ver DEPLOYMENT.md.

- [X] #153 • Contar vínculos ativos nas evidências retidas por projeto, origem e instalação, com janela UTC e expiração. Coberturas completa, parcial e indisponível validadas.

- [X] #153 • Laboratório explícito em quatro categorias, página e CTA, com 0%, 100% e diagnóstico de percentuais intermediários.
- [X] M5 • Testar pacote de laboratório versionado e reproduzível sobre banco restaurado. Seguem pendentes imagem, operação externa e rollback.

- [X] M5 • Ensaio de retorno do pacote de laboratório N → N−1 → N em restore_check. Conferir alertas aceitos, incertos e pendentes.

- [X] #135 • Ensaio T6 da recusa de snapshot antigo em PG17 sintético e verificação de resíduos após retorno de versão. Garantia fora do laboratório pendente de M5.

- [X] #153 • Distinguir seleção, interrupção antes da entrega do 303 e chegada ao checkout em ensaio explícito.
- [X] #153 • Testar falha HTTP 503 no checkout após entrega do redirecionamento e recuperação com 200.

- [X] M5 • Autenticar revisão e conteúdo do pacote com assinatura temporária antes da extração local.
- [X] M5 • Retomar N em diretório limpo com os mesmos bytes assinados após N−1 no banco restaurado.
- [ ] M5 • Validar imagens, confiança externa da release e recuperação sem depender do banco de origem em ambiente autorizado.

- [X] M5 • Construir e validar uma imagem descartável do laboratório a partir do pacote verificado, sem portas publicadas.
- [X] M5 • Diferenciar processo vivo de serviço pronto e confirmar retomada do processamento após perda temporária de acesso à fila.
- [X] M5 • Recusar esquema incompleto ou banco indisponível antes de disponibilizar o painel.
- [X] M5 • Limpar a chave anterior mesmo sem configuração do banco.
- [X] M5 • Recusar geração ausente, referência inválida de restauração e falta de leitura da fila no T6.
- [X] M5 • Verificar assinatura, geração e leitura do backup antes de restaurar no laboratório.
- [X] M5 • Comprovar rollback, nova tentativa e estrutura após retorno de versão em PG17.
- [X] M5 • Conferir colunas, tipos, nulabilidade, padrões, parâmetros e vínculos de sequências após restauração e retorno de versão.
- [X] M5 • Diagnóstico local somente leitura sem demonstração, com processo e imagem separados.
- [X] M5 • Isolar dependências do diagnóstico, retirar montagem gravável e conferir conteúdo de /app.
- [X] M5 • Pacote reproduzível de diagnóstico independente do pacote do laboratório, com assinatura local por perfil.
- [X] M5 • Verificar partida e retorno N → N−1 → N do diagnóstico no banco restaurado sem alterar dados.
- [X] M5 • Validar privilégios efetivos do papel de diagnóstico na partida e na prontidão.
- [X] M5 • Restringir leitura de dados sensíveis pelo papel de diagnóstico e testar revogação.
- [X] M5 • Testar resíduos de UUID e hashes após restauração e preservação da página irmã em PG17 sintético.
- [X] M5 • Recusar criação e restauração sem referência atual da origem após validar assinatura no T6.
- [X] M5 • #197 Ensaiar referência separada em PG17 sintético e recusar geração antiga antes de criar o destino.
- [X] M5 • #198 Rejeitar estado anterior autenticado diante de referência atual sem criar o destino.
- [X] M5 • #199 Revalidar geração após conferir dados, bloquear destino obsoleto e testar conexão real.
- [X] M5 • #200 Encerrar a sessão sintética preexistente após bloquear o destino desatualizado.
- [X] M5 • #201 Bloquear a restauração sem referência final e retomar em outro banco com a quarentena isolada.
- [X] M5 • #202 Recusar assinatura já usada diante de novo desafio na conferência final.
- [X] M5 • #203 Separar o cluster PG17 de referência e validar sua identidade e isolamento.
- [X] M5 • #204 Separar consulta e publicação da geração e testar rollback em PG17.
- [X] M5 • #205 Provar concorrência e recusar publicação com base vencida no laboratório.
- [X] M5 • #206 Conferir repetição após confirmação descartada e impedir retorno da referência anterior à exclusão.
- [X] M5 • #207 Verificar reversão pelo PG17 após encerramento do cliente antes do commit.
- [X] M5 • #208 Recusar liberação do destino quando a referência perde permissão de leitura.
- [X] M5 • #209 Recuperar referência após reinício controlado do PG17 isolado.
- [X] M5 • #210 Restaurar backup pós-exclusão após reinício da referência sem consultar a réplica de origem.
- [X] M5 • #211 Recuperar referência após queda durante uma publicação no cluster T6.
- [X] M5 • #212 Validar preservação da publicação da exclusão com queda durante escrita posterior.
- [X] M4B • #213 Isolar expurgo por origem com hashes coincidentes e preservar limpeza sem origem.
- [X] M4B • #214 Preservar o vencimento em reenvios idênticos e renovar por observação inédita entre fontes.
- [X] M4B • #216A Validar decisões e transições puras de execução no laboratório.
- [X] M4B • #216B Persistir decisões e eventos sob o bloqueio do vínculo ativo, com expurgo pelo prazo próprio e exclusão em cascata.
- [X] M4C • #216C Ligar a instância autorizada e o destino controlado ao repositório, com testes HTTP e Chromium.
- [X] M4B • #216D Verificar restauração e retenção zero com provas nas fixtures específicas de exclusão.

## #216E • Chegadas confirmadas
- [X] Exibir contagens separadas no Dashboard local com provas sintéticas.
- [X] Verificar visita, chegada e contagem na mesma instância após integrar #216C.

## M5 • Conjunto local #153
- [X] Ensaiar cadastro, ingestão, fila e recibo em pacote sem inicializador de demonstração, inclusive reinício da fila.
- [X] Validar recuperação e retorno de versão do conjunto com exclusões preservadas e privilégios mínimos antes de solicitar a homologação.
- [X] M5 #153 • Testar cadastro, ingestão, fila e coletor com logins separados, recusas de permissões e recibo restrito em banco descartável.

## M5 #153 • Preparação da homologação HTTPS
- [X] Conectar a landing inativa e configurada em memória aos módulos reais, à ingestão e à fila em PG17 sintético nos dois transportes privados.
- [ ] Ensaiar recuperação do perfil HTTPS no segundo PG17 com origem indisponível e novos eventos das duas fontes. Validar convergência de vínculo entre serviços.
- [ ] Conferir no painel privado o vínculo efetivo da instalação e das origens, separado dos destinos planejados.
- [ ] Definir e testar atestação autenticada de publicação em cópia autorizada antes de incidentes. Exigir provas independentes de decisão e execução para página e CTA.
- [ ] Com autorização e infraestrutura disponível, verificar proxy, certificados, isolamento, confiança da entrega e restauração no ambiente de destino.
