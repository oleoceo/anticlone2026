# Implantação planejada
M1 fixa imagens por digest, lockfile e configurações de exemplo sem valores secretos. M3 gera bundles com hashes, manifesto e imagens OCI por SHA. Separar banco, domínios, credenciais SMTP e volumes por ambiente. Injetar segredos em execução. Publicar somente assets, configuração mínima e ingestão HTTPS. Administração em rede privada inclusive na homologação.
Hermes provisiona ambiente exclusivo após solicitação do proprietário. Solicitar apenas rede, banco, volumes, segredos e acesso restrito à aplicação. Antes de migrar, validar backup e compatibilidade N−1. Aplicar expansão SQL com trava única, testar readiness, ingestão sintética e painel privado antes da promoção. Remoções em versão posterior. Produção exige aprovação específica.
Na VPS a rede privada exige bind administrativo em loopback e túnel SSH antes do login. Validar isolamento externamente com Hermes.

## Primeira homologação funcional • #153

O alvo é um par de sites de teste próprios, isolados, com autorização explícita, sem clientes reais e sem transações. O laboratório atual cria dados de exemplo no início e escuta em loopback. Não publicar esse processo na VPS.

### Antes de solicitar a instalação

- [ ] Comprovar em Chromium visitas comuns autorizadas, monitoramento, página, CTA e combinação, com pausa, falha segura, percentual zero e preservação do original. Separar seleção, ação e confirmação nas métricas.
- [ ] Disponibilizar pacote versionado, inicialização sem dados de demonstração, configuração por ambiente, migração e compatibilidade com a versão anterior.
- [ ] Validar privilégios mínimos, retenção e exclusão após restauração, controles de sessão, credenciais de teste e logs sem dados sensíveis. Ensaiar rollback.

### Ambiente solicitado pelo proprietário ao Hermes

- [ ] Definir dois hosts HTTPS isolados, banco e volume exclusivos, segredos de homologação e caixa de teste. Expor somente os recursos públicos previstos. Administração privada com túnel e MFA.
- [ ] Confirmar acesso limitado à aplicação. Executar instalação limpa, readiness, visita sintética em cada host, rastreio de incidente e alerta na caixa de teste, restauração e retorno de versão com Hermes. Registrar resultados e limitações.
- [ ] Registrar aceite do proprietário separadamente da autorização de produção.

## Pacote local para teste de recuperação

Em Linux com Git, Node 24, npm, GNU tar, gzip e coreutils, executar na raiz do repositório com acesso ao registro de dependências. A saída inclui somente o perfil de laboratório. O empacotador usa o commit HEAD e ignora alterações ainda sem commit.

```bash
set -euo pipefail
umask 077
mkdir -p .local
file=".local/anticlone-lab-$(git rev-parse HEAD).tar.gz"
bash scripts/package.sh > "$file"
sha256sum "$file"
```

A compilação usa uma árvore temporária, dependências fixadas pelo lockfile e metadados normalizados no arquivo tar. BUILD identifica revisão, perfil e versões de Node e npm. SHA256SUMS verifica a integridade dos arquivos internos. Comparar o digest do pacote com uma referência confiável antes de extrair. O manifesto interno por si só não autentica a procedência.

O check.sh cria um pacote temporário a partir de HEAD, extrai em diretório separado e instala apenas dependências de execução. O ensaio confere a API, os arquivos administrativos e a recusa da consulta privada sem sessão no banco sintético restaurado. Não inicia entregas de e-mail. O pacote requer instalação de dependências, inclui a aplicação de laboratório e não está liberado para a VPS. Ainda faltam imagem de homologação, assinatura de release com confiança externa, segregação dos serviços e ensaio de rollback com artefatos publicados.

## T6 • Ensaio local de retorno de versão

A CI usa o histórico Git completo. No computador local, o clone precisa conter a última mudança de aplicação na linha principal e seu primeiro pai. O ensaio escolhe o primeiro pai da mudança mais recente em apps, packages, db, releases/browser, scripts/compat.mjs, arquivos de dependências ou configuração de compilação. Isso evita selecionar um commit que apenas documentou a mesma versão. A referência é de código, não uma release de produção.

O script instala os dois pacotes em três diretórios temporários independentes. Primeiro testa a revisão atual, depois a anterior e por fim a atual no mesmo banco restaurado, sem reverter o esquema. Valida os quatro bundles do navegador, consulta o resumo, verifica readiness e o acesso anônimo ao relatório privado. Para uma instalação sintética com três notificações já reservadas, chama o worker de cada pacote e exige estado preservado e nenhuma conexão SMTP. Nenhum serviço externo participa.

Aprovação significa compatibilidade dos caminhos exercitados. Antes de uma promoção real, Hermes deverá preservar o artefato de release anterior e seu digest confiável, validar exclusões posteriores ao backup e ensaiar o retorno completo no ambiente delegado. O teste não autoriza reverter migrations destrutivas, restaurar dados reais ou habilitar envios.

Cada versão lê o nome do projeto sintético deixado pela anterior, edita-o pelo repositório da aplicação, compara a revisão e relê os demais campos. A última execução restaura o nome inicial. O worker e o esquema podem coincidir entre os pacotes, por isso este caso não comprova compatibilidade com uma mudança destrutiva de esquema.

### Assinatura temporária de ensaio

Execute `bash scripts/check.sh` com histórico Git disponível. No ensaio T6 o processo gera um par Ed25519 temporário, assina os dois arquivos de laboratório e remove o arquivo da chave privada antes de instalar os pacotes. A verificação usa a chave pública local e a revisão esperada pelo processo. Apenas os bytes verificados seguem para o extrator. Na retomada, o script confere o SHA-256, verifica novamente a assinatura de N e reinstala suas dependências em uma terceira árvore vazia. O SHA-256 é conferido também ao final.

O ensaio depende de um executor local confiável. As versões são recompiladas na mesma execução. A chave temporária não autentica uma release externa. Nenhuma chave segue no pacote. O verificador carrega o pacote em memória e foi dimensionado para os pequenos arquivos sintéticos do laboratório.

### Imagem descartável para T6

O teste `bash scripts/check.sh` chama `scripts/check-image.sh` somente com o pacote retomado e verificado. Requer Linux x86-64 com glibc, Node 24, Docker e PostgreSQL 17 Alpine. O contexto de build temporário contém o executável Node do executor, suas bibliotecas dinâmicas, os artefatos compilados, o manifesto da aplicação e dependências de execução. O build parte de scratch, sem rede. A imagem não é enviada a um registro.

O laboratório roda como 10001:10001, sem capabilities, com no-new-privileges, raiz somente leitura e tmpfs para a chave privada do painel. Apenas o PostgreSQL temporário e a aplicação compartilham o loopback do ensaio. Nenhuma porta é publicada. O script remove contêineres e etiqueta ao sair. Camadas podem ficar no cache local do Docker. A imagem e a versão de Node dependem do executor e não constituem um artefato assinado de homologação. A assinatura verificada cobre o pacote antes da montagem da imagem.

