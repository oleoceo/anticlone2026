# AntiClone Personal

A primeira entrega implementa a ingestão de observações. Leia STATUS.md para o escopo atual e ARCHITECTURE.md para o destino arquitetural.

## Verificação local
Com Node 24, npm, Docker, Bash e OpenSSL disponíveis, execute na raiz:

```sh
npm ci
npx playwright install chromium --only-shell
bash scripts/check.sh
```

O script usa contêineres descartáveis com PostgreSQL 17, valida a reaplicação das migrações e executa testes em bancos isolados. Também verifica a integridade dos backups, a restauração de dados sintéticos e o funcionamento dos pacotes gerados. Ao final, o script encerra os contêineres de teste. Caso faltem bibliotecas nativas do Chromium, use a CI em Linux.

## Serviço local
Use um banco de desenvolvimento dedicado. Configure DATABASE_URL no ambiente, sem registrar o valor. Aplique db/001.sql com psql no banco selecionado, execute npm run build e npm start. O servidor escuta em 127.0.0.1 porta 4310. GET /live verifica o processo e GET /ready consulta o esquema. POST /v1/observations exige instalação cadastrada. O teste tests/ingestion.test.ts exemplifica provisionamento sintético, repetição e envio via navegador. Não exponha este serviço de desenvolvimento à internet.

