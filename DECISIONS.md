# Decisões M0
D1 · Mandato Core First e integração §§3–8. Legacy funciona sem Bootstrap ou Runtime. Retifica hipótese inicial do canvas. Serviços “existentes” serão criados. ZIP contém PHP, arquivos mutáveis, logs, painel e ações de intervenção. Script mistura observação e ações comerciais. Preservar inventário local, descartar acoplamento, janela histórica de uma hora e dados reais.
D2 · Proposta de stack em ARCHITECTURE. Fila PostgreSQL facilita consistência e restauração. Medir contenção e atraso antes de introduzir outra infraestrutura.
D3 · Definido pelo proprietário. Confirmar automaticamente clonagem quando a página protegida estiver publicada e acessível em domínio não autorizado. Sem revisão manual obrigatória ou exigência das duas fontes. Relato isolado de hostname sem evidência de publicação não comprova hospedagem. file, srcdoc e ausência de host permanecem pesquisáveis. Um alerta inicial por incidente. M1 deve especificar os sinais de publicação e rejeitar relatos forjados nos testes.
D4 · Visibilidade definida pelo proprietário. Detalhes privados do incidente mostram dados disponíveis, inclusive IP de conexão, identificadores de clique e URL quando coletados e autorizados, com fonte, data e motivo de indisponibilidade quando conhecido. Distinguir IP de hospedagem. Não exibir credenciais, tokens de acesso ou segredos. Laboratório sintético. Coleta real, autorização, expurgo, backups e prazos seguem pendentes. Proposta de 30 dias para observações e 180 para agregados.
D5 · Desenvolvimento autorizado para original e cópia sob controle do proprietário. Permissão de laboratório explícita separada da lista de originais. Página, CTA, tráfego e percentuais seguem obrigatórios. Sem intervenção fora desse escopo.

D3 • #61. No laboratório, a autorização adicional vale por projeto e origem completa no processamento, sem efeito retroativo. A leitura no worker ocorre após obter o bloqueio compartilhado do projeto, em uma nova consulta READ COMMITTED. Cadastro e revogação obtêm bloqueio exclusivo da mesma linha. A autorização não concede permissão de execução ao laboratório. Somente os dois servidores controlados preexistentes continuam aceitos na ingestão.

D3 • #63. A autorização exata exige origem canônica, caminho permitido pelo contrato do artefato 1.1.0 e cópia controlada. A autorização da origem inteira é independente. Eventos sem rota válida consultam somente a regra ampla. A verificação acontece no processamento e não muda o catálogo de páginas ou a elegibilidade de ingestão.

M4A #75 • Runtime e Legacy exigem o caminho canônico /v1/observations. O primeiro teste de uma rota com sufixo falhou no navegador. O destino alternativo usa porta efêmera em 127.0.0.1 e o mesmo roteador Fastify para preservar o contrato, os limites e a deduplicação. A instalação armazena apenas identificadores do catálogo. Um SELECT lê versões e destinos juntos. Após 500 ms, o laboratório usa o último conjunto íntegro disponível ou os padrões no primeiro acesso.

M4A #86 • A central consulta 51 chaves antes de buscar evidências agregadas. Entrega até 50 resultados. A chave de continuação combina abertura UTC com seis casas fracionárias e UUID. Novas aberturas aparecem ao reaplicar os filtros. Não há snapshot entre requisições. Detalhes usam a rota privada com validação do par projeto e incidente.

M4A #88 • O backend ordena os marcos do detalhe em UTC, com precisão de milissegundos. Recebimentos no mesmo milissegundo geram apenas o primeiro marco. Nos empates, a ordem é encerramento, entrega, tentativa, fila, último e primeiro recebimentos, abertura. Os marcos de recebimento refletem as evidências retidas e desaparecem após expurgo total. Apenas o alerta inicial da ocorrência contribui para a cronologia. Uma tentativa sem sent_at não confirma entrega.

M4A #90 e #92 • O diagnóstico de SMTP local exige confirmação específica da tentativa. O plano de implementação mantém a reserva antes do envio e distingue aceite comprovado, rejeição explícita e resultado incerto. Apenas falhas estruturadas do transporte podem justificar rejeição. Queda de conexão e falha ao persistir o aceite não justificam reenvio. A reconciliação precisa vincular recibo persistente à tentativa original e excluir sondas. Guardar somente categoria sanitizada, horários e destinatário sintético. Não persistir resposta, corpo, envelope ou credenciais.

M4A #92 • A migração 020 limita a uma tentativa por alerta no laboratório. O identificador SMTP é aleatório por tentativa e fica fora dos DTOs. O coletor registra somente o primeiro recibo da combinação instalação e tentativa inicial antes do aceite. Uma rejeição anterior bloqueia recibos tardios. Um recibo anterior impede que uma falha posterior apague a prova e permite reconciliação após reinício. O histórico legado permanece sem causa presumida. A classificação 4xx ou 5xx deriva do código estruturado e do estágio do transporte.

M4A #97 • Os totais da fila refletem o projeto escolhido antes dos filtros de situação e paginação. O histórico inclui arquivados. Uma tentativa sem comprovante ou rejeição fica sem confirmação. O destinatário vem exclusivamente da tentativa registrada. A ordenação usa criação UTC com microssegundos e UUID decrescente. O cursor preserva ambos. Cada consulta lê uma visão consistente, que pode mudar entre páginas se novas entregas ocorrerem.

M4A #100 • O cursor de evidências representa a última chave exibida, vinculada ao projeto e à ocorrência. O servidor valida a sessão e consulta o vínculo a cada página. Base64url é apenas codificação. O corte usa recebimento UTC decrescente em microssegundos e instalação, fonte e evento crescentes. A âncora pode ser expurgada. Totais, rotas e cronologia refletem todas as evidências retidas no instante da consulta.