O banco da imagem recebe apenas migrações e dados sintéticos. O papel lab_app não é superusuário. A senha aleatória é exclusiva do ensaio e pode ser lida por quem administra o Docker enquanto o contêiner está ativo. Não reutilizar esse modelo para segredos externos. A preparação de homologação ainda exige imagem com procedência independente, separação dos serviços e gestão de segredos em ambiente delegado.

Em caso de recusa na inicialização, conferir a conexão local, as migrações até 028 para esse diagnóstico isolado, os privilégios de leitura e o contrato de apps/lab/startup.ts antes de reiniciar. O processo não imprime credenciais ou mensagens do banco. Usar o controle do preview com trava exclusiva e diretório privado por instância, pois a inicialização remove a chave anterior.

## Diagnóstico local independente

Em ambiente local isolado com PostgreSQL 17 migrado até 028, executar npm run build e npm run start:diagnostic. Usar o T6 de scripts/check.sh para coexistir com o preview, pois ambos usam 127.0.0.1:4310. O T6 utiliza outro namespace de rede e não publica portas.

Fornecer DATABASE_URL pelo ambiente com esquema postgresql, usuário e banco simples em minúsculas, senha aleatória com letras ASCII, números, hífen ou sublinhado, host 127.0.0.1 e porta explícita. Não usar parâmetros adicionais. Não imprimir a URL. A conta dedicada precisa de conexão, uso de public e SELECT apenas nas colunas indicadas em scripts/check-image.sh de recovery_generation, jobs e observations. Usar somente dados sintéticos.

GET /live confirma o processo. GET /ready exige a geração e leitura das colunas do diagnóstico, retornando 503 durante indisponibilidade. A partida falha se essa leitura falhar. Encerrar com SIGTERM. O perfil não inicia coleta, limpeza periódica, painel, laboratório, worker ou SMTP. O perfil npm start permanece separado. A imagem de diagnóstico é descartável. Seu contexto separado usa Fastify e pg como raízes e não monta a área gravável da chave do laboratório. A preparação do pacote exige o cache npm preenchido pela instalação do projeto. A imagem usa as dependências já verificadas, sem reinstalação.

## Pacote local de diagnóstico

Em Linux x86-64, com Node 24, npm e o cache da instalação por lock, executar `bash scripts/package-diagnostic.sh > "$destino"` com destino privado novo fora do repositório. O arquivo gzip contém o executável de diagnóstico, manifesto mínimo, lock reduzido, módulos de execução, BUILD e SHA256SUMS. Node e PostgreSQL migrado são requisitos externos. O empacotamento individual não assina o arquivo.

Para o ensaio completo usar `bash scripts/check.sh`. Ele confere duas construções da mesma revisão e verifica a assinatura de diagnóstico antes de extrair. No diretório verificado a entrada é `node dist/apps/public/diagnostic.js`. O ensaio monta a imagem sem instalar módulos e testa o processo no loopback isolado. Não exportar chaves, arquivos ou imagens para homologação.

O ensaio local #192 requer histórico Git completo e cache das duas revisões. Em caso de divergência do resumo ou falha de prontidão, interromper a promoção e repetir em restauração descartável nova. Não rotacionar a geração para contornar a recusa. O retorno troca apenas o executável e mantém o esquema restaurado.

### Ensaio local do painel privado sem demonstração

No pacote local extraído com dependências de execução, `npm run start:admin` abre somente o painel em `http://localhost:4345`. A variável ADMIN_PORT aceita outra porta ou 0 para alocação automática. O endereço é impresso quando a chave está pronta. Use um banco PG17 local dedicado com as migrações 001 a 032 aplicadas e DATABASE_URL no formato `postgresql://USUARIO:SENHA@127.0.0.1:PORTA/BANCO`. O host deve ser 127.0.0.1. Usuário e banco aceitam identificadores simples em minúsculas de até 63 caracteres. A senha aceita letras, números, hífen e sublinhado. Não há migração automática.

A chave temporária fica em `.local/private-admin.key` com permissão 0600. A saída por SIGTERM ou SIGINT remove a chave. Outra instância recusa sobrescrevê-la. Após interrupção abrupta, confirme que não há processo ativo nesse diretório antes de retirar uma chave residual. O cookie é separado do laboratório. Use um diretório privado e apenas serviços locais confiáveis, pois cookies de localhost podem chegar a outras portas.

O perfil permite cadastro e consulta local com as restrições atuais de origem. Não inicia sites de exemplo, ingestão, fila ou SMTP. Diagnóstico sintético e exclusão definitiva dependente da instalação de laboratório ficam indisponíveis. Para retomar a demonstração, mantenha a prévia em seu banco próprio. O pacote padrão de scripts/package.sh ainda contém o laboratório. Para os quatro processos independentes, usar o perfil services-local descrito abaixo.

### Serviço de fila local · M5 #153

No pacote extraído com dependências de execução, use `npm run start:worker` em processo próprio. O serviço exige o mesmo formato de DATABASE_URL local do painel, banco migrado, um projeto com origem local e uma instalação existente. Forneça o SERVICE_BINDING descrito em “Ordem de partida” e configure WORKER_INSTALLATION_ID com o UUID da instalação, WORKER_COPY_ORIGIN com a origem HTTP exata da cópia sintética em 127.0.0.1 e WORKER_SMTP_PORT com a porta do coletor SMTP de teste em loopback. A cópia deve ter porta diferente do original. O destinatário permanece owner@example.test. Use apenas banco dedicado a testes, sem trabalhadores concorrentes do laboratório. O serviço não abre portas nem cria cadastros.

O processo consome as tarefas da instalação para o original e a cópia configurada. Outras origens ficam pendentes. A saída exige vínculo entre projeto e instalação e evidências da instalação na origem da cópia. Origens misturadas impedem o envio. A reserva é persistida antes do contato SMTP. Um recibo gravado pelo coletor pode confirmar a tentativa no reinício. Sem recibo nem confirmação persistida, a tentativa permanece sem reenvio automático. Um coletor SMTP comum não grava recibos no banco. A confirmação de transporte não comprova leitura.

SIGTERM ou SIGINT solicita encerramento após o trabalho em curso. Falha de banco encerra o processo com erro. Para retorno, pare o serviço antes de retomar o laboratório em seu banco próprio. O modo Brevo requer 031. Este ensaio não provisiona ingestão, coletor, supervisor de processo ou entrega externa.

### Ingestão HTTP local · M5 #153

Após o cadastro da instalação no banco PG17 local migrado, o comando `npm run start:ingestion` inicia a API em 127.0.0.1. Use o formato de DATABASE_URL do painel. Forneça o SERVICE_BINDING da fila e defina INGESTION_INSTALLATION_ID e INGESTION_COPY_ORIGIN com os mesmos valores de WORKER_INSTALLATION_ID e WORKER_COPY_ORIGIN da fila. INGESTION_PORT aceita 0 para porta automática ou uma porta de 1 a 65535 distinta das duas origens. O padrão é 4310. O endereço aparece na saída do processo. Encerre com SIGTERM ou SIGINT. O comando de desenvolvimento `npm start` permanece separado.

