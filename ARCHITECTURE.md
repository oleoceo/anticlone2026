# AntiClone Personal • referência M1
Uso pessoal, um proprietário, vários projetos. Monorepo npm workspaces, Node 24 e TypeScript estrito. esbuild produz JS de navegador auditável e minificado. Fastify serve duas aplicações separadas. PostgreSQL com migrações SQL mantém estado e fila transacional. Worker independente. React e Vite no painel após M3. Docker Compose isola ambientes. Um monólito modular reduz operação na VPS e mantém atomicidade sem broker adicional.

## Fluxo
1. Administração privada provisiona projeto com ID imutável, páginas, regras explícitas de esquema, host, porta e caminho e instalação estável. Normalizar host e portas padrão. Ignorar fragmentos e parâmetros na autorização. Sem autorização implícita de subdomínios. Validar propriedade e HTTPS de endpoints antes de habilitar aliases.
2. Bootstrap assíncrono inicializa Runtime uma vez por instalação. Runtime observa contexto e versão da política. Legacy é artefato autônomo exclusivamente observacional, com endpoint próprio ou compartilhado. Ambos toleram indisponibilidade sem bloquear a página. Nenhum segredo ou comando arbitrário no JS.
3. Superfície pública entrega artefatos imutáveis com manifesto versionado, configuração mínima e ingestão. Aliases apontam ao mesmo serviço. Preservar versões anteriores e testar rotação com instalações antigas. Diagnóstico de instalação discrimina as fontes.
4. API valida esquema, tamanho, taxa e vínculo instalação/projeto. Identificadores públicos e relatos são sinais não confiáveis. Gravar evento e trabalho atomicamente. Worker classifica, correlaciona e grava evidências, métricas e intenção de alerta na mesma transação. Painel desligado não interrompe processamento.
5. Administração em rede privada, listener e credenciais de banco separados. Sem rotas administrativas no ingresso público. Senha inicial gerada localmente, Argon2id, MFA, sessão revogável em cookie seguro HttpOnly SameSite, proteção CSRF, recuperação por código único e auditoria. Escapar dados observados ao exibir.

## Contrato v1 e evolução prevista
GET /v1/installations/{id}/manifest retorna versão do artefato, URL validada e revisão de política pública. POST /events, com /v1/observations preservado para compatibilidade, aceita JSON com schemaVersion, eventId, installationId, source (runtime ou legacy), artifactVersion, context (http, https, file, srcdoc, unknown), observedAt opcional e campos permitidos. Servidor resolve projectId, página legítima e receivedAt UTC. Distinguir omitido, vazio e desconhecido (null). Preservar origem e caminho sanitizados, referência reduzida e agente resumido. Sem caminhos locais, cookies, conteúdo de formulários ou query bruta. IP de conexão só com finalidade e autorização definidas e proxy confiável. Nunca inferir identidade ou hospedagem dele.
202 após persistência, inclusive repetição idêntica. 409 se mesma chave mudar conteúdo, 400/413 para entrada inválida, 429 para limite, 503 para indisponibilidade. Retentar apenas falhas transitórias com limite e atraso crescente. Mudança incompatível exige nova versão e testes de convivência.

## Relações e invariantes
owner → projects → pages, origin_rules, installations, policy_versions e conversions. installations → releases e endpoint_bindings → endpoints/aliases. observations única por instalação, fonte e eventId. evidence liga observação ao incidente e mantém procedência, conflitos e revisão da regra. incidents único ativo por projeto e hostname normalizado. Páginas distintas do mesmo host enriquecem o histórico. incident_links guarda relação hipotética e fundamento, sem afirmar autoria.
sessions e traffic_attributions admitem associação desconhecida. Não contar eventos como visitantes. cta_history e metric_rollups separados por projeto, intervalo e dimensão. outbox única por incidente e tipo inicial, notification_attempts por tentativa. Usar chave idempotente no provedor quando disponível, reconciliar resultado ambíguo antes de reenviar. jobs com lease, limite de tentativas e quarentena. audit_log sem payload bruto. Exclusão por prazo inclui derivados identificáveis.