M4A #102 • A tendência usa as mesmas aberturas do indicador, incluindo os filtros de domínio e projeto. Até 91 datas UTC, cada coluna representa um dia. Para intervalos maiores, agrupamos dias consecutivos em até 91 colunas, com a última faixa limitada à data final. Nas janelas móveis, o primeiro dia e o dia atual podem ser parciais. Datas sem incidentes aparecem com zero.

M4A #105 • A lista de projetos não carrega revisão. Ao iniciar a restauração, o painel lê o detalhe atual e exige o mesmo ID em estado arquivado. A confirmação usa a revisão exibida. Em conflito ou projeto indisponível, a lista é consultada de novo, sem repetir o POST. A operação preserva a preferência de alertas. A fila anterior pode voltar a ser processada.

M4A #106 • Decisão do proprietário em #135 • Após exclusão definitiva de página ou projeto, não reter nenhum dado do alvo. Isso inclui histórico, evidências, alertas, derivados, caches e cópias sob controle do sistema. Não manter registros residuais de exclusão vinculáveis ao alvo. Os prazos propostos em D4 não criam exceção. Arquivamento permanece reversível. A decisão define o comportamento da funcionalidade e não autoriza apagar dados agora. A página é referenciada no retrato de processamento da evidência (014). A descoberta pode recriar um caminho e a autorização de rota é independente. As cascatas de projeto alcançam trabalhos, evidências, histórico de distribuição e tentativas. Conferir os dois vínculos da fila e instalações nulas antigas. Arquivar mantém ingestão e o bloqueio do projeto termina antes do envio. Uma futura exclusão precisa revalidar escopo, revisão e dependências na transação, incluindo instalação ativa do laboratório, reservas e resultados incertos. Exigir confirmação nova após conflito, sem repetir envio. Cobrir concorrência com restauração, coleta, descoberta, processamento, recibos tardios, isolamento e rollback integral no PG17.

M4A #108 • Cancelar e confirmar encerram a decisão de arquivo. Após conflito, obter o estado atual antes de nova ação. Atualizar uma revisão por leitura não autoriza salvar campos de um rascunho anterior. O formulário usa a revisão original e permite copiar o conteúdo antes de recarregar.

M4A #110 • O resumo classifica cada instalação usando a consulta do diagnóstico individual e o mesmo instante do PostgreSQL. Comunicação por qualquer fonte dentro da janela conta uma instalação recente. As contagens por fonte podem se sobrepor. Eventos futuros são ignorados. Histórico ausente ou totalmente expurgado fica sem dados retidos. A consulta permanece disponível após arquivamento e não gera alerta.

### #112 • Histórico dos destinos do laboratório
O modo e os destinos usam revisão independente das versões dos scripts. A gravação da nova revisão e do histórico ocorre na mesma transação. Repetições idênticas preservam a revisão e conflitos não geram registros. Sem reconstrução de estados anteriores à migração 021. A consulta privada limita a resposta às últimas 25 mudanças da instalação do laboratório e preserva leitura após arquivamento. A FK acompanha o ciclo da instalação. O histórico associado ao alvo também segue a regra de exclusão definitiva da #135.

### #114 • Saúde da fila
Uma consulta privada sem filtros agrega tarefas e alertas iniciais no mesmo instante. O mínimo elegível exclui alertas sem instalação, pausados, arquivados ou já tentados. Recibos aguardando reconciliação seguem o predicado do worker. Rejeições são acumuladas sobre dados retidos. A leitura não dispara reconciliação, envio ou diagnóstico de indisponibilidade.

### #116 • Contextos retidos
A consulta privada agrupa todas as observações ainda retidas da instalação selecionada, com ou sem vínculo a incidente. A resposta usa a fonte persistida, uma lista fechada de contextos, o estado da chave de origem, a contagem e o último recebimento UTC. Valores de contexto fora do contrato ficam em unknown. A presença de uma origem não comprova publicação. Não há coleta adicional, retorno de origem bruta nem cópia do payload.

### #118 • Kit de instalação do laboratório
O GET privado usa apenas a instalação e o projeto ativos da instância local, com a origem original correspondente. Uma leitura sem cache recupera versões, destinos e as duas revisões. Não há kit para projeto arquivado. Falha, timeout de 500 ms ou leitura ainda em andamento não devolvem blocos. Há no máximo uma consulta pendente por instância. Os trechos usam imports relativos e destinos de loopback desta execução. Ao recarregar ou salvar a configuração no painel, os dois trechos são retirados juntos. Uma cópia anterior não é revogada em outra aba ou no clipboard.

O parâmetro mode=manual nas duas rotas do laboratório mantém a verificação de página servida e omite a injeção automática. A execução dos blocos nos testes ocorre em Chromium nas duas origens locais. O servidor não recebe HTML para executar.

### #124 • Expiração do painel
O servidor revalida a sessão após gerar o relatório e informa o tempo restante. O cliente desconta o tempo da requisição e conserva o menor prazo observado na mesma sessão. Ao vencer, desmonta a árvore privada, cancela operações pendentes e devolve o foco à chave. Apenas um novo login estabelece outro prazo. A primeira consulta sem sessão é silenciosa.

### #142 • Cobertura de sessões e taxa de mitigação
O período filtra a hora de recebimento UTC das evidências ainda retidas, inclusive para incidentes abertos antes da janela. Mantemos os filtros de projeto e domínio da visão geral. Ausência de medição autorizada gera valores nulos mesmo com zero evidências. Na cobertura parcial exibimos apenas contagens qualificadas. Por cautela, a taxa só aparece com cobertura completa e pelo menos uma sessão elegível. A razão é mitigadas / elegíveis. A versão 1 não estabelece vínculo entre fontes.