A API lê a origem original do projeto ativo e aceita a cópia configurada em HTTP no loopback. GET /live acompanha o processo e GET /ready confirma a disponibilidade do banco e do cadastro. Arquivar o projeto torna a API indisponível para gravações. Após mudança da origem ou da instalação, reinicie com configuração atualizada. A limpeza periódica abrange somente vínculos e tentativas desse projeto, instalação e par de origens. Ao retirar uma origem, a retenção de dados anteriores precisa de manutenção própria.

Nos módulos Runtime e Legacy use a configuração padrão sem reportLabPath. A API independente recusa pagePath porque não acompanha quais páginas foram servidas. A verificação de Origin delimita o ensaio sintético e não autentica o emissor. Mantenha o processo em ambiente local isolado. Nenhum site é servido, nenhuma tarefa é consumida e nenhum dado de exemplo é criado por esta entrada.

### Coletor independente de recibos SMTP · M5 #153

Para testar notificações sem iniciar sites ou dados de demonstração, execute `npm run start:receipts` antes da fila. Use o mesmo banco local dedicado, WORKER_INSTALLATION_ID e WORKER_COPY_ORIGIN da fila. RECEIPT_MODE aceita local (padrão) ou scoped (função restrita descrita abaixo). WORKER_SMTP_PORT define a porta do coletor em 127.0.0.1. O valor 0 solicita uma porta livre e o processo imprime o número escolhido. Configure a fila com esse número antes de iniciar `npm run start:worker`. Uma tentativa sem confirmação não é reenviada automaticamente.

O coletor de teste só aceita o envelope de worker@example.test para owner@example.test e mensagens de até 64 KiB. A identificação da mensagem deve corresponder a uma tentativa pendente ou incerta da instalação e às evidências da origem configurada. A confirmação SMTP vem após a gravação do recibo no banco. Não há armazenamento do corpo, encaminhamento, autenticação SMTP ou TLS. Restrinja o ensaio ao loopback em ambiente de confiança. O recibo comprova aceitação local e não comprova entrega em uma caixa externa.

Encerre a fila antes do coletor com SIGTERM ou SIGINT. O coletor aguarda gravações em curso e fecha conexões restantes. Para retornar à prévia, use o banco da prévia separado do ensaio. Nenhuma migração adicional.

## Serviços locais em conjunto • M5 #153

Com Node 24, `bash scripts/package.sh --services-local` escreve em stdout o arquivo da revisão comprometida. O perfil contém os quatro comandos locais `start:admin`, `start:ingestion`, `start:worker` e `start:receipts`, os arquivos do painel e do navegador, as migrações e o manifesto. A entrada de demonstração fica fora do pacote.

O ensaio de `scripts/check.sh` gera o pacote duas vezes, compara os bytes, assina com chave temporária e verifica a separação das assinaturas dos perfis lab e diagnóstico. Em banco PG17 descartável, cria projeto e instalação pelo painel e valida o processamento após reinício da fila. A entrega termina no coletor sintético. A assinatura efêmera serve apenas ao ensaio. Este perfil exige loopback e não deve ser instalado na VPS.

### Ordem de partida e isolamento de services-local

Proposta para análise do Hermes, sem autorização de implantação. Preparar PostgreSQL 17 com volume exclusivo, migrações 001–032 e permissões antes da aplicação. Usar um login por serviço em `DATABASE_URL`. Executar `--check-config` com o ambiente de cada processo antes de iniciá-lo. Manter painel e ingestão com `/live` e `/ready` internos. O Chromium fica no ambiente de testes.

| Ordem e processo | Configuração além de `DATABASE_URL` | Dependência de partida |
| --- | --- | --- |
| 1. `start:admin` | Para acesso por conta, `ADMIN_USERNAME` e `ADMIN_PASSWORD` juntos. Porta opcional em `ADMIN_PORT`. | Reservar `.local` privado e gravável mesmo com senha. Cadastrar projeto ativo, origem original e instalação antes dos demais processos. |
| 2. `start:ingestion` | `SERVICE_BINDING`, `INGESTION_INSTALLATION_ID`, `INGESTION_COPY_ORIGIN`. Porta opcional em `INGESTION_PORT`. Para o ensaio TLS, adicionar as quatro variáveis `INGESTION_TLS_*` descritas no fim deste documento. | Instalação cadastrada e cópia de teste distinta do original. |
| 3. `start:receipts` (somente SMTP sintético) | `WORKER_INSTALLATION_ID`, `WORKER_COPY_ORIGIN`, `WORKER_SMTP_PORT`. Com login restrito, `RECEIPT_MODE=scoped`. | Configurar o escopo do coletor e a função de confirmação antes do modo restrito. |
| 4. `start:worker` | `SERVICE_BINDING`, `WORKER_INSTALLATION_ID`, `WORKER_COPY_ORIGIN`. No transporte local, `WORKER_SMTP_PORT` efetiva do coletor. | Mesmo UUID e cópia da ingestão. Para o futuro ensaio Brevo, omitir o coletor e seguir a seção seguinte. |

Depois do cadastro no painel, fixar uma única configuração `SERVICE_BINDING` para ingestão e fila. Fornecer aos dois processos o mesmo objeto JSON com exatamente quatro campos de texto. Substituir os marcadores pelos UUIDs cadastrados em minúsculas.

```json
{"project":"<UUID do projeto>","installation":"<UUID da instalação>","original":"http://127.0.0.1:4330","copy":"http://127.0.0.1:4331"}
```

A instalação deve pertencer ao projeto ativo com a origem original exata no banco. A cópia é fixada na configuração do operador. Usar duas origens HTTP em 127.0.0.1 com portas explícitas distintas, diferentes de 80, sem caminho. O UUID de instalação e a cópia também precisam coincidir com as variáveis específicas de cada serviço. Sem vínculo válido, interromper a partida. Após qualquer mudança, parar os dois processos, conferir o mesmo escopo no coletor restrito, refazer as verificações e reiniciar na ordem indicada. Uma configuração válida isolada não prova que outro processo recebeu os mesmos valores.

Para preservar o loopback, compartilhar um namespace de rede dedicado entre PG17 e os processos do conjunto, sem rede do host. O loopback de contêineres independentes não alcança o banco. Não publicar portas do conjunto. O Hermes deve delimitar as saídas de rede e o acesso SSH com MFA. O destino do túnel precisa alcançar o loopback desse namespace. Abrir o painel em `http://localhost` na mesma porta do serviço para preservar as verificações de Host e Origin. A topologia não habilita os destinos HTTPS cadastrados.