## Restrições após revisão
Em VPS, painel e API administrativa vinculados exclusivamente ao loopback, acessíveis por túnel SSH antes do login. Testar que nenhum alias público alcança o listener.
Em página autorizada com permissão para medição, cada fonte pode reutilizar um nonce aleatório efêmero da página, criado pela primeira fonte disponível, sem persistência entre sites. Agrupar a mesma visualização apenas dentro da mesma instalação, contexto consistente e nonce coincidente. Sessão exige identificador efêmero de sessão autorizado em comum. Sem vínculo confiável preservar eventos separados e métrica desconhecida. Horário, IP e agente não bastam. Nonce não autentica nem confirma clonagem.

## Limites da primeira fatia M1
O esquema executável em packages/contracts/index.ts cobre a ingestão mínima. Caminho, referrer, agente, sessão, manifesto e políticas são extensões futuras. CORS só libera o navegador local nas portas do laboratório. A validação de CORS não comprova autenticidade ou publicação. Uma observação aceita fica pendente de processamento. Nenhuma observação isolada aciona política comercial.

## Extensão local de observações • #45

O contrato v1 aceita `pagePath` opcional exclusivamente nas observações HTTP de loopback do artefato 1.1.0 com porta explícita e origem canônica. O laboratório verifica que serviu a combinação de origem e rota. A lista fechada contém `/` e `/vendas`. Não enviar query ou fragmento. O dado é declarado pelo navegador e não comprova a execução de uma visita individual. Servidores sem autorização de laboratório recusam o campo. O quarto argumento optativo habilita o envio nas instalações novas. Preservar os artefatos anteriores em releases/browser e os respectivos hashes em scripts/compat.mjs.

## Descoberta local • #46

Apenas o servidor original registra respostas GET 200 das duas rotas sintéticas no catálogo após conferir Host, instalação, origem e projeto ativo. A gravação após a resposta não bloqueia a página. Os horários extremos são preservados mesmo se houver inversão na ordem das gravações. O registro é de melhor esforço e não representa usuário ou sessão. Não há descoberta por observação recebida da API.

### M4B • Indicadores privados (#142)
A consulta de visão geral relaciona evidências à ocorrência por projeto e incidente e à observação por instalação, fonte e evento. O mesmo comando SQL calcula aberturas e evidências com seus respectivos relógios. O contrato puro em packages/analytics recebe o total sem vínculo e, quando disponíveis, contagens deduplicadas do mesmo escopo. A API privada v1 fornece somente cobertura indisponível. O painel formata a fração em português. Nenhum identificador adicional é coletado.

### M4B • Classificação de tráfego (#146)
packages/analytics/traffic.ts avalia um conjunto JSON de sinais sintéticos já normalizados por observação. A entrada nula indica medição ausente. Os sinais aceitos indicam categoria (paid, organic, referral) com plataforma opcional, ou apenas plataforma (platform). O resultado contém categoria, plataforma e motivo. Atribuição não comprova identidade, intenção, sessão ou autorização. O módulo não consome URL, campanha bruta ou identificador de clique. A coleta v1 e a visão geral permanecem inalteradas.

### M4B • Percentuais (#147)
packages/analytics/percentages.ts valida a matriz completa antes de produzir uma cópia imutável. percentageFor consulta a ação e a categoria da classificação B13. O teste de integração entre funções cobre ausência de medição, conflito, plataforma isolada e categorias atribuídas. Persistência, configuração na interface, seleção percentual estável e execução são etapas posteriores.

### M4B • Percentuais privados por projeto (#149)
GET e POST /projects/:id/percentages usam a sessão administrativa, sem parâmetros de consulta. O POST exige origem local, CSRF e corpo {revision, percentages}. Leitura e escrita usam a mesma representação. Projetos externos e inexistentes devolvem 404. Arquivados admitem somente leitura. O servidor valida a matriz antes de gravar e verifica a revisão após bloquear o projeto. Uma edição concorrente devolve 409. Escrita idêntica com revisão atual preserva a revisão.

A migração 022 armazena oito valores smallint em projects. Cada grupo de quatro segue pago, orgânico, referência e direto ou desconhecido. Página precede conversão. A revisão da matriz é independente do cadastro. Ao excluir o projeto, a mesma linha leva os percentuais. O painel exige recarga explícita após conflito.