### #143 • Sessões sintéticas compartilhadas
Dentro de uma janela previamente filtrada e sem replays, uma sessão vinculada conta uma vez por instalação, origem HTTP local canônica e UUID de sessão autorizado, independentemente da fonte. A instalação identifica um único projeto. A origem é obrigatória para agrupar. Cada evidência sem UUID conta separadamente mesmo se faltar a origem. Não somar sessões com evidências ou entre janelas sobrepostas. O contrato não estabelece autorização, elegibilidade nem duração. Não alimenta a API v1.

### #146 • Atribuição sintética B13
Sem medição, a categoria fica indisponível. Com medição vazia ou somente uma indicação de plataforma, o grupo “Direto ou desconhecido” recebe o motivo de sinais insuficientes. Sinais de categorias distintas recebem motivo de conflito, sem precedência presumida. Plataforma isolada não prova mídia paga. Plataformas divergentes ficam sem identificação mesmo que haja consenso sobre a categoria. Sinais repetidos não têm peso extra.

### #147 • B13.4 • Percentuais de abrangência
Uma configuração tem oito valores obrigatórios. Página e conversão têm percentuais próprios para pago, orgânico, referência e direto ou desconhecido. Cada valor varia de 0 a 100 em passos de 10. Adotamos 0 para desativar apenas aquela combinação. As porcentagens são independentes e não precisam somar 100. Medição ausente não usa a coluna de desconhecidos. A consulta devolve null nesse caso. Consultar o valor configurado não autoriza a ação.

### #149 • Persistência independente por projeto
A matriz inicial é toda zero, inclusive nos projetos existentes. Guardamos os oito valores com a linha do projeto para compartilhar arquivo, exclusão e bloqueio transacional. O controle de versão é próprio para evitar conflitos com alterações de nome. Alterações de percentuais não ativam proteção. Recarregar descarta o rascunho após aviso. Um conflito mantém o rascunho visível e bloqueado até a leitura da versão atual.

### #151 • Seleção percentual estável
Para testes determinísticos, calcular um bucket uniforme de 0–99 por hash de projeto, instalação, origem, sessão autorizada, ação e categoria. A porcentagem inclui buckets abaixo do limiar. Alterar o percentual preserva a posição do mesmo escopo e produz inclusão monotônica. Percentuais diferentes para página e conversão não compartilham amostra. Ausência de medição ou vínculo não produz seleção. Esta saída não demonstra elegibilidade, autorização nem mitigação e não aciona políticas.

## #154 • Duração da sessão local

O proprietário escolheu compartilhamento entre páginas e prazo de 24 horas. Adotamos 24 horas de inatividade por instalação e origem, inclusive entre abas do mesmo navegador. A sessão do painel privado continua independente. O UUID não identifica uma pessoa nem comprova autorização. A medição fica limitada às páginas locais controladas.

## #153 • Avaliação das políticas locais

0% desativa a ação para a categoria e exclui a sessão dos elegíveis dessa ação. A expiração é inclusiva no instante do vencimento. O prazo da página não afeta o CTA. Nesta primeira etapa os únicos destinos aceitos são / e /vendas da origem original da instância. O cadastro de outros destinos, as revisões e a aplicação no navegador seguem no escopo da #153.

## #153 • Configuração por projeto

O projeto inicia em monitoramento com as duas regras desabilitadas, sem pausa e sem destino. Na configuração local, cada destino é um caminho da origem original e precisa estar definido ao habilitar. A pausa de uma regra é independente da pausa de alertas. Alterar os percentuais preserva a revisão das regras. O histórico nesta etapa cobre apenas as regras de página e de conversão do projeto. A pausa por página individual e o cadastro de CTAs individuais continuam pendentes.

## #153 • Pausa por página

A pausa individual bloqueia ambas as ações somente no caminho correspondente do projeto. O estado persiste ao arquivar e restaurar. Retomar remove apenas o bloqueio individual, sem alterar as regras do projeto, os percentuais, a autorização, as evidências ou os alertas. A pausa não prorroga o vínculo de sessão.

## #153 • CTAs individuais do laboratório

Nesta etapa, o cadastro manual usa os links de checkout publicados pelo laboratório em / e /vendas. Os três caminhos de teste são /checkout, /checkout/basico e /checkout/premium. Destinos oficiais são caminhos na origem original. Um mesmo link numa mesma página identifica uma oferta. Links iguais em páginas diferentes são independentes. O cadastro não comprova alteração de checkout, execução ou conversão. Reconhecimento automático e outros tipos de CTA continuam no backlog.

## #153 • Reconhecimento no original

O reconhecimento inicial considera âncoras HTML com caminhos exatos do catálogo sintético. Endereços externos, parâmetros, fragmentos e elementos em templates ficam fora das contagens. A presença de base com href impede a análise. Nenhuma URL é requisitada pelo analisador. O painel distingue vínculos já salvos de links disponíveis para cadastro. Links repetidos aparecem juntos com a quantidade de ocorrências.

## #153 • Separar contagem ao vivo do catálogo

A contagem dinâmica depende da interação em cada aba. Para não confundir essa visão temporária com o HTML servido, ela não grava dados nem cria mapeamentos. A presença de base com href suspende a contagem até sua remoção. O controle existe apenas no original local.

## #153 • Prioridade do cadastro individual no diagnóstico

No diagnóstico de uma oferta, a regra de conversão do projeto controla habilitação e pausa. O destino vem exclusivamente do mapeamento da página e do link solicitado. Sem mapeamento, a conversão fica bloqueada para evitar encaminhar uma oferta ao destino de outra. A página continua independente. Os sinais normalizados e o indicador de prazo vêm do teste local. A avaliação não confirma execução, não registra mitigação e não possui rota pública.

A função pura preserva a compatibilidade com destinos gerais de conversão em / e /vendas. No leitor de ofertas individuais, apenas os três destinos de checkout do catálogo entram na avaliação.