Na prova local, os contêineres de serviços usam `--network container:<id-do-PG17-sintético>`. A porta efêmera do banco disponível em 127.0.0.1 no WSL serve ao controlador de testes. Não reproduzir esse mapeamento na homologação. O Hermes deve confirmar isolamento do namespace, volume exclusivo do banco, ausência de ingresso direto no PG17 e no painel e alcance do túnel privado. Montar somente os arquivos necessários ao processo, com segredos externos à imagem e certificados somente para leitura.

No T6, os tetos por contêiner da aplicação são 1 CPU, 512 MiB de memória e 128 processos. Medir consumo em homologação antes de definir capacidade e reservas. O banco e o navegador de teste têm custos separados.

### Alertas automáticos via Brevo · M5 #153

A fila independente usa o coletor local por padrão. Após aplicar 031, o modo opcional exige WORKER_TRANSPORT=brevo, instalação e origem controladas conforme a fila local, com WORKER_SMTP_PORT ausente do ambiente. Uma string vazia também é recusada. Injetar apenas no processo da fila SMTP_HOST=smtp-relay.brevo.com, SMTP_PORT=587, SMTP_REQUIRE_TLS=true, SMTP_USER, SMTP_PASSWORD, SMTP_FROM e SMTP_TO. Usar remetente verificado e uma única caixa autorizada. Não armazenar valores privados no repositório ou pacote.

A ativação processa também alertas pendentes da instalação no escopo da origem. Conferir a fila antes de ativar e manter um único transporte por instalação. A reserva da tentativa precede o envio. O banco guarda o marcador brevo. O painel indica aceite pelo servidor SMTP, sem confirmar chegada à caixa. Resultado incerto exige conferência manual sem reenvio automático. Para interromper, pausar os alertas e encerrar a fila. Preservar 031 e o histórico ao desativar o transporte.

### Permissões no ensaio conjunto · M5 #153

O T6 de scripts/check-services.sh usa dois clusters PostgreSQL 17 descartáveis. scripts/verify-services.mjs provisiona quatro logins efêmeros no cluster e aplica scripts/service-grants.sql ao banco services_check. A conta de preparação cria a instalação de teste via painel e vincula o coletor à instalação e origem cadastradas. Cada processo recebe somente sua própria conexão. O modo RECEIPT_MODE=scoped requer a função receipt_service.confirm com proprietário sem login e privilégios limitados. O modo local anterior continua disponível para o ensaio isolado de recibos.
No ensaio de recuperação, a preparação seleciona o escopo HTTPS antes do dump. Com o banco de origem indisponível, validar primeiro o escopo restaurado sem regravá-lo, recusar o coletor de outra instalação e processar as duas fontes. Somente na fixture descartável o teste troca depois o escopo para o ciclo HTTP de compatibilidade. Na recepção real, uma divergência exige interromper a retomada e conferir a referência autorizada e o backup.

O teste verifica acessos negados, inicialização com privilégios revogados, cadastro, ingestão, incidente, recibo, reinício e leitura no painel. As concessões são específicas do ensaio. A ingestão ainda possui exclusão direta para expurgo e os bloqueios FOR SHARE exigem permissão de atualização de uma coluna. A segregação por linha dos serviços, a gestão completa do painel e as permissões do ambiente remoto precisam de validação própria. Não aplicar os logins descartáveis na VPS.

### Conta do painel • M5 #153

A entrada start:admin aceita uma conta definida no ambiente do processo por ADMIN_USERNAME e ADMIN_PASSWORD. Usar um identificador de 1 a 64 caracteres ASCII (letras, números, ponto, hífen e sublinhado) e senha de pelo menos 16 caracteres, distinta do identificador, com até 256 bytes. Para trocar a conta, atualizar os valores privados e reiniciar o processo. A reinicialização encerra as sessões. Nunca incluir credenciais no pacote. A administração remota continua dependente de ambiente privado, túnel e MFA.

A prévia do laboratório lê somente PREVIEW_USERNAME e PREVIEW_PASSWORD. Usar dados sintéticos e loopback. Nenhuma conta vem predefinida. Com as duas variáveis do perfil ausentes, permanece o acesso local por chave. Com configuração parcial ou inválida, o processo recusa a inicialização. No modo de conta, a chave não é aceita. O formulário indica o modo ativo.

### Cadastro HTTPS por instalação

Aplicar 032 após 031 e reaplicar as concessões do painel antes de iniciá-lo. A inicialização verifica leitura, inclusão e atualização de installation_https. O cadastro salva a escolha em banco e não faz requisições aos endereços. Os blocos do kit dependem das rotas locais do laboratório. A seleção no painel não configura o servidor TLS sintético. Em retorno à versão anterior, preservar a tabela.

## M5 #153 • Construção a partir da revisão oficial

O ambiente de homologação pode gerar os quatro serviços a partir do Git privado. O procedimento abaixo é para uma futura etapa autorizada de construção, em diretório de trabalho isolado e sem segredos da aplicação. Não instala serviços. O artefato continua limitado a loopback. A revisão a construir deve ter CI aprovada e ser confirmada por canal independente. Conferir o repositório oficial e o SHA antes de executar qualquer script desse checkout. Abrir um checkout limpo da revisão exata, com o histórico para os ensaios de retorno. Não atualizar uma instalação ativa.

Na máquina de construção, usar Linux x86_64, Git, Bash, tar GNU, gzip, coreutils, Node 24 e npm compatível com o lockfile. Para reproduzir os bytes do ensaio de referência, usar Node 24.24.0 e npm 11.21.3. O responsável fornece REVISION, SHA completo aprovado, e AREA, diretório privado vazio de caminho absoluto fora do checkout. A preparação do cache exige acesso autorizado ao registro público npm. O utilitário lê o lockfile da revisão, restringe as origens e verifica SHA-512 antes de preencher o cache. Se já existir um cache dedicado e validado, pular a preparação e apontar PACKAGE_CACHE para ele.

```bash
set -euo pipefail
umask 077
test "$(node -v)" = v24.24.0
test "$(npm -v)" = 11.21.3
test "$(git rev-parse HEAD)" = "$REVISION"
test -z "$(git status --porcelain)"
export PACKAGE_CACHE="$AREA/npm-cache"
node scripts/prepare-package-cache.mjs "$PACKAGE_CACHE" "$REVISION"
bash scripts/build-services-offline.sh "$REVISION" > "$AREA/services-local.tar.gz"
bash scripts/build-services-offline.sh "$REVISION" | cmp - "$AREA/services-local.tar.gz"
(cd "$AREA" && sha256sum services-local.tar.gz > SHA256SUMS && sha256sum -c SHA256SUMS)
```

Usar o resultado somente com saída zero. O segundo script exige HEAD exato e confere os empacotadores versionados. O npm trabalha offline, com HOME temporário, sem configuração pessoal. Os bytes da aplicação vêm de git archive. A construção não requer banco, navegador, documentos privados, fontes históricas locais ou cópia do ambiente de desenvolvimento. O perfil inclui os artefatos de compatibilidade já versionados. O cache e node_modules são reconstruíveis.