### M4B • Seleção percentual estável (#151)
O módulo packages/analytics/traffic-selection.ts gera decisão determinística sem persistência usando os identificadores sintéticos fornecidos explicitamente, mais ação e categoria. Sua saída se limita a seleção da amostra. Não avaliar política ou redirecionar. A unidade é installation + origin + authorized session e os escopos de projeto, ação e categoria. O bucket permanece estável quando a configuração muda. Assim, ampliar a porcentagem acrescenta buckets em vez de reordenar a amostra.

## #154 • Sessão de medição no laboratório

Runtime e Legacy 1.1 compartilham um UUID v4 por instalação em localStorage da origem. Web Locks serializa a criação. Sem Web Locks, abas abertas simultaneamente podem divergir na primeira observação. Sem armazenamento compartilhado, o vínculo dura apenas na página. O navegador substitui o registro vencido no próximo uso. Fechar todas as abas impede limpeza física enquanto o código não roda.

O cliente grava atividade no máximo uma vez por minuto e comunica atividade ao servidor em intervalos mínimos de 15 minutos. O prazo no servidor parte da última comunicação recebida e pode divergir do prazo no navegador. A API usa SHA-256 sobre projeto, instalação, origem e UUID para localizar um vínculo ativo. Cada vínculo recebe uma chave aleatória de 256 bits para as observações. Reapresentar o UUID após o expurgo gera outra chave. A limpeza roda na inicialização, na ingestão e a cada cinco minutos. Preserva as evidências e remove a associação vencida. O campo sessionId é opcional e sai do payload antes da persistência.

## #153 • Avaliação das políticas locais

O avaliador puro em packages/policies/evaluate.ts recebe um retrato confiável da instalação ativa, da rota e da ocorrência. O chamador deve resolver o vínculo pelo hash da #154 para o projeto, instalação e origem e fornecer o UUID transitório verificado e vencimento no relógio do servidor. Nunca aceitar esse retrato diretamente do navegador. A saída contém atribuição, impedimentos, seleção independente por ação e execução sem confirmação. Não inclui UUID nem URL.

A consulta interna readIncidentSession exige a instância de laboratório fornecida pelo servidor. Verifica em um único SELECT o projeto ativo, a instalação, a cópia, a ocorrência aberta, a autorização atual e o caminho da evidência retida. Devolve somente os instantes de consulta e expiração em milissegundos. Ausência de correspondência ou expiração devolve null. A consulta não renova a sessão nem concede permissão para agir.

## #153 • Configuração por projeto

GET e POST privados em /projects/:id/policies usam a sessão do painel e recusam parâmetros extras. O POST exige origem, CSRF, revisão e regras completas. A migração 024 mantém revisão própria e indicador de gravação no projeto. Cada mudança cria um registro imutável pela API com as duas regras, sob bloqueio do projeto na mesma transação. A consulta traz até 25 registros por ID decrescente. Divergência da revisão ou desaparecimento de todo o histórico após gravação interrompe a leitura. Exclusão do projeto remove o histórico por cascata.

## #153 • Pausa por página

A migração 025 adiciona pages.paused e page_pause_history. POST /projects/:id/pages/:pageId/pause recebe a revisão da página e paused booleano. A transação bloqueia projeto e página nessa ordem. Uma revisão vencida retorna 409. Repetição com revisão atual preserva a revisão e o histórico. A listagem inclui paused apenas quando verdadeiro. A leitura para avaliação local recusa vínculos em rotas pausadas. A exclusão definitiva da página remove os registros de pausa em cascata.

## #153 • CTAs individuais do laboratório

A migração 026 cria page_ctas com unicidade por projeto, página e caminho de origem. cta_history mantém as versões com UUID e horário do servidor. A consulta privada GET /projects/:id/pages/:pageId/ctas retorna a versão mais recente de cada vínculo em ordem de caminho. O POST exige sessão, CSRF, origem válida e revisão individual. A primeira gravação usa revision nula. A edição exige a revisão vigente do mesmo caminho. Ao excluir definitivamente a página, ambas as tabelas são limpas em cascata.

## #153 • Reconhecimento no original

O laboratório analisa com parse5 o HTML que envia em GET / e /vendas da origem original. A migração 027 armazena na página a hora da última análise bem-sucedida e três contagens na ordem fixa /checkout, /checkout/basico e /checkout/premium. Mudanças na ordem exigem migração dos dados. A leitura privada GET /projects/:id/pages/:pageId/ctas/discovery distingue ausência de análise e análise sem resultados. A descoberta não grava versões de CTA.