## #153 • Selecionar uma sessão para o diagnóstico

O operador escolhe a sessão da cópia local por meio do código de teste. Assim o diagnóstico usa a mesma amostra determinística sem armazenar o UUID em claro no banco ou escolher uma visita arbitrária. O painel não grava o código em storage nem o inclui na URL. Tráfego e prazo são cenários informados pelo operador e não medições. A execução permanece sem confirmação.

## #153 • Teste manual de destinos

O painel oferece links apenas para ações elegíveis selecionadas no instante da avaliação. Cada link abre a origem original do laboratório sem referência à aba administrativa. A página usa mode=manual para evitar a injeção automática. Um teste manual não comprova execução na cópia ou mitigação.

## #153 • Modo salvo e resultado da avaliação

Conforme B11.2, habilitar as duas políticas configura proteção combinada. Prazo, pausa e percentual não reescrevem o modo salvo. A seleção indica o resultado da consulta atual e não altera o comportamento de navegação. Observação não intrusiva não é inferida das duas chaves de habilitação.

## #153 • Execução do cenário privado

O operador inicia o teste em nova aba. A navegação de página tem prioridade sobre o clique em uma oferta. O ensaio usa a configuração avaliada por até 30 segundos e não relê regras ao abrir. Nova avaliação válida substitui a anterior. O identificador aleatório não autentica o operador e não contém o código da sessão sintética. O ensaio não modifica a cópia nem registra mitigação.
Uma escrita bem-sucedida nas rotas privadas de projetos invalida todos os ensaios pendentes desta instância, inclusive avaliações em andamento. O servidor restringe os destinos à mesma lista de caminhos de loopback usada pelo painel.

## #153 • Escopo do ensaio na cópia

A execução de teste exige ação do operador no painel e não altera visitas comuns à cópia. A cópia usa os destinos locais da avaliação, sem aceitar URLs de entrada. O código de sessão, os sinais e os cookies privados não seguem para a cópia. Os identificadores temporários autorizam somente o passo emitido e continuam sujeitos à sessão administrativa vigente e ao prazo original de 30 segundos. Encerrar a sessão, reavaliar ou salvar o projeto invalida o passo seguinte. O prazo da política de página permanece um cenário informado, sem medição automática.

## #153 • Limite do ensaio de página

O briefing não define um limite numérico. Adotamos provisoriamente 1000 ms exclusivos no laboratório, separados dos 30 segundos de validade do cenário privado. A simulação de prazo vencido continua disponível. Mesmo se o operador selecionar dentro do prazo, uma chegada tardia ou uma leitura inválida do relógio cancela a ação de página. Um CTA já selecionado continua disponível. Essa medição não demonstra o instante da primeira pintura no navegador.

## #153 • Interpretação de FCP

FCP pertence ao documento carregado e pode incluir tempo de navegação anterior à resposta final. Não deve ser subtraído do relógio do servidor nem usado como prova de que uma página intermediária apareceu ou de que a navegação mitigou o incidente. Ausência de medição aparece como indisponível. O indicador não muda a seleção de políticas.

## #153 • Visita sem abrir o painel

O teste explícito é exclusivo da cópia do laboratório. Quem usa a sessão sintética vinculada pode observar o destino selecionado para a ação solicitada sem receber acesso administrativo. A categoria é declarada pelo operador. O limite de página neste fluxo mede o processamento do pedido pelo servidor. A seleção de CTA é independente. Não há alteração de links de terceiros ou execução automática em visitas comuns.
A cópia limita o formulário a 12 consultas em uma janela móvel de 60 segundos por instância. O limite não afeta a ingestão nem os ensaios privados.

## #153 • Exemplo pronto no preview

O projeto sintético criado por start.ts começa com ambas as regras habilitadas em 100% para os quatro grupos e ofertas nas duas rotas. O destino de página é /vendas e a oferta principal usa o checkout Premium. Isso vale apenas para o preview descartável. O cadastro normal preserva o monitoramento inicial. Cada reinício do preview recria o exemplo.

## #153 • Vínculo ativo em evidências retidas

O período filtra o recebimento das evidências, inclusive de incidentes abertos anteriormente. O Dashboard deduplica por projeto, instalação, origem e hash da sessão. A expiração é verificada no início da consulta, sem depender do próximo ciclo de limpeza. Após expirar, a evidência ainda retida conta como sem vínculo. A cobertura é completa quando todas as evidências têm vínculo ativo, parcial quando há mistura e indisponível quando não há sessões vinculadas. Sessões em janelas diferentes não são somáveis. A contagem não comprova visitante único, elegibilidade, execução nem mitigação. Identificadores e hashes não saem na resposta.

## #135 • Proteção contra reintrodução de dados no ensaio local

A migração 028 guarda uma única geração aleatória para o banco, sem identificar o alvo e sem manter histórico. Uma exclusão efetiva de projeto ou página altera a geração na própria transação, inclusive quando o código de uma versão anterior faz a exclusão. Arquivar, excluir zero linhas ou reverter a operação não muda o valor confirmado.

No T6, sem escritas concorrentes, a referência vem do banco de origem ainda íntegro. O banco restaurado permanece isolado até conferir a geração. A geração rejeita snapshots anteriores a qualquer exclusão, inclusive para projetos não afetados. O custo é precisar de um novo backup válido do conjunto após a exclusão. O mecanismo não cobre TRUNCATE, ações administrativas diretas, WAL, cópias físicas nem restauração com perda da origem. A rotação não constitui apagamento de um backup antigo.

Antes de habilitar exclusão definitiva fora do laboratório, Hermes e o proprietário deverão validar referência externa confiável e segregada, indisponibilidade da origem, invalidação imediata dos conjuntos antigos, expurgo efetivo e janela de recuperação. Sem referência atual comprovada, bloquear a promoção. Não decidir a geração confiável a partir do próprio backup restaurado.