Separar a área de construção da custódia. O responsável compara a revisão e o digest com referência independente para a mesma revisão e ferramentas, e assina o pacote aprovado. O hash local isoladamente não autentica o artefato. Uma revisão nova muda BUILD e o manifesto mesmo quando o código da aplicação não mudou. Não reutilizar assinatura ou digest de outra revisão. Se a construção ocorrer no destino, não há necessidade de enviar a remessa de desenvolvimento para executar o build. O fluxo de assinatura e o acesso do homologador continuam dependentes de aprovação.

## M5 #153 • Conferência da remessa documental

O administrador define o canal privado autenticado e a área de recebimento fora do Git, vazia e com modo 0700. O proprietário designa o signatário. Em uma revisão confiável que contenha o verificador, conferir a remessa em memória antes de abrir os arquivos. Obter os dois tamanhos em bytes e os dois SHA-256 por canal autenticado independente. Não usar como referência apenas o manifesto que veio com o arquivo.

```bash
python3 -I scripts/check-remittance.py "$REMESSA" "$BYTES_REMESSA" "$SHA256_REMESSA" "$BYTES_PACOTE" "$SHA256_PACOTE"
```

O formato aceito tem quatro arquivos regulares na raiz. São eles `PARA-HERMES.md`, `LEIA-ME.md`, `SHA256SUMS` e `services-local.tar.gz`. Limites de 8 MiB para a remessa comprimida, 10 MiB descomprimida e 64 KiB por documento. O manifesto interno cobre o pacote e o LEIA-ME. O digest externo cobre também a carta ao Hermes. O resultado `OK` confirma formato e integridade no momento da leitura. O verificador não extrai, não autentica o signatário e não autoriza execução. Manter o original protegido contra escrita por terceiros. A liberação futura exige assinatura separada dos bytes de `services-local.tar.gz`, revisão e referência confiável do PEM conforme a seção seguinte.

## M5 #153 • Preparar uma revisão em diretório novo

Este procedimento prepara os quatro serviços locais e um banco inicial vazio. Não publica sites, não instala proxies, não configura logins de serviço e não ativa SMTP externo. Executar os scripts a partir da revisão confiável em Linux com Bash, Node 24, npm, Python 3, GNU coreutils e cliente PostgreSQL. Usar diretório pai privado e gravável, fora do checkout. Reservar acesso ao registro npm ou cache previamente preenchido. As dependências externas são instaladas pelo lockfile com scripts de instalação desativados.

Usar exatamente os bytes do arquivo reproduzido na etapa de construção offline. A revisão é o SHA completo de HEAD. O assinante autorizado usa `node scripts/lab-signature.mjs sign-services` com os argumentos caminho da chave privada, SHA, arquivo e caminho novo da assinatura. A chave privada permanece com o assinante. O destinatário confere a revisão aprovada e a chave pública por canal independente. As chaves temporárias dos testes não servem para distribuição.

Para a entrega ao Hermes, obter REVISION e TRUSTED_KEY_SHA256 por canal autenticado independente da remessa. A referência consiste em 64 dígitos hexadecimais minúsculos do SHA-256 dos bytes exatos do PEM público aprovado, incluindo quebras de linha. O responsável pela assinatura pode calcular a referência com `sha256sum < "$PUBLIC_KEY"` na origem confiável. Não derivar a referência do arquivo recebido no destino. Se faltar a referência ou houver divergência, interromper a instalação. Uma rotação exige nova confirmação independente.

O arquivo contém o lockfile, os quatro executáveis JavaScript, os arquivos compilados de `dist/web` e `dist/browser`, as migrações 001–032, `BUILD` e o manifesto interno `SHA256SUMS`. As dependências de execução ficam fora do tar. O instalador usa `npm ci --omit=dev --ignore-scripts` com preferência pelo cache. Para exigir operação offline, usar o cache dedicado já conferido e definir as duas variáveis abaixo somente durante a preparação. Falta de pacote deve interromper a preparação.

Com os caminhos definidos pelo operador, executar na raiz confiável do projeto

```bash
npm_config_cache="$PACKAGE_CACHE" npm_config_offline=true \
  bash scripts/stage-services.sh --trusted-key-sha256 "$TRUSTED_KEY_SHA256" "$PUBLIC_KEY" "$REVISION" "$ARCHIVE" "$SIGNATURE" "$RELEASE_DIR"
```

A chamada local de cinco argumentos permanece compatível e pressupõe uma chave já confiável. Com a opção acima, o instalador confere a referência em uma cópia privada e usa essa mesma cópia para verificar a assinatura. O destino não pode existir. O instalador autentica os bytes, rejeita links, caminhos externos e duplicatas, confere o perfil, as quatro entradas e a lista exata de arquivos antes de instalar dependências. A versão só aparece no destino após a conferência final. Uma falha mantém a versão anterior intacta. Nunca apontar o destino para o diretório em execução.

### Inicialização de banco vazio

Hermes deve identificar um banco PG17 dedicado vazio, sem outras conexões, e um proprietário de migração distinto dos logins de execução. Selecionar explicitamente PGHOST, PGPORT, PGDATABASE e PGUSER no ambiente e um PGPASSFILE privado. O instalador recusa PGHOST com vírgula, PGHOSTADDR ou PGSERVICE preenchidos e ignora PGSERVICEFILE e PGOPTIONS. Conferir o destino antes de iniciar. Não usar banco de manutenção, dados reais ou conta da aplicação.

```bash
bash scripts/migrate-services.sh "$RELEASE_DIR/db"
```

Usar somente o diretório verificado sem alterações. O instalador conhece a estrutura de 001 a 032 e aplica os arquivos em uma transação com trava consultiva. Erro antes do commit reverte a instalação. Se houver perda de conexão, conferir o estado antes de repetir. Banco ocupado ou já iniciado é recusado. Esta ferramenta não atualiza esquemas existentes. A mudança para uma nova revisão exige plano de compatibilidade, backup e ensaio de retorno. A liberação para dois hosts HTTPS depende da configuração efetiva de origens, distribuição dos arquivos e ingestão, com painel separado e privado.

### Retenção, backup e retorno N−1