## #153 • Diagnóstico na aba original

O original do laboratório inclui um MutationObserver em / e /vendas. A leitura do DOM principal acompanha inclusão, remoção e alterações de href nas âncoras HTML dos três caminhos do catálogo. A contagem permanece na aba e não substitui a leitura do HTML salvo no painel. O botão Exibir link extra insere ou remove uma segunda âncora de teste. Não há leitura de frames, shadow DOM ou URLs de destino.

## #153 • Avaliação interna do laboratório

A instância local fixa projeto, instalação e origens ao iniciar. A função evaluate consulta página servida, oferta, regras, percentuais e vínculo de incidente em uma transação REPEATABLE READ READ ONLY. A validação de sessão ocorre na última consulta sem renovar o prazo. Uma leitura inelegível por escopo, sessão ou pausa de página retorna null. Quando há resultado, ele informa revisões e horário da avaliação sem identificadores de sessão, URLs ou hash. A avaliação é pontual e não serve como permissão de execução futura.

## #153 • Consulta privada das políticas

POST /lab/policy-evaluation exige sessão administrativa e CSRF. Recebe no corpo projeto, código da sessão sintética, rota, oferta, cenário de tráfego e condição de prazo. O servidor seleciona a ocorrência local ativa e revalida o vínculo na transação de leitura. Não aceita IDs de ocorrência, instalação, origem ou destino do navegador. O resultado contém o horário da consulta e as revisões, sem a chave de sessão. A página da cópia só revela o código local mediante interação.

## #153 • Destinos de teste

A resposta privada de avaliação inclui preview.page e preview.conversion. Cada valor é nulo ou uma URL da origem original local construída com os caminhos fechados da configuração avaliada. Nenhum código de sessão compõe a URL. O painel abre o destino por ação explícita com noopener e noreferrer.

## #153 • Modo configurado no diagnóstico

O avaliador privado informa mode (monitor, page, conversion ou combined) a partir das duas regras habilitadas. selected conta as ações elegíveis selecionadas na amostra. Os cartões individuais preservam a atribuição, as razões de bloqueio e a ausência de confirmação de execução.

## #153 • Cenário privado

O POST autenticado de avaliação associa à sessão administrativa um único ensaio com os destinos locais selecionados. GET /lab/scenario/:ticket exige a mesma sessão, descarta o ensaio antes da resposta e usa no-store e no-referrer. A página recebe HTTP 303 para a origem original em modo manual. Quando apenas a conversão foi selecionada, a aba apresenta uma oferta sintética com o link cadastrado. O fluxo fica restrito ao servidor administrativo.

## #153 • Passagem pela cópia controlada

O cenário iniciado pelo administrador passa agora pela rota selecionada da cópia em loopback. O servidor privado consome o ticket e envia o navegador para a cópia com um identificador aleatório de uso único. A cópia verifica Host, método, caminho, validade do ensaio e consulta exata antes de servir a resposta. Com página selecionada, responde 303 para a página original local em modo manual. Com apenas conversão selecionada, serve uma oferta sintética sem scripts. O clique visita o caminho da oferta na cópia com outro identificador de uso único antes do 303 para o checkout original. Nenhuma etapa renova o prazo administrativo. A URL de ensaio é temporária e não deve ser compartilhada.

## #153 • Tempo de chegada no ensaio

O servidor do laboratório usa performance.now() na emissão e no consumo do passe da cópia, dentro do mesmo processo. O cabeçalho Server-Timing registra trial-arrival em milissegundos quando existe uma página selecionada e a leitura é válida. A janela mede a passagem do painel para a cópia, sem incluir a avaliação anterior ou o carregamento do destino. A etapa de clique recebe um passe sem ação de página, sujeito à expiração administrativa original.

## #153 • Primeira renderização de conteúdo

As páginas HTML comuns do laboratório em / e /vendas leem first-contentful-paint da API Paint Timing e exibem o tempo arredondado em milissegundos. A leitura usa entradas já disponíveis ou PerformanceObserver com buffered. Termina no primeiro resultado válido, saída da página ou após 15 segundos. O valor não sai da aba. Em um 303, o documento que exibe FCP é o destino final. A oferta sintética de CTA continua sem scripts.
Se a aba começa oculta ou muda de visibilidade antes da leitura, o painel mantém a medição indisponível para evitar incluir espera em segundo plano.