## M5 • Procedência no ensaio de retorno

O formato assinado associa o domínio anticlone-lab-v1, a revisão Git esperada e o conteúdo binário do arquivo comprimido, com separadores NUL. O verificador entrega ao tar o mesmo buffer que validou. O manifesto de arquivos extraídos continua obrigatório. Repetir a compilação testa reprodutibilidade. Reinstalar a partir dos mesmos bytes testa a retomada sem aproveitar dependências ou arquivos modificados na primeira execução. A confiança de homologação exige artefatos originais e chave de verificação mantida fora deles.

## M5 • Escopo do teste de imagem

O T6 usa scratch com o Node do executor em Linux x86-64, sem baixar uma nova distribuição no build. A aplicação só recebe as dependências de execução. O PostgreSQL descartável desta imagem é independente do banco de retorno de versão e do preview. A verificação de disponibilidade retira temporariamente a leitura da fila de uma conta SQL de teste, mantendo o processo vivo. O teste não altera papéis do host nem do preview. A imagem deve parar com código zero ao receber SIGTERM.

## M5 • Recusa de inicialização do laboratório

Antes de abrir portas ou preparar dados, o processo exige leitura das colunas usadas no esquema local, uma geração de recuperação válida e os três gatilhos esperados habilitados para operações normais. A checagem usa consultas sem escrita. Atualizar apps/lab/startup.ts ao alterar esse contrato. A verificação não certifica tipos, conteúdos das funções, permissões de escrita ou ausência de mudanças posteriores. O diagnóstico durante a execução segue separado em /live e /ready.

A recriação de uma geração ausente pela 028 é exercitada apenas em base sintética recém-criada, sem projetos. Em restauração, uma geração ausente continua sendo motivo para recusar a base. Reaplicar a migração não comprova que um backup respeita as exclusões definitivas.

## M5 • Integridade do backup sintético

No T6, cada arquivo customizado do PostgreSQL 17 recebe assinatura Ed25519 com domínio específico e geração da origem. A chave efêmera e os bytes ficam em memória no processo do ensaio. Limite local de 64 MiB por arquivo. A geração é relida antes da restauração e conferida no destino. A origem permanece sem escritores concorrentes durante a operação. Não há custódia externa da chave, cifra ou garantia de recuperação independente da origem.

## M5 • Rollback durante a restauração

O T6 utiliza os mesmos bytes verificados em três operações após a exclusão sintética. Apenas restore_control dispensa transação para demonstrar a carga parcial. O destino restore_check exige transação única na falha provocada e na nova tentativa. O conflito usa o nome do índice da migração 021 e deve ser revisto caso o índice mude. O controle incompleto fica fora da aplicação até o descarte do contêiner.

O resumo SHA-256 usa definições geradas pelo mesmo PG17 com search_path fixo. A formatação de pg_get_constraintdef com pretty habilitado evita divergências de parênteses nas expressões de intervalo após o ciclo de dump e restauração. O resumo cobre índices, restrições de tabela e gatilhos explícitos com suas funções em public. Não certifica o catálogo completo, papéis ou equivalência entre versões de PostgreSQL.

## M5 • Colunas e sequências restauradas

O resumo do catálogo em PG17 usa a posição entre colunas visíveis, pois uma restauração pode compactar posições deixadas por colunas removidas. Inclui nome, tipo formatado, dimensões declaradas, collation, nulabilidade, expressão de valor padrão ou geração e modo de identidade das tabelas comuns e particionadas de public. Para sequências públicas, compara tipo, início, incremento, limites, cache, ciclo e vínculo com esquema, tabela e coluna. O valor corrente e is_called continuam na comparação separada de estado. A comparação não certifica privilégios ou definições internas de tipos personalizados.

## M5 • Diagnóstico local de leitura

Um ponto de entrada separado evita os efeitos de inicialização da API de ingestão, incluindo o expurgo de vínculos expirados. O diagnóstico não herda origens permitidas. Recusa escrita antes da análise do corpo e verifica o modo de leitura no PostgreSQL. O perfil mantém o acesso restrito ao loopback. A prontidão medida aqui não certifica processamento da fila, autorização de sites ou aptidão para homologação.

## M5 • Dependências do diagnóstico

O lock v3 do pacote verificado é a referência única. O contexto de diagnóstico recebe manifesto mínimo e instalação npm offline sem scripts, dependências de desenvolvimento ou links executáveis. O T6 confronta os caminhos, nomes e versões instalados com as dependências transitivas de Fastify e pg. Mudanças de plataforma, aliases e opcionais presentes no lock mas indisponíveis na instalação podem exigir revisão. O build usa somente o contexto separado, sem montagem gravável em /app.

O resumo SHA-256 confirma os caminhos e bytes de /app entre a preparação e a imagem. Permissões, proprietário, Node, bibliotecas do sistema e procedência externa ficam fora desse resumo. O teste continua local e não assina a imagem.

## M5 • Diagnóstico independente do pacote de laboratório

O script compila só a entrada pública de diagnóstico do HEAD e inclui os módulos de execução resolvidos pelo lock v3. Fixar a mesma plataforma, versões de Node e npm e revisão para comparar os bytes. O T6 separa perfis por domínio da assinatura Ed25519 e gera duas chaves efêmeras. O manifesto do pacote acompanha os arquivos até a preparação do contexto de imagem. A conferência do contexto exclui o lock, usado apenas para verificar as dependências. A confiança das chaves continua restrita ao ensaio.

## M5 #192 • Retorno do diagnóstico
N−1 usa o primeiro pai da última alteração da entrada de diagnóstico na linha principal. O T6 exige arquivos JavaScript distintos e autentica cada pacote antes da extração. N exige a geração UUID v4 produzida por gen_random_uuid(). A identidade de recuperação do banco restaurado permanece intacta. O resumo cobre dados e sequências públicas em banco sintético sem escritores concorrentes. A estrutura tem verificação separada.