## Laboratório M3
Após npm ci, use `npm run preview:start` e aguarde a mensagem Laboratório. Abra [original](http://127.0.0.1:4330) e [cópia](http://127.0.0.1:4331). Cada carregamento inicia as duas fontes salvo seleção de apenas uma. Confira os totais atualizados a cada dois segundos. O checkout é uma página sintética. A API usa 4310 e o SMTP escuta somente em loopback com porta aleatória. Encerre com Ctrl+C. Os dados do laboratório são descartados ao parar. No WSL2 com Python 3.9+ e pidfd, use `npm run preview:stop` ou `npm run preview:update` em outro terminal. A atualização compila antes de substituir o laboratório e reinicia os contadores.

A classificação depende de duas origens previamente provisionadas no mesmo processo, diferenciadas pela porta. O servidor verifica que já serviu a página e compara Origin com o evento. Isso não autentica um cliente nem confirma uma publicação na internet. Sem acesso a sites externos ou envio a destinatários reais. Em caso de interrupção após tentativa SMTP, um recibo na caixa local permite reconciliar o alerta. Sem recibo, a tentativa fica pendente de análise.

O diagnóstico local compara a última versão, horários e contagens de cada fonte na página atual. Os dez incidentes mais recentes da instalação exibem apenas as evidências associadas e o estado do alerta. Após expurgo, um incidente pode ter zero evidências. Os aliases JS apontam para v1.1.0. Os arquivos fixos de v1.0.0 continuam disponíveis com verificação SHA-256 no build. Versões inexistentes retornam 404. O teste de reinício substitui o consumidor e as conexões mantendo o banco. Reiniciar o laboratório inteiro cria outro banco descartável.

## Diagnóstico autenticado do laboratório
Acesse http://localhost:4340 no navegador local. Use a chave temporária de desenvolvimento em `.local/admin.key` (somente leitura e escrita pelo proprietário). Ela muda a cada reinício e é removida no encerramento normal. A sessão em memória expira em 30 minutos e pode ser revogada com Sair. O nome localhost é obrigatório. O relatório usa os mesmos dados sintéticos de diagnóstico visíveis nos portais de teste. Este acesso local não substitui a futura autenticação de produção com MFA e túnel SSH.

## Meus projetos
No painel local, abra **Meus projetos → Novo projeto**. Informe o nome (1 a 80 caracteres após aparar espaços) e uma origem local como `127.0.0.1:4400`. O formulário aceita o prefixo `http://` e uma barra final opcionais. A API exige a origem canônica sem barra. A descrição é opcional e aceita até 500 caracteres de texto simples. A porta deve estar entre 1 e 65535, exceto 80. A gravação não faz requisições ao endereço nem instala scripts.

Cada cadastro recebe um UUID, mesmo se nome e origem coincidirem. Selecione o projeto para consultar suas instalações e o total de observações Runtime e Legacy. As contagens representam registros, não visitantes. O projeto inicial tem a instalação do laboratório. **Diagnóstico da cópia** continua vinculado ao laboratório inicial. Projetos persistem entre sessões do painel enquanto o banco descartável estiver ativo.

### Atividade do projeto
Selecione um projeto e use **Ver incidentes** para consultar as 50 ocorrências mais recentes. Cada detalhe traz até 50 evidências ordenadas por recebimento e os totais de todos os vínculos ainda preservados. Após o expurgo das observações, o incidente e o estado do alerta permanecem consultáveis.

**Consultar resumo** conta observações pelo horário de recebimento, novos incidentes pela abertura e alertas iniciais entregues pela confirmação SMTP. Cada métrica usa seu próprio horário. Um alerta entregue hoje pode corresponder a um incidente anterior. Os períodos rápidos usam janelas móveis de 7, 30 ou 90 dias. Datas personalizadas incluem o dia final inteiro em UTC. A seleção de período não altera a lista de incidentes.

### Instalações locais
Abra **Meus projetos**, selecione um projeto e escolha **Nova instalação**. O nome é opcional. O servidor gera o UUID. O reenvio da mesma solicitação reutiliza o identificador no mesmo projeto e retorna conflito se o nome mudou. Uma nova abertura do formulário inicia outra solicitação. O cadastro exige a mesma origem canônica dos projetos, com porta explícita diferente de 80.

**Verificar recebimentos** consulta o PostgreSQL e atualiza as contagens e a última observação de cada fonte, com horário de recepção UTC. Sem registro significa ausência de observações preservadas. O laboratório inicial continua sendo a única instalação conectada às páginas de demonstração. Novos cadastros não instalam JS nem habilitam ingestão em outras páginas.

### Verificar endpoints
No painel autenticado, abra **Configurações → Diagnóstico da cópia → Verificar endpoints**. O servidor consulta os aliases e as rotas versionadas do Bootstrap e do Legacy em 127.0.0.1 nas portas 4330 e 4331. Expanda cada origem para conferir endereços e SHA-256. O resultado reflete o instante da consulta.

Uma rota disponível responde HTTP 200 com 1 byte a 1 MiB em até dois segundos. Redirecionamentos não são seguidos. O painel compara os quatro arquivos atuais de cada componente entre si. Para conferir integridade, compara também cada alias e as versões 1.0.0 e 1.1.0 das duas origens com os hashes SHA-256 em `dist/browser/integrity.json`. A compilação substitui o manifesto atomicamente. Arquivos iguais entre servidores podem divergir do build. O manifesto local não é uma assinatura digital. Nenhum script recebido é executado pela verificação. As rotas são fixas e o painel não altera aliases. O diagnóstico exige sessão e CSRF e tem limite de dez requisições por minuto por IP.

### Histórico de alertas do laboratório

No painel privado, abra um projeto e selecione **Ver alertas**. A lista mostra até 50 alertas iniciais, do mais recente ao mais antigo, com o ID do incidente e os horários em UTC. **Atualizar alertas** consulta novamente o servidor. Se a conexão falhar, a última consulta permanece visível. “Sem confirmação” indica uma tentativa sem entrega registrada. “Entregue localmente” indica aceite pelo SMTP do laboratório. A consulta não reenvia mensagens.

O e-mail inicial de cópia detectada contém o nome do projeto, o endereço original, o host identificado, a primeira observação em UTC e o ID do incidente. O horário corresponde ao menor horário válido informado pelas evidências disponíveis no envio. Sem horário válido, a mensagem exibe “indisponível”. Eventos posteriores não geram uma segunda mensagem para o mesmo incidente.

### Teste de entrega local

Entre no painel privado e abra **Configurações → Notificações locais → Enviar teste**. O horário UTC aparece quando o coletor SMTP local confirma a mensagem. O destinatário sintético é fixo. A confirmação vale para essa tentativa e não atesta entrega externa. Até três solicitações autenticadas por minuto por IP. Testes não entram no histórico de alertas, nos contadores ou na fila de incidentes.

### Visão geral

Ao entrar, a página **Meus projetos** consulta todos os projetos e os últimos sete dias. Escolha um projeto ou um intervalo de 7, 30 ou 90 dias e selecione **Atualizar visão geral**. O intervalo filtra as aberturas e a lista de até cinco incidentes recentes. O total ativo inclui incidentes ainda abertos de qualquer data. **Abrir projeto** leva aos detalhes do projeto correspondente. Projetos cadastrados incluem aqueles sem instalação.

### Cobertura das instalações

A visão geral agrupa as instalações do projeto selecionado ou de todos os projetos. **Completa** indica registros de Runtime e Legacy na mesma instalação. **Parcial** indica apenas uma das fontes. **Não verificada** indica ausência de registros preservados. Abra o projeto para conferir os horários de cada instalação e use **Verificar recebimentos** para atualizar o diagnóstico.

Os horários UTC correspondem aos últimos recebimentos no servidor. Na visão geral, as duas datas podem vir de instalações diferentes. O filtro de período vale para as aberturas de incidentes. A cobertura pode mudar após expurgo e não comprova disponibilidade atual.

### Editar projeto

Selecione **Editar projeto** para ajustar nome, descrição, ticket médio em reais e taxa de conversão em porcentagem. Use vírgula ou ponto decimal, sem separador de milhar, com até duas casas. O ticket aceita de 0 a 9999999,99 e a taxa de 0 a 100%. Um campo comercial vazio remove o valor ao salvar. Zero permanece cadastrado. Esses parâmetros ainda não geram projeções de receita.

A origem, o ID, as instalações e o histórico são preservados. Se outra aba salvar primeiro, copie o rascunho antes de usar **Descartar rascunho e recarregar**. A API privada exige a revisão atual e responde com 409 em caso de conflito.

Aplique a migração 007 antes de atualizar a aplicação. Os scripts de preview e testes já incluem essa etapa.

### Encontrar um projeto

Em **Meus projetos**, busque por nome, UUID ou origem. A busca ignora acentos e diferenças entre maiúsculas e minúsculas. O filtro **Cobertura do projeto** usa todas as instalações cadastradas. A cobertura é completa quando cada instalação tem registros das duas fontes, parcial quando existem sinais e falta pelo menos uma fonte, e sem sinais quando nenhuma instalação comunicou nos registros preservados. Projetos sem instalações têm filtro próprio. Ao retornar dos detalhes, a lista consulta o servidor e mantém os filtros. **Limpar filtros** restaura a relação completa.

### Pausa de alertas locais

Em **Editar projeto**, marque **Pausar alertas locais** e salve. Desmarque e salve para reativar. A pausa afeta os alertas automáticos daquele projeto. O teste manual do coletor continua disponível. A ingestão e o registro de incidentes continuam.

- **Fila pausada** indica que o alerta aguardava envio antes da pausa. A fila volta a andar quando os alertas são reativados.
- **Pausado na abertura** indica que o incidente foi aberto enquanto os alertas estavam pausados. Ele não gera alerta retroativo, mesmo se receber novas evidências.
- Tentativas reservadas antes da pausa podem terminar. Tentativas sem confirmação continuam sujeitas a reconciliação.

A migração 008 deve preceder a atualização do worker e do painel. Ela mantém os alertas ativos por padrão nos projetos existentes.

### Arquivar e restaurar

Em um projeto, selecione **Arquivar projeto** e confirme. Salve os rascunhos antes de confirmar. O projeto sai da visão geral e da lista padrão. A coleta e o histórico permanecem disponíveis, enquanto edições, novas instalações e alertas automáticos ficam suspensos. Envios já reservados podem terminar. Incidentes abertos durante o arquivamento não geram alerta retroativo.

Em **Meus projetos**, escolha **Situação do projeto → Arquivados** para consultar o histórico ou restaurar. A restauração mantém o ID e recupera a preferência de alertas anterior. Se ativos, alertas pendentes anteriores ao arquivamento voltam à fila de envio. Aplique a migração 009 antes de atualizar a aplicação.

### Catálogo de páginas originais

Em um projeto local, selecione **Ver páginas** e informe um caminho como `/`, `/vendas` ou `/oferta/obrigado`. O cadastro é manual e não acessa a URL. O mesmo caminho no mesmo projeto conserva o UUID. A caixa e a barra final são significativas. O servidor normaliza Unicode em NFC. Não inclua query, fragmento, domínio, credenciais ou dados pessoais.

O catálogo permanece disponível para leitura após o arquivamento. O cadastro não comprova execução. A atribuição histórica de observações a páginas segue pendente. Aplique a migração 010 no PostgreSQL 17 UTF-8 antes do painel.

### Caminhos sintéticos em evidências

Abra a [página de vendas da cópia local](http://127.0.0.1:4331/vendas) e consulte o incidente no painel. O laboratório aceita apenas `/` e `/vendas` como caminhos informados, após servir a rota na origem correspondente. Cada evidência mantém sua própria fonte. Os horários, a origem e o caminho não identificam visitantes.

As instalações anteriores de três argumentos omitem o caminho. O laboratório atualizado habilita a extensão com um quarto argumento booleano. Atualize a API antes de habilitá-lo. Eventos sem caminho continuam válidos. A cópia não cria novas páginas no catálogo.

### Descoberta no laboratório

Aplique também a migração 011. Abra [a página de vendas original](http://127.0.0.1:4330/vendas) e atualize **Ver páginas** no projeto Laboratório AntiClone. O painel mostra a primeira e a última resposta registrada para cada rota. O horário é capturado após a resposta HTTP, antes de aguardar o banco. Se a gravação falhar, uma nova abertura permite registrar a próxima resposta. Uma página cadastrada manualmente conserva seu ID ao ser servida.

### Comparação com o catálogo

Nos detalhes de um incidente, cada evidência recente indica se o caminho coincide com uma página do projeto. O painel distingue cadastro manual, página servida pelo original, caminho fora do catálogo e evidência sem caminho. Abra os detalhes novamente para consultar o catálogo atualizado. Essa comparação é feita na leitura. Não altera o histórico nem prova igualdade de conteúdo.

Em **Caminhos do incidente**, os totais por fonte incluem todas as evidências retidas. Uma rota pode aparecer no resumo mesmo que nenhuma das últimas 50 evidências a mencione. As instalações antigas sem caminho entram no grupo de caminho não informado ou inválido. O expurgo reduz esses totais.

Em **Ver páginas**, pesquise pelo caminho, URL original ou UUID, inclusive no arquivo. Combine a pesquisa com **Cadastro manual** para ver páginas ainda sem resposta registrada ou **Resposta do original** para ver as já servidas pelo laboratório. A busca ignora diferenças entre maiúsculas e minúsculas. A correspondência nos incidentes continua exata. Atualizar a lista preserva os filtros do projeto aberto.

### Nome de página

Aplique a migração 012 antes de iniciar o painel. Na lista de páginas, selecione **Editar nome**. O nome é opcional, permite até 80 caracteres e participa da pesquisa. Salvar em branco remove o nome. O caminho, o UUID e as datas de descoberta permanecem os mesmos.

Se outra sessão alterar a página, selecione **Atualizar páginas** para comparar o nome atual com o rascunho. **Cancelar edição de nome** conserva a versão do servidor. Para aplicar sua versão, selecione **Manter meu rascunho** e depois **Salvar nome**. Projetos arquivados permanecem disponíveis para consulta.

### Arquivar uma página

A migração 013 habilita **Arquivar página** e **Restaurar página**. As duas ações pedem confirmação. O filtro **Arquivadas** mostra as páginas nesse estado. A lista completa continua incluindo o arquivo. Arquivar suspende a edição da página e a atualização das datas de descoberta, preservando nome, caminho e evidências. A coleta de incidentes continua. Para restaurar uma página de um projeto arquivado, restaure o projeto primeiro.

### Histórico do catálogo

A partir da migração 014 e da atualização do worker, cada nova evidência com rota válida informa se o projeto já tinha aquela página no processamento. O painel distingue página manual, original servido, arquivo e caminho sem correspondência. O horário corresponde ao processamento da evidência. Não é a hora da visita. O registro histórico expira junto com a evidência. O cadastro posterior só altera a seção **Catálogo atual**.

### Autorizar uma origem adicional

Após aplicar a migração 015, abra **Ver origens** no projeto do laboratório. Cadastre `http://127.0.0.1:4331` para autorizar todas as rotas da cópia controlada. A regra usa a origem exata, incluindo a porta. O endereço principal permanece fixo. Não há abertura de portas, acesso à URL nem ampliação do conjunto de servidores do laboratório. A lista exibe até 25 entradas por vez.

A regra é consultada quando o worker processa o evento. Enquanto a autorização estiver ativa, as observações continuam chegando sem criar evidências de cópia, incidentes ou alertas novos daquela origem. O histórico e alertas já enfileirados permanecem. Use **Revogar origem** e confirme para retomar a detecção nos próximos processamentos. Eventos já processados não são reclassificados. A descoberta de páginas continua exclusiva do servidor original.

### Autorizar só um caminho

Após a migração 016, selecione **Somente /vendas** ou **Somente /** em **Escopo da autorização**. A regra vale apenas para aquela combinação de origem e caminho. Um evento sem caminho não recebe essa permissão. As regras são independentes e cumulativas. Se a origem inteira também estiver autorizada, remover uma permissão específica não restringe a origem inteira. Para permitir apenas uma rota, cadastre a rota e revogue a autorização ampla.

### Atividade de uma instalação

Em **Instalações do projeto**, escolha a última hora, 24 horas ou sete dias e selecione **Consultar atividade**. O padrão é 24 horas. O banco compara os últimos recebimentos de Runtime e Legacy ao horário da consulta em UTC, incluindo o instante exato do início da janela. Uma fonte recente basta para indicar comunicação. Se todas as fontes observadas ficaram fora da janela, a instalação aparece como inativa nesse período. Sem registros retidos, o estado é desconhecido. O resultado é uma consulta pontual, independente da cobertura histórica e sem disparo de alertas.

### Escolher versões no laboratório

Depois de aplicar a migração 017, abra a instalação conectada em **Laboratório AntiClone → Ver versões**. Selecione o alias atual ou uma versão fixa para Bootstrap e Legacy. **Salvar versões** afeta os próximos carregamentos do original e da cópia local. Não altera os arquivos publicados. Para desfazer, selecione **Alias atual** nos dois componentes e salve.

A versão 1.0.0 não informa o caminho. As observações dessa versão não recebem autorização específica por rota. Se outra sessão salvar antes, recarregue as versões para consultar a revisão atual. Se o banco não responder em 500 ms durante a abertura da página, o laboratório usa a última configuração lida ou os aliases quando não há uma leitura anterior. O preview usa banco descartável e volta aos padrões ao reiniciar.

### Comparar versões recebidas

Selecione **Ver versões → Comparar versões recebidas**. O painel lê a configuração salva e o último evento de cada fonte na mesma consulta. O alias usa a versão atual do build. A comparação preserva escolhas ainda não salvas. Um evento antigo pode continuar visível após uma mudança de configuração. Recarregue a página controlada e consulte novamente para conferir o próximo recebimento.
Os relatórios exibem apenas versões numéricas válidas com até 32 caracteres. Rótulos de pré-lançamento e metadados são omitidos. A versão informada pelo navegador não comprova a integridade do arquivo.

No laboratório, abra **Ver versões → Ver histórico de versões** em uma instalação conectada para consultar as últimas 25 mudanças efetivas em UTC. O registro começa na migração 018, sem reconstruir alterações anteriores.

Na instalação conectada ao laboratório, abra **Ver endpoints da instalação**. Escolha o modo compartilhado ou individual, selecione Padrão ou Alternativo e salve. Recarregue as páginas para aplicar. Os dois destinos usam o mesmo backend local em portas diferentes. Se houver edição concorrente, copie o rascunho antes de clicar em **Recarregar endpoints**, que substitui os campos pelos valores salvos.

Em **Incidentes**, selecione um projeto ou consulte todos, inclusive os arquivados. Combine domínio exato, estado e datas de abertura em UTC. Use **Aplicar filtros** para atualizar a lista e **Lista de incidentes** para voltar do detalhe sem perder a página.

Após entrar, use **Dashboard** para consultar indicadores e abrir uma ocorrência, **Meus projetos** para administrar o cadastro, **Incidentes** para pesquisar entre projetos e **Configurações** para testar notificações e verificar os endpoints locais.