## #153 • Visita de teste local

A cópia em loopback permite testar página e oferta separadamente por ação explícita em / e /vendas. O formulário envia o identificador sintético no corpo de POST /visit-test. A cópia usa o projeto e a instalação da própria instância, verifica sessão e incidente, relê a configuração e responde com 303 somente para o catálogo do original. A resposta não inclui revisões, percentuais, hashes ou detalhes do incidente. O painel privado continua responsável pelo cenário combinado.

## #153 • Inicialização do exemplo local

Antes de iniciar o painel, prepareExample carrega / e /vendas na origem original em modo manual e aguarda o registro de cada página. Usa os repositórios de cadastro para ofertas, percentuais e políticas. Nenhuma ocorrência ou sessão é fabricada. A cópia precisa receber uma visita e o worker precisa processá-la.

## M5 • Limite do contêiner de laboratório

O processo do laboratório reúne painel, origens sintéticas, API, worker e coletor SMTP. Na verificação da imagem, ele compartilha apenas o namespace de rede sem saída do PostgreSQL descartável. Os processos e sistemas de arquivos permanecem separados. As migrações rodam antes da aplicação, pela conexão interna do contêiner de banco. O perfil de laboratório não é a topologia proposta para homologação.

## M4B #216A • Execução local (contrato puro)

`packages/policies/execution.ts` valida decisões e eventos imutáveis antes da futura persistência. A identidade inclui tentativa, projeto, instalação, origem local da cópia, rota, hash sintético de sessão, ação e revisões avaliadas; UUID bruto da sessão, URLs externas, query strings, click IDs e payloads não pertencem ao contrato. Elegibilidade e seleção são campos independentes. `pageDeadline` cancela somente uma política de página selecionada antes da navegação. Um 303 registra apenas redirecionamento; a confirmação exige resposta final 200 do destino local esperado. Uma resposta final 503 é falha, e eventos incertos não provam sucesso ou rejeição. O prazo é exclusivo e limitado a 24 horas. A função não acessa rede ou banco, não inicia ações e não calcula mitigação. Persistência, autorização em tempo de execução, integração de visita comum e retenção zero permanecem nas fases #216B–D.

## M4B #216B • Persistência de provas locais

A migração 029 cria `execution_attempts` e `execution_events`. O primeiro registro fixa o escopo, a página, as revisões e a decisão de #216A. A origem e o caminho do destino ficam na tentativa. O evento de destino só entra após comparação com esse par. Cada evento guarda ordinal, tipo, instante e eventual código HTTP. O ordinal resolve empates. Os instantes do contrato usam UTC em milissegundos. O PostgreSQL preserva microssegundos em `recorded_at` com `clock_timestamp()` e na validade do vínculo. O estado resulta da reaplicação ordenada de `advanceExecution`.

`createExecutionStore(db, instance)` recebe o projeto, instalação, original e cópia do servidor. A função retornada recebe a decisão interna e um sinal opcional. Em READ COMMITTED, bloqueia projeto e página em modo compartilhado e o vínculo para atualização. Valida revisões, configuração e evidência HTTP na rota do incidente aberto ao criar e ao iniciar. O histórico e o próximo evento são validados na mesma transação. A gravação não altera o vínculo. O expurgo por projeto, instalação, origem e hash remove a tentativa por FK, assim como a exclusão da página. Os dois caminhos removem os eventos em cascata.

A rotina `cleanupExpiredSessionLinks` usa uma única instrução e um único instante de corte. A exclusão dos vínculos retorna as chaves completas que serão atendidas pela cascata. A exclusão direta de tentativas vencidas pode usar o índice de vencimento da 029 e exclui essas chaves do conjunto. Apenas os vínculos removidos orientam a limpeza dos hashes de observações. Assim, renovar o vínculo não prolonga a retenção de uma decisão anterior.

## M4C #216C • Visita comum em loopback