- No laboratório os vínculos de sessão expiram após 24 horas sem atividade inédita. Repetir um evento idêntico não renova esse prazo. Para homologação, o proprietário e Hermes devem confirmar prazos, frequência de backup, janela de recuperação e local de custódia antes de receber dados.
- A exclusão definitiva exige retenção zero do alvo inclusive em cópias sob controle do sistema. Uma geração anterior fica imediatamente inválida. Exigir referência atual autenticada fora do banco, descarte efetivo das cópias obsoletas e nova cópia pós-exclusão. Não liberar a função fora do laboratório sem esses controles.
- Antes da atualização, suspender novas entradas, encerrar escritores e conferir pendências. Preservar em área privada um dump completo `pg_dump -Fc` com o esquema de recibos, sua revisão, manifesto, referência de geração e inventário de papéis e permissões sem senhas. Manter a referência de confiança separada da cópia.
- Restaurar em outro cluster PG17 isolado, com identificador distinto. Recriar previamente papéis compatíveis, proprietário da função sem login e banco novo de template0. Restringir CONNECT e TEMP de PUBLIC. Usar `pg_restore --single-transaction --exit-on-error` preservando donos e ACL. Validar dados, sequências, geração e ausência de resíduos excluídos, permissões, escopo de recibos e recusas com logins alheios. Bloquear o destino se qualquer prova falhar.
- Para voltar a N−1, parar os serviços, manter o banco atual se compatível, selecionar o diretório anterior autenticado e sua configuração validada. Refazer a conferência de escopo, prontidão e leitura dos dados com a origem indisponível. Verificar página, CTA, revisões, histórico e ausência de reenvio. Uma revisão sem a exigência de `SERVICE_BINDING` ou sem TLS não oferece os mesmos controles. Manter o tráfego suspenso se forem necessários e retomar a candidata validada. O ensaio histórico abaixo não substitui essa análise por par de versões.

### Ensaio de troca de diretórios
O T6 em scripts/check-services.sh utiliza a referência histórica 218bf94 e o candidato no mesmo PG17. Um clone raso sem a referência não atende ao ensaio. O retorno preserva o banco mais recente, os logins e a geração após exclusão. Os processos antigos encerram antes do início da outra revisão. Os arquivos do painel e dos módulos vêm do diretório ativo. O ensaio conserva os dois diretórios para a retomada.

Antes de escolher uma versão para homologação, confrontar as migrações, as permissões, o formato dos dados e os artefatos de navegador das duas revisões. Se a revisão anterior não puder interpretar o esquema atual, interromper a troca. A recuperação de backup exige conferência independente da geração de exclusões. Não restaurar um banco antigo apenas para trocar de executável.

### Saúde do painel independente
Consultar no próprio ambiente do painel com Host localhost e a porta informada na partida. Não publicar as rotas no proxy. Os exemplos usam a porta padrão e não exigem cookie.

```sh
curl --fail --silent --show-error --max-time 10 http://localhost:4345/live
curl --fail --silent --show-error --max-time 10 http://localhost:4345/ready
```

GET /live confirma resposta HTTP do processo. GET /ready repete as verificações de partida do esquema, da geração de recuperação e das restrições da 030, com planos sem execução para cadastro e edição de projetos, configuração HTTPS, políticas e percentuais, páginas, pausas e CTAs com seus históricos. Resposta 200 com ok verdadeiro indica sucesso desses controles. Resposta 503 com ok falso exige conferir conectividade, migrações e privilégios antes de liberar o painel. O processo pode recuperar prontidão sem reiniciar. As consultas não comprovam todas as operações de negócio, funcionamento do worker ou entrega SMTP. Evitar sondagens frequentes. A prévia de demonstração não oferece essas rotas.

### Saúde da ingestão independente
No processo start:ingestion, consultar GET /live e /ready apenas pelo canal interno na porta de ingestão. O primeiro confirma vida do processo. O segundo verifica a instalação, o projeto ativo, a origem original, o esquema de recuperação e as permissões necessárias para receber observações, enfileirar, renovar e expurgar sessões. O serviço planeja as escritas com EXPLAIN sem executar as operações. Em caso de 503 com ready falso, conferir banco, projeto e concessões antes de encaminhar tráfego. A sondagem não comprova entrega pelo worker. A prévia e a entrada genérica conservam seus controles próprios.

### Conferir a configuração antes de iniciar os serviços

No diretório da revisão instalada, executar cada comando separadamente no ambiente restrito de sua respectiva conta. O painel pode ser verificado antes do cadastro. Os outros três exigem instalação e escopo previamente cadastrados. Usar o quarto comando apenas com coleta sintética.

```sh
node dist/apps/admin/start.js --check-config
node dist/apps/public/ingestion.js --check-config
node dist/apps/worker/start.js --check-config
node dist/apps/worker/receipts.js --check-config
```

A única opção aceita é --check-config. Sem opção o processo inicia normalmente. No modo de conferência, exigir código zero e a linha OK. A validação conecta ao banco com o login do serviço, confere esquema, permissões e configuração aplicáveis e fecha a conexão. Não cria chave administrativa, não abre portas, não executa expurgo, não reconcilia recibos nem envia mensagens. Em caso de erro, corrigir a configuração antes de iniciar. Não registrar valores privados.

Uma conferência bem-sucedida não verifica disponibilidade de porta, escrita no diretório, autenticação no provedor SMTP, TLS externo ou equivalência entre ambientes de processos diferentes. A conta do painel sem usuário e senha ainda admite chave temporária. Para o acesso por senha, fornecer ADMIN_USERNAME e ADMIN_PASSWORD juntos antes do teste.

### Recuperação do conjunto local

O ensaio exige dois contêineres PG17 simultâneos em loopback. O destino recebe papéis novos antes do pg_restore. O dump preserva proprietários e permissões dos objetos. O acesso ao banco criado de template0 precisa ser limitado separadamente aos quatro logins de serviço. Não reaplicar service-grants.sql sobre a restauração. O teste usa contas sintéticas e valida a troca de senhas em TCP. Não usar esses scripts para restaurar dados reais.

### Imagem descartável do conjunto de serviços

O T6 usa scripts/services.Dockerfile com um contexto privado montado por scripts/check-services-image.sh no Linux x86_64. A imagem compartilha a revisão e as dependências das quatro entradas. Cada execução escolhe um único processo. Sem comando explícito, mostra apenas a versão do Node. O contexto inclui Node e bibliotecas locais, BUILD, package.json, dist e dependências de execução. O SQL permanece no estágio de instalação.

O teste confere os arquivos da aplicação contra o manifesto autenticado e compara os arquivos instalados de /app antes e depois da construção. Node, bibliotecas do host e dependências instaladas são insumos locais. A assinatura do pacote não autentica a imagem resultante. O teste usa rede desativada, raiz somente leitura e UID 10001. Não publica imagem ou porta. A validação funcional com banco e navegador ocorre fora dessa imagem. A entrega ao Hermes ainda exige confiança independente sobre os artefatos e definição da rede autorizada.

### Conferência da imagem com o banco restaurado

Depois da verificação sem rede, o T6 reutiliza o ID da imagem em quatro execuções separadas de --check-config. Cada execução compartilha o namespace de rede do PG17 descartável de destino, alcança o banco pelo loopback interno na porta 5432 e recebe somente a configuração da sua entrada e o login sintético correspondente. Essa etapa não acrescenta portas publicadas. O namespace do banco não garante bloqueio de saída. O teste não define a topologia de homologação. A conferência termina antes da escuta de serviços, da manutenção e da entrega SMTP.

### Fila e coletor na imagem local

No retorno à candidata, o T6 inicia o coletor com escopo no loopback do namespace do PostgreSQL descartável e fornece a porta atribuída à fila. Cada serviço usa seu próprio contêiner com raiz somente leitura. O painel, a ingestão e o Chromium continuam no host de teste. A entrega sintética fica no coletor local. Este teste não usa Brevo nem valida exposição HTTPS.