## M5 #193 • Escrita efetiva
A partida e a prontidão do diagnóstico exigem transação somente leitura e recusam CREATE no esquema public, INSERT ou UPDATE inclusive por coluna, DELETE ou TRUNCATE em tabelas e USAGE ou UPDATE em sequências públicas. O teste considera privilégios herdados em uso. Esse limite não audita funções privilegiadas, outros esquemas ou permissões alcançáveis apenas por troca de papel.


## M5 #194 • Leitura mínima do diagnóstico
O usuário de diagnóstico recebe SELECT apenas nas colunas usadas pelos checks de prontidão. Payloads de observação e tokens de lease permanecem inacessíveis.
O diagnóstico exige SELECT por coluna nas três relações previstas e recusa SELECT de tabela, coluna adicional ou sequência no esquema public. Essa verificação cobre privilégios efetivos da sessão e não inspeciona funções privilegiadas ou outros esquemas.

## M5 #195 • Resíduos de sessão
O ensaio procura os dois hashes sintéticos do projeto excluído mesmo quando o registro perdeu os identificadores originais. Os controles usam uma função temporária e transações revertidas. Essa prova se limita às tabelas públicas da restauração sintética. A eliminação física de cópias externas segue pendente.

## M5 #196 • Atualidade do backup
Uma assinatura válida comprova integridade. Para detectar exclusões posteriores, o T6 consulta a geração na origem antes de criar e restaurar. A perda de acesso bloqueia o procedimento. Recuperar sem origem exige uma referência independente, confiável e atualizada a cada exclusão. O ensaio não garante exclusão concorrente durante o replay.

## M5 #197 • Referência sintética separada
O T6 publica a geração observada em uma base separada no mesmo cluster sem escritores concorrentes. A chave Ed25519 efêmera da referência é distinta da chave do backup. Cada consulta gera novo desafio de 32 bytes. A resposta assinada vincula geração e desafio. O destino só é criado se a referência concordar com a geração esperada. O ensaio mantém a origem indisponível durante a operação e revalida o destino. Mesma máquina, processo e cluster limitam a independência. Reverter referência e backup juntos, sincronizar exclusões concorrentes e proteger a chave persistente continuam pendentes.

## M5 #198 • Estado anterior autenticado
O T6 reexporta em memória a base sintética anterior às exclusões antes de corromper sua geração no controle negativo. A nova assinatura é válida para a geração anterior. Com a origem indisponível, o mesmo fluxo deve recusar o par antigo diante da referência atual e confirmar que o destino ainda não existe. O ensaio usa outra exportação do mesmo estado e não preserva o arquivo original.

## M5 #199 • Última conferência da geração
Após verificar o conteúdo, consultar novamente a referência assinada. Qualquer erro durante a validação do destino criado bloqueia novas conexões. O T6 exige ausência de sessões de cliente. A exclusão ocorre na réplica descartável após o replay. A consulta final não é atômica com uma futura liberação operacional.

## M5 #200 • Cliente sintético
A prova cria uma única sessão descartável e condiciona seu encerramento ao PID, nome aleatório por execução, banco, tipo, usuário e estado de espera. O bloqueio do banco antecede o encerramento. Uma sessão alheia faz falhar a conferência final. O procedimento não autoriza encerrar clientes de outros ambientes.

## M5 #201 • Retomada após perda da referência
O T6 interrompe conexões à referência na conferência final. Restabelecer esse acesso não libera o destino recusado. A tentativa seguinte usa outro banco no mesmo cluster sintético. O banco recusado permanece bloqueado até o descarte do contêiner. Essa quarentena de teste não constitui política de retenção externa.

## M5 #202 • Repetição de prova
Na última conferência a geração pode permanecer a mesma. Uma assinatura válida para outro desafio deve bloquear o destino. O ensaio exige desafios distintos e geração constante. A autoridade sintética continua no mesmo cluster e a chave no processo de teste.

## M5 #203 • Instância da referência
O T6 cria um segundo PG17 descartável com senha própria, sem rede e sem portas publicadas. O processo compara identificadores de sistema e verifica o perfil antes de gravar somente a geração. O coordenador e o host ainda são compartilhados, e a chave de assinatura é efêmera.

## M5 #204 • Papéis da referência
Leitor consulta a geração. Publicador pode atualizar apenas generation. Administração prepara a fixture. A conexão local por socket no cluster sem rede testa privilégios SQL. Host, coordenador e chave efêmera continuam compartilhados no laboratório. A autenticação externa e a independência operacional permanecem pendentes.

## M5 #205 • Escrita condicional
No T6 o publicador só atualiza a referência se a base observada ainda coincidir. Dois clientes disputam a mesma transição. O leitor confirma o estado independente do retorno da escrita. A proteção depende do comando usado pelo publicador e não impede abuso de sua permissão SQL direta.

## M5 #206 • Confirmação descartada
No cenário de exclusão sintética o cliente descarta a resposta após o commit. Repetir a mesma transição não pode escrever de novo. Exigir leitura da geração da exclusão antes e depois da chegada de uma publicação antiga. A prova não cobre queda durante o commit nem substitui uma autoridade independente.

## M5 #207 • Encerramento antes do commit
O retorno do UPDATE é provisório até o commit. Encerrar o psql por fim da entrada com a transação aberta, verificar o XID abortado e confirmar a base anterior por outra conexão. O caso complementa #206 e não cobre uma queda durante o próprio commit.

## M5 #208 • Perda da permissão de leitura
Somente no cluster sintético, retirar SELECT(generation) na conferência final e restaurar a concessão em finally. A leitura precisa falhar sem recorrer à conta administrativa. Mesmo após recuperar a permissão, o destino recusado permanece em quarentena.