Somente GET sem consulta em `/` e `/vendas` na cópia recebe a preparação de visita. A primeira visita monitora. Para uma visita seguinte agir, a mesma sessão precisa de uma observação HTTP anterior à abertura do documento, vinculada ao incidente local aberto na mesma instalação, origem e rota. O navegador lê a sessão existente antes de inicializar as fontes. Ele cifra o código sintético com RSA-OAEP e o desafio do documento. A chave privada fica na memória da instância. O desafio de uso único expira em 30 segundos. O navegador não recebe hash de sessão, identificador de tentativa ou revisões. A ausência de armazenamento, Web Crypto ou vínculo mantém o documento em monitoramento.

A cópia recebe a preparação em `POST /ordinary/prepare`. O servidor valida Host, Origin, Referer, contexto de navegação e desafio. Em uma leitura REPEATABLE READ, `ordinary-policy.ts` confere a evidência, o vínculo, as autorizações e a página servida, lê políticas, percentuais e ofertas e chama `evaluateLab`. A aplicação de #216B persiste decisões distintas de página e CTA e revalida as revisões sob bloqueio antes de iniciar. A preparação só devolve as ações selecionadas como nomes fechados. O formulário de `POST /ordinary/start` leva apenas o desafio e a escolha dentro desse conjunto. O servidor consome o desafio antes da primeira espera. Cada documento admite no máximo uma saída.

O formulário de CTA exige clique confiável no link e ativação do usuário no navegador. O servidor exige também metadados de navegação de documento e ativação. A página tem limite exclusivo de 1000 ms, conferido no navegador, no servidor e após a espera pelos bloqueios. O vencimento prévio registra `pageDeadline`. Se o prazo termina depois de registrada a navegação e antes do envio, a saída é suprimida e o resultado fica incerto.

A origem original conserva o HTML, os links e os handlers de destino. O laboratório observa a conclusão do GET no servidor. Um recibo aleatório e efêmero segue no 303 como cookie HttpOnly SameSite=Strict limitado ao caminho do destino. O hook exige origem de referência da cópia, listener original, navegação, caminho exato sem consulta, um único recibo compatível e confirmação da gravação do 303. Somente então registra o resultado HTTP efetivo 200 ou 503. A ausência de chegada durante dez segundos gera incerteza enquanto o processo permanece ativo. O reinício descarta as permissões e recibos em memória. Um 303 pendente no banco não se torna chegada por reinício.

### #216C • Relógios e ordem das provas

A geração assíncrona de chaves da instância termina antes de aceitar visitas. A janela de página e os limites de uso dos recibos usam o relógio monotônico local. A consulta do corte de evidência começa na abertura da rota e conserva o instante PostgreSQL com microssegundos. Sem resposta em 500 ms, a cópia mantém apenas a monitoração. O repositório obtém a hora UTC do PostgreSQL após bloquear o vínculo para cada evento interno. O caminho de eventos explícitos continua exigindo horários válidos e rejeitando campos extras. Um UUID inválido libera a vaga do documento e seu temporizador.

Antes de publicar o recibo, o laboratório instala uma promessa que aguarda o evento HTTP `finish` e a gravação do 303 com destino exato. O GET pode concluir primeiro. A confirmação aguarda a promessa e confere o prazo novamente após a espera. Um fechamento anterior ao `finish`, erro, falha de persistência, desligamento ou vencimento libera a espera sem confirmar. O fechamento normal posterior ao `finish` não interrompe o commit. Não há dependência de sincronismo entre o relógio de parede do Node e o relógio do banco.

## #216E • Chegadas confirmadas
GET /overview inclui arrivals com page e conversion no mesmo SELECT dos indicadores. O escopo usa os projetos selecionados e o host exato da origem da cópia HTTP de loopback. A chave única por tentativa e tipo de evento impede duplicação por reenvio. O vínculo ativo usa projeto, instalação, origem e hash. Nenhuma chave sai na resposta.

## M4B · Tráfego avaliado
GET /incidents e GET /projects/:id/incidents compartilham traffic opcional (paid, organic, referral, unknown, unavailable). Omissão preserva o universo completo. EXISTS correlacionado antes da paginação, sem ampliar ingestão, persistência ou DTO. O recorte de datas continua sendo o da abertura.

### Sessões da ocorrência
IncidentDetails.sessionMetrics aplica linkedSessionMetrics à ocorrência inteira antes do cursor. A consulta privada entrega apenas os agregados de sessão e preserva as projeções explícitas das evidências.