### HTTP interno da imagem

O T6 também executa os quatro processos em contêineres simultâneos após o ciclo de eventos. Painel e ingestão usam portas dinâmicas de loopback no namespace do PG17 sintético. O painel recebe um tmpfs privado para a chave efêmera. A sonda Node roda no próprio contêiner administrativo. Não há mapeamento de portas dos serviços. O ensaio não cobre roteamento externo, TLS ou túnel SSH. O Chromium usa a ingestão no host. A sonda interna envia um novo evento sintético e sua retransmissão diretamente à imagem.

### Limites do ensaio HTTPS local
O resumo administrativo mostra os destinos persistidos de cada função. Se os dois endereços selecionados têm a mesma origem, uma única indisponibilidade pode atingir ambos. Origens diferentes ainda podem depender da mesma infraestrutura. O cadastro não habilita tráfego.

A prova TLS de tests/https-loopback.test.ts usa uma autoridade de teste explicitamente confiada apenas pelo cliente sintético. O servidor temporário aceita somente sondas de saúde internas. Esse ensaio não configura TLS dos serviços, nem comprova o funcionamento de ingresso, certificado público, distribuição ou ingestão de eventos em HTTPS. Manter o painel fora das rotas públicas.

### Distribuição e ingestão por dois nomes TLS sintéticos

O processo de ingestão pode abrir um segundo listener em 127.0.0.1. Omitir todas as variáveis abaixo para manter apenas HTTP. Para o ensaio, fornecer as quatro no ambiente exclusivo de ingestão.

| Variável | Uso |
| --- | --- |
| `INGESTION_TLS_HOSTS` | Dois nomes distintos em minúsculas, sem portas, caminhos ou espaços, como `a.example.test,b.example.test`. Só são aceitos nomes sob `.test`. |
| `INGESTION_TLS_PORT` | Porta HTTPS exclusiva ou 0 para escolha automática. O serviço imprime a URL HTTP e depois a porta TLS. |
| `INGESTION_TLS_CERT` | Caminho do certificado PEM vigente, com os dois nomes explícitos no SAN, sem depender de curinga. |
| `INGESTION_TLS_KEY` | Caminho da chave PEM correspondente, fora do pacote e legível apenas pela conta de ingestão. |

Executar `--check-config` antes da partida. Depois, testar cada nome com cliente sintético, confiança explícita na CA de teste e conexão ao loopback sem alterar DNS. Verificar SNI, nome do certificado e `Host` com o mesmo nome e porta efetiva. Conferir os quatro GETs em `/assets/{bootstrap,legacy}/v{1.0.0,1.1.0}.js` contra `dist/browser/integrity.json`. Em `/events`, esperar 204 para OPTIONS válido e 202 para POST JSON autorizado de até 4096 bytes. Usar um identificador inédito por host e verificar a observação e a tarefa correspondentes no PG17. Rejeitar SNI desconhecido, Host trocado, origem alheia, rotas privadas e sondas no listener TLS. A prova integrada está em `tests/https-origin-flow.test.ts`.

Os dois nomes chegam à mesma instância. O par de origens das páginas continua HTTP em loopback. O ensaio demonstra distribuição e ingestão no processo local. A visita completa em sites HTTPS próprios, o ingresso externo, a independência física dos destinos e a entrega de alertas externos dependem de desenvolvimento ou validação adicional com Hermes e autorização do proprietário.

## Homologação HTTPS por proxy reverso • M5 #153

Configure dois destinos de distribuição dos scripts de navegador e ingestão dos eventos. Os nomes `scripts-a.exemplo.test` e `scripts-b.exemplo.test` são exemplos. Defina com o proprietário as duas origens autorizadas das páginas, original e cópia de teste, antes de iniciar o perfil abaixo. Use origens HTTPS canônicas com domínio, sem caminho, barra final, porta explícita, credenciais ou parâmetros. O cadastro de destinos HTTPS no painel é planejamento e não configura o proxy.

### Isolamento e banco

- Manter PG17, painel e serviços em um namespace privado dedicado e compartilhado, sem rede do host. Cada processo usa o próprio login em `DATABASE_URL`, com banco e portas em `127.0.0.1`. O proxy precisa alcançar o loopback desse namespace por um caminho privado aprovado. O localhost de outro namespace não alcança esses listeners.
- Usar o banco PG17 exclusivo e o artefato autenticado da revisão final. Em banco vazio, aplicar `scripts/migrate-services.sh` às migrações verificadas 001–032, com o papel proprietário de migração e seleção explícita de banco via `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` e `PGPASSFILE` privado. Se o banco já estiver em 032, conferir revisão, permissões e backup inicial. Esta alteração não acrescenta migração e o instalador de banco vazio não deve ser reaplicado.
- Separar proprietário de migração, painel, ingestão, fila e, se usado, coletor sintético. Usar `scripts/service-grants.sql` como matriz de privilégios do T6. Os papéis `t_*` e seus dados são de testes. Mapear as concessões às identidades de homologação sem executar a fixture sobre esse banco. O papel de recibos restrito recebe apenas acesso à função de confirmação, com proprietário sem login e escopo da instalação e da cópia definidos. O login de migração fica separado dos processos.
- Manter o painel em loopback e acessá-lo somente pelo túnel SSH com MFA. Fornecer `ADMIN_USERNAME` e `ADMIN_PASSWORD` por configuração privada. Não encaminhar painel, PG17, SMTP nem `/live` e `/ready` pelo ingresso.

### Cadastro e partida

1. Definir `HOMOLOGATION_ORIGINS` igualmente no painel, ingestão, fila e coletor, se usado. O formato é o par ordenado de origens `https://original.exemplo.test,https://copia.exemplo.test`. Os valores são exemplos. Sem essa variável continua em vigor o perfil de laboratório em loopback.
2. Com `DATABASE_URL` do painel, executar `npm run start:admin -- --check-config` e iniciar o painel privado. Em Projetos, cadastrar o projeto ativo usando a origem original que o painel apresenta. Criar a instalação nesse projeto e guardar os UUIDs retornados. O vínculo consulta a associação e a origem original persistidas. A origem da cópia deve coincidir com o valor aprovado na configuração dos processos.
3. Após o cadastro, fornecer ao painel, à ingestão, à fila e ao coletor sintético o mesmo `SERVICE_BINDING` com exatamente quatro campos. Gerar as quatro configurações a partir de uma única referência aprovada, com UUIDs em minúsculas. Reiniciar o painel privado e conferir projeto, instalação e as duas origens no cartão da instalação. Sem vínculo, o painel permite o cadastro inicial e omite o cartão de vínculo. Com vínculo divergente, o painel recusa a partida. O relatório autenticado confirma somente o vínculo do painel. Não atesta publicação nem o estado dos demais processos.
4. No coletor HTTPS, usar `RECEIPT_MODE=scoped` e conferir que o escopo restrito do banco corresponde à instalação e à cópia. O coletor verifica a associação ao projeto e a origem sem privilégios adicionais. A verificação de projeto ativo cabe ao painel, à ingestão e à fila. Executar `--check-config` nos quatro processos antes da partida. Definir `INGESTION_INSTALLATION_ID` e `WORKER_INSTALLATION_ID` com o UUID da instalação e `INGESTION_COPY_ORIGIN` e `WORKER_COPY_ORIGIN` com a origem da cópia.