## M5 #209 • Reinício da referência
O T6 reinicia somente o contêiner descartável da referência PG17 sem rede, após conferir rótulo, identidade e geração. O ensaio cobre reinício controlado no mesmo armazenamento. Não demonstra recuperação após perda de disco, queda abrupta ou indisponibilidade do host.

## M5 #210 • Recuperação após exclusão
Usar o backup da réplica sintética após exclusão da página. Bloquear conexões à réplica antes de reiniciar o PG17 da referência. Revalidar a geração com desafios novos. Restaurar apenas o arquivo atual em banco separado, conferir dados, sequências e vínculos e bloquear o destino ao terminar. O arquivo anterior existe somente em memória como controle negativo. Chaves, processo coordenador e armazenamento continuam locais.

## M5 #211 • Queda durante gravação
Interromper somente o contêiner PG17 descartável da referência T6 sem rede. O publicador mantém a transação aberta após atualizar a linha. Exigir o mesmo XID ainda em espera antes da interrupção. Confirmar aborto, mesma geração, identidade e permissões após recuperação. O disco permanece montado e a prova não cobre perda do host.

## M5 #212 • Durabilidade da geração de exclusão
Conferir a versão da linha da referência por xmin antes e depois da queda durante a próxima gravação. Somente no PG17 recém-criado do teste, antes de qualquer volta do contador de transações. O leitor independente confere a geração e o ensaio de restauração valida o conteúdo.

## M4B #213 • Identidade no expurgo
Limpar o vínculo de uma observação quando instalação, origem do payload e hash coincidirem com o vínculo vencido. Para registros antigos sem origem utilizável (ausente, nula ou vazia), manter a remoção por instalação e hash. A origem é obrigatória para vincular sessões. A limpeza não exclui a evidência nem usa o hash como identificador de pessoa.

## #216A • Contrato puro de tentativa e prova local

A decisão de elegibilidade é um snapshot separado do percentual e da seleção. Inelegível pode ter 100% configurado sem iniciar ação; elegibilidade com 0% permanece não selecionada. Seleção exige elegibilidade e percentual conhecido maior que zero; 100% elegível exige seleção determinística. Percentual nulo sempre significa não selecionado e não determina elegibilidade. Eventos de página/CTA registram tentativa; `pageDeadline` cancela uma página selecionada antes da navegação e não se aplica a CTA. HTTP 303 isolado não confirma chegada. Só a resposta final do destino controlado, com origem e caminho esperados, distingue chegada HTTP 200 de falha HTTP 503. Incerteza pode preceder a prova final; divergência de identidade/revisões, replays contraditórios e eventos após prazo são recusados. O estado `arrived` significa somente chegada observada: não define mitigação nem taxa. O contrato ainda não persiste dados nem autoriza visitas comuns.

## M4B #214 • Atividade de sessão
Somente uma observação inédita conta como nova atividade para o prazo de 24 horas. Na repetição idêntica com sessão, reverter a atualização provisória e devolver 202. Conflitos continuam em 409. O rollback também desfaz a limpeza oportunista daquela transação. A rotina periódica de expurgo permanece ativa e a consulta do painel ignora vínculos vencidos.

## #216B • Identidade e validade da prova

O identificador de tentativa é único e representa uma única decisão imutável. Uma repetição exige igualdade de todos os campos e do evento já gravado. O primeiro terminal confirmado pela transação prevalece. Mudanças nas revisões impedem um novo início. Após o início, a reconciliação usa o destino e as revisões originais enquanto o projeto e a página seguem ativos e o vínculo e o prazo da decisão permanecem válidos. Reenviar um evento não renova o prazo.

A origem do sinal é responsabilidade do laboratório. Em #216C, o servidor deve construir a decisão e emitir a prova no destino controlado. Nunca encaminhar ao repositório uma decisão ou uma resposta declarada pelo navegador. A 029 exige um hash aleatório único por projeto, instalação e origem. Uma colisão prévia nesse mesmo escopo interrompe a migração sem escolher um vínculo arbitrário. Cada tentativa mantém seu próprio vencimento, inclusive quando uma nova observação renova o vínculo. A próxima limpeza remove a tentativa vencida e seus eventos. A remoção do vínculo também apaga todas as tentativas restantes. A validade é verificada mesmo antes da limpeza periódica.

## M4C #216C • Limites da visita comum

A visita usa exclusivamente sinais sintéticos da instância. O padrão é uma lista vazia, classificada como desconhecido e sujeita à célula própria de percentual. A ausência de medição (`null`) bloqueia a seleção. Nenhum parâmetro de URL, identificador de campanha, origem fornecida no corpo ou campo de resultado participa da avaliação. O laboratório exige evidência anterior e não espera a fila da própria visita para iniciar a ação. O ensaio explícito permanece independente.

As ações não chamam atualização de sessão. Observações inéditas e atividade normal das fontes continuam seguindo #214. Os navegadores compartilham cookies por host entre portas, por isso o recibo é efêmero, opaco, próprio da instância e só vale no destino esperado. Ambiguidade não confirma chegada. O controle de clique combina eventos confiáveis do navegador e metadados HTTP no ambiente sintético autorizado. Ele não constitui atestado criptográfico de ação humana por um cliente HTTP arbitrário. Não há uso fora do laboratório.

A execução de uma página ou CTA depende do snapshot de #216B, incluindo ofertas da rota. O limite de página continua sendo verificado depois da espera pelas revisões para evitar uma saída tardia. Não há cálculo de taxa ou interpretação de chegada como mitigação.

Abas do mesmo perfil compartilham cookies do host, inclusive em portas diferentes. Mais de um recibo pendente compatível no mesmo GET torna a atribuição ambígua. O laboratório invalida todos os candidatos, tenta registrar incerteza e recusa confirmação mesmo em reenvio posterior com um único desses recibos. Um recibo isolado permite correlacionar a requisição HTTP ao destino esperado, mas não identifica a aba nem comprova renderização ou compra. Perda de cookie, encerramento ou falha de banco podem deixar uma tentativa sem confirmação.