```json
{"project":"<UUID do projeto>","installation":"<UUID da instalação>","original":"https://original.exemplo.test","copy":"https://copia.exemplo.test"}
```

5. Selecionar um dos dois transportes abaixo. Em ambos, configurar `INGESTION_TLS_HOSTS=scripts-a.exemplo.test,scripts-b.exemplo.test`. Definir `INGESTION_PORT` para o listener interno de ingestão e saúde, em porta diferente da de encaminhamento. O proxy deve encaminhar o `Host` canônico externo sem porta explícita, inclusive sem `:443`. Cabeçalhos `Forwarded` e `X-Forwarded-*` não selecionam escopo ou destino.

| Transporte até a ingestão | Variáveis adicionais | Requisito para o proxy |
| --- | --- | --- |
| TLS recriptografado | `INGESTION_TLS_PORT`, `INGESTION_TLS_CERT`, `INGESTION_TLS_KEY` | Validar certificado vigente com os dois nomes explícitos no SAN. Enviar SNI e `Host` iguais ao destino público. |
| TLS terminado no proxy, upstream HTTP privado | `INGESTION_PROXY_PORT` | Usar somente o listener dedicado de loopback. Encaminhar `Host` canônico e manter as três variáveis de TLS da aplicação ausentes. O certificado externo fica no proxy. |

6. Usar `npm run start:ingestion -- --check-config` antes de iniciar a ingestão. Para o transporte SMTP sintético, configurar `WORKER_SMTP_PORT`. Se usar o coletor, conferir seu escopo com `RECEIPT_MODE=scoped`, executar `npm run start:receipts -- --check-config` e iniciar o coletor antes da fila. Aplicar `npm run start:worker -- --check-config` antes da fila. Usar as rotas internas de saúde do painel e da ingestão para verificar a prontidão. No encerramento, parar a fila antes do coletor.

### Rotas e critérios

Encaminhar apenas GET dos quatro arquivos em `/assets/{bootstrap,legacy}/v{1.0.0,1.1.0}.js` e OPTIONS/POST para `/events` e `/v1/observations` (compatibilidade). Não reescrever o `Origin` do navegador. As observações precisam usar `context: "https"`, o UUID da instalação e a origem exata do cabeçalho HTTP. A configuração, o `Host`, a origem e a instalação divergentes são recusados. A verificação da instalação no painel pode mostrar as duas origens configuradas. Usar apenas páginas e eventos de homologação autorizados.

Conferir os arquivos contra `dist/browser/integrity.json`, observar 204 no preflight, 202 no POST e processamento da tarefa da instalação. Repetir para ambos os destinos com identificadores inéditos. Conferir que as rotas privadas ficam indisponíveis no encaminhamento. A prova com proxy e domínios reais cabe ao Hermes; os ensaios de código utilizam nomes .test e PG17 descartável.

Cabeçalhos do navegador não comprovam publicação de uma cópia. Neste perfil HTTPS, observações são processadas pela fila sem confirmar incidentes a partir desses cabeçalhos. A visita completa com redirecionamentos de página e CTA, o kit de visita do laboratório e as provas de chegada continuam em escopo separado. Para voltar a uma revisão anterior, suspender o ingresso e conferir a compatibilidade do perfil e do banco conforme “Retenção, backup e retorno N−1”.

### Limites do contrato de navegador na homologação

Os dois nomes de distribuição em `INGESTION_TLS_HOSTS` devem ser distintos entre si e de ambas as origens de páginas em `HOMOLOGATION_ORIGINS`. O processo de ingestão rejeita sobreposição inclusive em `--check-config`. Verifique o par e o vínculo antes de encaminhar tráfego.

| Módulo ESM | Exportação nomeada | Caminho de evento |
| --- | --- | --- |
| `/assets/bootstrap/v1.0.0.js` | `bootstrap` | `/v1/observations` |
| `/assets/legacy/v1.0.0.js` | `legacy` | `/v1/observations` |
| `/assets/bootstrap/v1.1.0.js` | `bootstrap` | `/events` ou compatibilidade |
| `/assets/legacy/v1.1.0.js` | `legacy` | `/events` ou compatibilidade |

A importação não inicia uma visita. As funções recebem o UUID da instalação, a URL do endpoint e a lista de origens permitidas. Na versão 1.1.0 há um quarto argumento opcional para o caminho do laboratório. Os módulos 1.0.0 e 1.1.0 exigem HTTP em loopback. Uma resposta 200 ao baixar o módulo ou 202 a um evento de teste não demonstra uma visita de navegador em HTTPS.

O heartbeat de sessão em `/v1/sessions/heartbeat` é interno. As rotas de execução de página e CTA pertencem ao laboratório. Não encaminhe essas rotas pelo listener de distribuição. Uma cópia em domínio desconhecido está fora do par autorizado. Não inferir sua ausência pela falta de eventos. Verificar apenas em páginas próprias autorizadas, com controles independentes para página e CTA, sem alterar a navegação diante de falha ou ausência de autorização.

### Observação HTTPS 1.2.0 em homologação

No perfil optativo com vínculo válido, permitir GET nos dois caminhos abaixo e OPTIONS e POST em `/events`. Preservar Host e Origin. A ingestão gera ESM por host e origem de página do par autorizado. Respeitar `Vary: Origin` e `Cache-Control: no-store`. Esses módulos fazem parte do código da ingestão e ficam fora do manifesto estático de `dist/browser` e do kit local.

| Caminho | Exportação assíncrona | Fonte |
| --- | --- | --- |
| `/assets/bootstrap/v1.2.0.js` | `bootstrap(installationId)` | runtime |
| `/assets/legacy/v1.2.0.js` | `legacy(installationId)` | legacy |

Usar um host de distribuição distinto para cada fonte, permitido em `script-src` e `connect-src`. Importar e chamar separadamente com o UUID público da instalação. A importação sozinha não emite. Cada módulo no documento principal tenta um único envio ao próprio host. A função retorna `Promise<boolean>` com verdadeiro apenas para 202 e `accepted: true`. Isolar falhas de importação e manter a navegação normal. Sem caminho, sessão ou heartbeat.

Origin, UUID e aceite do evento não comprovam publicação. Antes de habilitar incidentes, falta uma atestação autenticada de publicação da cópia autorizada vinculada a projeto, instalação, origem, caminho e artefato, com validade, revogação e proteção contra repetição. Manter ações HTTPS desativadas até haver autorização, decisão e prova de execução independentes para página e CTA.