## #216E • Chegadas confirmadas
Contar uma chegada por tentativa elegível e selecionada com resposta de destino 200, separando página e CTA. O instante de referência é occurred_at do destino em UTC. Vencimento da tentativa ou do vínculo retira a prova do total mesmo antes do expurgo. Zero indica ausência de prova vigente no recorte. Chegada não define compra nem mitigação.

## M5 · Contrato de gatilhos
Validar no startup o vínculo com as funções qualificadas, evento, granularidade e nomes de transição exigidos em 001/028. Rejeitar condições e argumentos adicionais. A identidade da função não verifica seu corpo. A comparação estrutural da restauração continua necessária.

## OfflineM5 · Controle de estrutura no ensaio T6
O ensaio calcula a referência estrutural em memória na origem sintética sem escritas. Compara o destino após a restauração e novamente no limite de liberação offline, antes da última prova de geração. Uma divergência exige bloquear conexões e manter o destino isolado. A comparação não cobre DDL privilegiado concorrente após a última consulta nem substitui uma referência durável autenticada para homologação.

## ImediatoM5 · Momento do enfileiramento
Exigir os gatilhos comuns das migrações 001 e 028. Uma restrição adiável poderia postergar o enfileiramento até o commit. Mesmo uma restrição não adiável diverge da definição instalada. A checagem é de leitura e não altera o banco.

## M4B · Tráfego avaliado
traffic filtra por existência de avaliação sintética retida na sessão vinculada à evidência HTTP da ocorrência. Exigir mesma instalação, origem, página compatível e caminho. Recebimento até a avaliação e avaliação entre abertura inclusiva e fechamento exclusivo. Vale até o primeiro vencimento da tentativa ou vínculo. Categorias podem se sobrepor. Ausência de avaliação não corresponde a unknown nem unavailable. Não inferir causa, seleção, execução, chegada ou mitigação.

### Sessões no detalhe
Dentro do projeto e da ocorrência, contar uma vez cada combinação de instalação, origem e hash com vínculo vigente no instante da consulta. Vínculos ausentes ou vencidos contam como evidências sem vínculo. O total pode mudar após expiração ou expurgo. Não somar sessões de ocorrências diferentes para inferir visitantes.

### B15.3 · Prioridade dos números
O proprietário aceita níveis de relevância como recurso secundário. A prioridade é mostrar os números e verificar as funções essenciais. Não há limites numéricos aprovados. Na Central, aplicar a mesma contagem do detalhe por ocorrência e indicar cobertura parcial ou indisponível.

### M4B B14 · Estimativa comercial no laboratório
Usar as chegadas de CTA de #216E como base da projeção. Cada tentativa confirmada conta uma vez, inclusive quando a mesma sessão tem mais de uma tentativa. Não atribuir compra ou mitigação. Aplicar os parâmetros atuais do próprio projeto também ao consultar períodos anteriores. Multiplicar chegadas por taxa em pontos-base e ticket em centavos. Somar os produtos antes de dividir por 10.000, arredondando meio centavo para cima. Enviar centavos inteiros como texto. As vendas estimadas admitem quatro casas decimais.
Projetos sem qualquer um dos dois parâmetros ficam fora da projeção. Mostrar quantas chegadas entraram e sinalizar totais parciais. Sem chegada, retornar zero se houver projeto configurado no escopo, caso contrário deixar o valor indisponível. Zero informado é válido. O total por categoria de tráfego segue a mesma regra de arredondamento, sem inventar plataforma.

### M4B #153 · Sessões por ação
A visão geral privada agrupa por projeto, instalação, origem, hash vigente e ação. O período UTC de actionSessions considera a avaliação. Cada sessão entra uma vez por etapa observada, ainda que tenha várias avaliações ou ofertas. Visitas sem avaliação ficam fora. Página e conversão podem compartilhar sessões. A tentativa exige navegação ou clique. Redirecionamento exige o evento 303 e chegada exige resposta de destino 200, sem deduzir um evento do outro. As provas e vínculos devem estar vigentes. Já arrivals e B14 continuam usando a data da chegada por tentativa. Não calcular mitigação nem somar as colunas para estimar visitantes.

### M5 B9 · Aliases de instalação
Seguir o formato do briefing com arquivos app.<identificador>.js e events.<identificador>.js e carregamento async. O identificador conserva o UUID completo da instalação e acrescenta um dígito para fonte, versão e destino. Os módulos usam chunk.<identificador>.js. Esses nomes identificam a configuração, sem representar um hash do conteúdo. A revisão atual serve somente as duas origens locais autorizadas. Manter nomes e configurações internas na administração e preservar os contratos anteriores de módulos.

### M5 B9 · Bloco completo e caminho de eventos
Os novos scripts usam /events. O caminho anterior continua no mesmo handler, com o mesmo limite por IP e deduplicação, para arquivos já instalados. A versão imutável 1.0.0 mantém seu caminho de origem. O bloco copiado inclui o domínio do destino selecionado no src, que entrega também o módulo correspondente. CORS permite os GET necessários apenas nas origens locais configuradas. A administração apresenta um bloco pronto por fonte, sem campo separado de URL de envio.

### M5 B9 · Redução dos identificadores
A pedido do proprietário, a forma curta de doze hexadecimais substitui o UUID completo nos nomes públicos. Derivar SHA-256 de instalação, fonte, versão e destino e truncar a doze caracteres. O valor identifica uma configuração e não é segredo ou autorização. Uma colisão local entre chunks impede o registro das rotas no Fastify. A escolha atende ao conjunto local pequeno. Não afirmar unicidade matemática.
