# Matriz de aceite
- T1 Vitest + PostgreSQL real. Esquema v1, nulo/vazio/ausente, origem com porta, subdomínio e slug, projeto trocado, colisão de ID, limites, migrações e expurgo.
- T2 Playwright em original e cópia sintética controlada. Runtime sozinho, Legacy sozinho com Core bloqueado, ambos em ordens invertidas, file e srcdoc. Comparar campos efetivamente recebidos por fonte. Validar endpoint, alias desativado, versão anterior, timeout, resposta inválida, navegação e CTA intactos. Inspecionar bundle por segredos.
- T3 Reprocessar em paralelo 100 visitas, reiniciar worker e simular falha SMTP com caixa local. Um incidente confirmado por projeto/host, um alerta inicial, novo host independente, conflitos preservados e sessões incertas sem inflação. Confirmar publicação em domínio não autorizado com uma fonte válida. Não confirmar por hostname forjado, ausente ou execução local.
- T4 E2E sem painel aberto até persistência. Depois autenticar, validar filtros, instalação, evidências e auditoria. Conferir IP de conexão e de hospedagem distintos, click ID e URL sintéticos, ausência explícita de campos e remoção de segredos. Negar acesso público, sessão expirada e CSRF. Testar teclado e mobile.
- T5 Direto desconhecido não vira pago. Exercitar limites 0 e 100%, destinos autorizados, política desativada e reversão. Dez cliques × 2% × R$100 = R$20 estimados.
- T6 Restaurar em banco isolado, comparar contagens, verificar readiness e ausência de alertas repetidos, reverter imagem. Medir latência e tamanho JS contra baseline M1.

## #153 • Aceite integrado do exemplo

Em tests/preview-example.test.ts o Chromium abre as duas rotas locais, espera a aceitação de Runtime e Legacy e testa os destinos padrão. Sem recarregar a cópia, o teste altera os percentuais pelo repositório do painel e verifica página apenas para pago e CTA apenas para orgânico. Durante a pausa de `/vendas`, a raiz continua funcionando em outra aba. A retomada ocorre sem recarga. O banco confirma um único vínculo de sessão. O teste confere a ocorrência, suas quatro evidências e uma única entrega SMTP local. A execução usa os controles de teste. Não demonstra intervenção automática em visitas comuns nem entrega externa.

## T6 • Primeira etapa local

Após a suíte de integração encerrar, scripts/check.sh envia pg_dump diretamente ao pg_restore dentro do PostgreSQL 17 temporário. Compara cada tabela pública por contagem e resumo ordenado do conteúdo, incluindo duplicatas, e cada sequência por valor e estado de uso. O MD5 serve apenas para comparar dados sintéticos. Em seguida inicializa a API compilada e consulta /ready no banco restaurado. A comparação pressupõe ausência de escritas. O ensaio não verifica permissões de produção, recuperação entre servidores, exclusões posteriores ao backup, reenvio pelo worker nem rollback de versão.

## #153 • Cobertura de sessões

Validar vínculo ativo com as duas fontes, agrupamento entre páginas, expiração antes da limpeza, evidências sem vínculo e filtros no banco. Confirmar no painel que a taxa permanece indisponível na ausência de resultados de ações.

## #153 • Tráfego sintético e restauração de pacote

traffic-scope.test.ts verifica a leitura de oito percentuais intermediários, estabilidade da decisão no mesmo escopo, rejeição de categoria inválida e ausência de writes adicionais ou renovação de sessão. traffic-matrix.test.ts usa no Chromium os dois botões para cada uma das quatro categorias. O teste exige conteúdo e URL do destino a 100%, bloqueio explicado a 0% e alerta único. A prova vale apenas para o ensaio explícito.

scripts/check.sh também compara dois pacotes produzidos independentemente a partir do mesmo HEAD, verifica o manifesto interno e executa o teste do pacote em restore_check. A suíte regular exercita os arquivos de trabalho. O ensaio do pacote exige que as mudanças da aplicação estejam em um commit.

## T6 • Exclusão definitiva no laboratório

A suíte PG17 cria um projeto arquivado e uma página arquivada de outro projeto, com registros dependentes sintéticos. A aplicação exclui esses alvos pelo contrato real, usando UUID e revisão das fixtures. O teste rejeita a geração anterior e exige correspondência do snapshot posterior antes de ligar serviços. Procura os prefixos UUID de teste em todas as tabelas públicas e verifica a irmã e sua instalação. A verificação roda na origem, no banco restaurado e após o retorno de versão. O banco antigo de controle nunca recebe aplicações ou workers e é descartado com o contêiner.

## #153 • Visita comum com regras habilitadas
Em tests/ordinary-active.test.ts, o Chromium visita a cópia sem injetar sessão. As duas fontes devem compartilhar uma sessão. O motor seleciona as duas ações com o cenário sintético sem sinais, sem confirmar execução. No primeiro teste explícito de CTA, o Playwright recebe o 303 real do servidor sem seguir o destino e interrompe a resposta antes da entrega ao navegador. A segunda tentativa recebe o 303 e chega ao endereço correto com HTTP 503 gerado uma única vez no servidor de teste. A terceira exige 200, URL e conteúdo do checkout esperado. O Dashboard permanece sem taxa e a caixa local mantém só um alerta.

## M5 • Verificação de pacotes do laboratório

Execute `node --test scripts/lab-signature.test.mjs` para conferir a saída binária, mudança de revisão, bit alterado, chave alheia, PEM concatenado, chave privada apresentada ao verificador e assinatura modificada ou truncada. As recusas não podem liberar bytes em stdout. O T6 em `bash scripts/check.sh` usa chaves novas, dois arquivos assinados e três instalações independentes. A retomada de N deve reler o mesmo pacote após N−1, preservar as exclusões e não disparar SMTP.

## M5 • Imagem sem portas publicadas

No T6, verify-image.mjs confere processo, rede, montagens e conteúdo antes de inicializar a aplicação. verify-image-http.mjs verifica os diagnósticos das duas páginas, arquivos privados do painel, chave 0600, rejeição de /report anônimo e prontidão. O ensaio retira SELECT de lab_app em jobs somente no banco descartável e exige /live 200 e /ready 503. Restabelece a leitura, exige /ready 200 e repete as verificações HTTP no mesmo contêiner. A parada por SIGTERM exige código zero.

O ensaio da fila insere uma observação sintética da página original enquanto a conta de execução não consegue ler jobs. Exige uma tarefa pendente durante a falha e concluída em até vinte consultas após devolver SELECT, sem incidente nem alerta.

O T6 executa o mesmo binário em sete condições isoladas antes do teste positivo. Sem DATABASE_URL, sem servidor PostgreSQL, com migrações até 027, com a coluna cta_checked_at renomeada, com o gatilho observation_insert renomeado, sem linha de geração ou sem SELECT em jobs, exige saída 1, diagnóstico fixo, stdout vazio, remoção da chave sintética e zero projetos. As renomeações ocorrem só no PG17 descartável e são revertidas antes da partida normal.

O banco descartável passa pela leitura do esquema com lab_app antes de retirar a única linha de recovery_generation. O T6 confirma que a partida recusada deixa a tabela vazia e que a migração 028 restabelece o contrato de leitura. Antes de iniciar a aplicação e durante o processamento, has_table_privilege verifica a perda e a restituição efetiva de SELECT sobre jobs. A geração criada no ensaio não serve para autenticar backups.

Na cópia anterior à exclusão, verify_generation deve devolver 1 ao comparar UUIDs válidos divergentes e 2 para uma referência inválida ou uma geração ausente. A consulta que comprova ausência deve ter sucesso. O ensaio verifica novamente a origem e mantém a cópia defeituosa fora da aplicação.

No T6, os dois arquivos de pg_dump passam por scripts/check-backup.mjs antes da criação do destino. O ensaio rejeita alteração de um bit, truncamento e troca de geração. Um fragmento assinado pelo próprio ensaio passa na verificação criptográfica e deve ser recusado pelo pg_restore em leitura sem conexão. O arquivo completo precisa passar pela mesma leitura antes da restauração transacional. Somente os dois destinos de teste no contêiner marcado anticlone.t6=synthetic são aceitos. Rodar os sete testes de contrato com node --test scripts/backup-integrity.test.mjs.

O T6 cria uma tabela com uma única linha 77 no lugar do índice endpoint_history_recent. Exige erro 1 de pg_restore ao criar esse índice e confirma que o controle sem transação carregou projetos e a geração. No destino transacional, verify-rollback.sql exige a sentinela intacta e nenhuma outra relação ou rotina pública. Após mover a sentinela para t6_fixture, repete a restauração no mesmo destino, verifica a linha preservada e o índice válido. A comparação de estrutura rejeita o controle parcial e exige igualdade com a origem antes e após o ensaio N → N−1 → N. A comparação de dados e sequências permanece independente.

O T6 cria structure_probe a partir de template0 no PG17 descartável. A lista scripts/restore-column-cases.sql contém rótulo e DDL separados por uma barra vertical e é lida pelo check.sh. Dez alterações de coluna, uma mudança de ordem e nove alterações de sequência devem mudar o resumo individualmente, com rollback entre casos. Recriar a última coluna com a mesma definição deve preservar o resumo. Os limites fixos de link_probe evitam que a troca de tipo seja detectada apenas por mudança do máximo. owner_probe testa a troca da coluna proprietária, além do caso de vínculo novo. As sondagens ficam fora dos arquivos de backup.

O T6 monta uma segunda imagem scratch com apenas diagnostic.js em dist. Confere recusa de configuração com parâmetros e falta de leitura em jobs. No mesmo processo alterna prontidão 200, 503 e 200 via privilégios por coluna, mantendo /live. Verifica ausência de CORS, chave e portas auxiliares, bloqueio de observações e heartbeat, encerramento com código zero e tabelas de aplicação vazias antes de iniciar o laboratório.

A resolução de pacotes e o resumo da árvore são testados com node --test scripts/diagnostic-deps.test.mjs scripts/diagnostic-tree.test.mjs. No T6, o script de verificação recebe via stdin o mesmo código de resumo usado no host. O teste exige confirmação explícita de conteúdo e isolamento para cada imagem e a contagem de pacotes do diagnóstico. O laboratório mantém a montagem temporária da chave. O diagnóstico deve iniciar sem /app/.local e continuar sem esse diretório ao perder e recuperar a leitura da fila.

O T6 exige igualdade binária entre dois pacotes de diagnóstico, confirma a recusa de chaves cruzadas nos dois sentidos sem liberar bytes e testa um arquivo sintético excedente após a extração. A suíte scripts/diagnostic-signature.test.mjs usa também a mesma chave e os mesmos bytes nos dois perfis para isolar o efeito do domínio. O teste de imagem compara os arquivos com o inventário e confere novamente o conteúdo de /app dentro do contêiner.

No T6 #192, o diagnóstico inicia na ordem N → N−1 → N em restore_check com papel próprio. Após cada parada o ensaio exige saída zero, nenhuma conexão do papel e o SHA-256 inicial das linhas e sequências. Em outro cluster descartável, alterar uma linha e consumir o primeiro valor de uma sequência devem mudar o resumo em etapas distintas. A partida com UUID fora da versão 4 deve falhar sem imprimir detalhes.

O T6 #193 concede cada permissão de escrita isoladamente em PG17 descartável e exige recusa inicial sanitizada. Durante a execução, UPDATE(status) herdado deve tornar /ready indisponível com /live saudável. Revogar a permissão deve recuperar /ready sem reinício.

No #194 os dois leitores executam scripts/check-reader.sql sob SET ROLE. Somente insufficient_privilege (42501) satisfaz cada controle negativo. A concessão temporária de tabela usa o grupo de teste para preservar as permissões por coluna. A leitura herdada do payload deve tornar /ready indisponível até a revogação.

Em restore_check, o T6 executa verify-removal.sql e removal-controls.sql na mesma sessão. Cada marcador em JSON aninhado deve disparar AC001. Pausar a página irmã deve disparar AC002. Outros erros interrompem o ensaio. O rollback precede a comparação integral com a origem e a busca é repetida após o retorno de versão.

No T6 #196, o cluster descartável recusa conexões novas ao banco postgres após validação do arquivo. A sessão de manutenção usa template1 para restabelecer o acesso. A verificação exige a falha de conexão prevista nas duas etapas, destino vazio e restauração posterior bem-sucedida.

O #197 usa recovery_witness e restore_offline somente no contêiner descartável do T6. O mesmo fluxo com geração anterior deve falhar sem criar o destino. Com geração atual, comparar dados e sequências com o resumo prévio e executar verify-removal.sql. A indisponibilidade afeta apenas conexões novas ao banco postgres. Os testes de referência podem rodar com node --test scripts/recovery-reference.test.mjs.

No #198, confirmar no T6 a recusa do backup antigo autenticado antes da criação do destino. O ensaio seguinte deve restaurar os bytes atuais devolvidos pelo verificador, comparar a geração e conferir os resíduos.

No #199 uma restauração válida vira a réplica de exclusão. Outra restauração sofre mudança de geração após a conferência dos dados. Exigir uma página excluída, divergência assinada, datallowconn falso, zero sessões de cliente e conexão recusada.

No #200, confirmar no T6 o encerramento da sessão de teste no PG17. A espera sintética dura no máximo 60 segundos. Expiração espontânea, ausência de confirmação em cinco segundos ou cliente remanescente invalidam o teste.

No #201 conferir a recusa específica da conexão à referência, encerramento da sessão sintética e bloqueio. Após a retomada, confirmar OIDs diferentes, ausência de clientes no banco anterior e recusa de conexão ao nome restore_quarantine.

No #202 autenticar a prova original antes de injetá-la na conferência seguinte. Exigir recusa específica, bloqueio de conexões e nova tentativa de acesso à quarentena após recuperação.

No #203 exigir confirmação de prontidão de cada cluster. Conferir IDs distintos, rótulo de teste e rede desabilitada da referência. Perda de acesso e retomada usam o segundo cluster. O encerramento tenta limpar ambos e conserva a falha original.

## T6 #204
scripts/check.sh executa scripts/check-witness-roles.sql no PG17 descartável. Exigir recusa de escrita pelo leitor, de INSERT mesmo parcial, de alteração de singleton, DELETE e TRUNCATE por ambos. Publicar como witness_publisher, desfazer até o savepoint e conferir a geração como witness_reader e em nova conexão após rollback.

## T6 #205
Um ShareLock segura duas conexões até pg_locks registrar dois PIDs esperando RowExclusiveLock na tabela da referência. Exigir sucesso dos processos, exatamente um RETURNING, recusa da base vencida e releitura independente. Limites de 10 s no SQL e 15 s no processo. A barreira é exclusiva do teste.

## T6 #206
A resposta da primeira escrita é ignorada. A repetição e a publicação atrasada devem retornar zero linhas. Conferir em conexões independentes que a geração permanece a da exclusão, o banco desatualizado fica bloqueado e a sessão de prova é encerrada.

## T6 #207
Na publicação da exclusão exigir XID numérico, geração provisória exata e estado aborted. Esperar até 40 ciclos de 25 ms somente durante in progress. Recusar estado ausente ou committed. Validar leitura independente antes de retomar a publicação.

## T6 #208
Exigir has_column_privilege falso, psql com saída 3 e SQLSTATE 42501. Conferir encerramento da sessão de prova, recusa de nova conexão, recuperação da leitura e isolamento do banco reader_quarantine após nova restauração.

## T6 #209
Registrar pg_postmaster_start_time antes do reinício. Exigir mudança do início do processo, system_identifier estável, mesma geração sem republicação e repetição dos controles de privilégios. Aguardar prontidão por TCP interno em até 30 tentativas.

## T6 #210
Conferir que a assinatura anterior é válida na geração original e recusada na geração pós-exclusão. Restaurar o dump novo em transação única. Comparar SHA-256 de dados e sequências com a réplica antes do dump, exigir ausência da página e presença do projeto com sua instalação. Repetir recusas de conexão nas três quarentenas e no destino obsoleto.

## T6 #211
Verificar a etiqueta witness, rede none, identificador do cluster e geração. Localizar a sessão pela consulta marcada, papel e PgSleep, reconferir o XID e reiniciar apenas a referência com SIGKILL. Exigir falha do cliente sem timeout, XID aborted e leitura da geração intacta. Prazos de 45 s SQL e 50 s no processo restritos ao escritor interrompido.

## T6 #212
Exigir transação committed para a linha da geração de exclusão antes e após a segunda queda, com o mesmo xmin. A atualização em curso deve abortar. Em seguida restaurar o novo backup sem a página excluída, conferindo dados, sequências, instalação e isolamento das quarentenas.

No T3 de pausa, reconciliar um recibo antes da confirmação SMTP é válido. Exigir um único envio, recibo da tentativa vinculada à instalação e igualdade entre sent_at e receipt_at quando a via for receipt.

## T5 #213
Em tests/active-metrics.test.ts, reutilizar deliberadamente um hash em duas origens da mesma instalação, expirar uma e executar duas limpezas. Conferir vínculos restantes e evidências sem vínculo, inclusive outro projeto. Antes da correção a métrica caiu de três sessões para duas.

## T5 #214
Em tests/session-ingestion.test.ts reduzir a validade da sessão sintética para uma hora e conferir o vencimento exato após dois reenvios. Manter a linha bloqueada até observar duas conexões da fixture aguardando o upsert. Liberar a retransmissão e o evento Legacy inédito e conferir renovação por 24 horas. Duplicatas e conflitos subsequentes preservam esse prazo.

## M5 #153 • Retomada246
Após o encerramento dos quatro serviços em scripts/check-services.sh, restaurar o dump completo de services_check em services_restored criado de template0 em outro cluster PG17 descartável. Não reaplicar grants. Comparar o conteúdo sintético de public, sequências e escopo do coletor. Exigir recibo único, função com proprietário sem login e caminho de pesquisa fixo, operações representativas dos quatro papéis e recusa 42501 de escrita direta pelo coletor. A comparação usa o mesmo resumo do T6 de restauração. Criar os papéis no destino antes da restauração e conferir ACLs com check-restored-acl.sql. Antes do dump, o dono do banco de teste exclui o projeto sintético arquivado de restore-project.sql pelo build local. Conferir rotação da geração e ausência dos marcadores no destino. Reiniciar os quatro processos com senhas novas no segundo cluster e repetir as recusas 42501. Exigir login novo, cartão no Chromium, seis evidências no detalhe e oito jobs, com quatro evidências e seis jobs na origem. Preservar token e horário do recibo. Não comprova exclusão pelo painel restrito, entrega externa ou troca de versão.

## M5 #153 • Instalação247
Executar node --test scripts/check-release.test.mjs e bash scripts/test-migrate-services.sh. O segundo requer cliente psql, pg_isready e Docker para PG17 descartável. Verificar recusa de conjunto incompleto, sessão concorrente, trava ocupada, falha ao final da 032 sem tabelas residuais e recusa de repetição. O ensaio check-services usa a distribuição assinada, testa assinatura de outro perfil, link assinado e destino existente, prepara o diretório novo e inicializa services_check com as migrações da distribuição. Não aponta para a VPS.

## M5 #153 • Retorno248
A partir de clone com histórico, compilar a revisão atual e a referência 218bf94 em pacotes services-local. O T6 assina e instala cada um em diretório próprio e recupera o banco apenas uma vez. Com os mesmos papéis e dados, alternar os quatro processos do candidato para a referência e de volta ao diretório candidato. Manter as origens das páginas e a sessão do navegador. A cada visita comparar os dois módulos recebidos por GET com os arquivos da revisão ativa e exigir POSTs 202.

No banco restaurado exigir 8, 10 e 12 jobs concluídos, respectivamente, sem mudança na geração ou retorno do projeto apagado. Verificar o mesmo recibo e uma única ocorrência até a troca terminar. Encerrar a ocorrência sintética e confirmar em duas novas visitas que o total chega a 16 jobs e duas entregas locais distintas. A origem deve conservar apenas um recibo. Os dois pacotes iniciais usam os mesmos serviços e esquema 032. Atualizar a referência somente após revisão da compatibilidade das mudanças futuras. Não é reversão de esquema nem teste de entrega externa.

## M5 #153 • Prontidão249
No T6 do pacote candidato, antes do login, exigir 200 em /live e /ready e 401 em /projects. Revogar e devolver separadamente SELECT em installation_https e UPDATE em projects no banco descartável. Para cada revogação esperar 503 em /ready e 200 em /live. Após o GRANT exigir recuperação no mesmo processo. Conferir no-store, ausência de cookie e corpo mínimo. No Chromium validar a configuração com credenciais e a ausência das rotas na prévia. A referência 218bf94 não implementa as sondagens.

## M5 #153 • Ingestão250
Em scripts/verify-services.mjs, confirmar no mesmo processo da ingestão independente a transição de /ready de 200 para 503 e retorno a 200, sem perda de /live. Revogar e devolver separadamente INSERT(event_id) em jobs, UPDATE(expires_at) em active_session_links e DELETE em execution_attempts. Conferir JSON exato. Após as sondagens o mesmo processo deve receber os eventos do ensaio T6.

### Pré-instalação251
Executar o T6 de scripts/check-services.sh na revisão commitada. Antes de abrir o painel, conferir que --check-config encerra com OK sem criar a chave. Depois do cadastro, executar as quatro entradas com os respectivos logins, sem saída de erro nem novos jobs, alertas ou tentativas. Recusar argumento desconhecido no worker, origem de cópia igual à original e usuário sem senha. Preservar os testes de inicialização sem argumentos e retomada após recuperação.

### Recuperação252

No candidato limpo, testar configuração parcial, pré-instalação e início com senha, login em Chromium, troca de senha após reinício, invalidação de sessão e saída. Exigir ausência da chave temporária e manter o ensaio por chave em separado. Na recuperação, comparar identificadores dos clusters, recusar as quatro senhas anteriores (28P01) e testar a recusa de conexão de um quinto login válido (42501).

### ACL253
Executar o T6 do conjunto em dois PG17 descartáveis. Comparar por nome os proprietários e as permissões de esquemas, tabelas, vistas, sequências, colunas e rotinas em public e receipt_service. No destino, retirar UPDATE(description) de t_ingest em transação, exigir diferença de conteúdo e exigir igualdade após ROLLBACK. A ACL do banco e as associações dos papéis têm controles separados em check-restored-acl.sql.

### Origem254
No T6 do conjunto, encerrar o pool de services_check após a restauração. Antes de retomar os serviços e após cada versão, conferir zero sessões, conexões desabilitadas e recusa TCP com SQLSTATE 55000. Reabrir em finally e reconferir seis jobs, quatro evidências e uma tentativa na origem. O banco postgres do cluster original fica disponível ao controlador do teste. Não simula queda do host.

### Imagem255
No T6 de scripts/check-services.sh, conferir o contexto isolado do pacote services-local após a instalação. Exigir mesma árvore de arquivos em /app, UID/GID 10001, raiz somente leitura, somente loopback, nenhuma capacidade efetiva e NoNewPrivs. Cada entrada deve carregar e recusar --check-config sem ambiente com código 1, stdout vazio e mensagem própria no stderr. Falha de importação não satisfaz esse contrato.

### Imagem256
Com o PG17 restaurado, executar na mesma imagem verificada o --check-config de admin, ingestão, coletor com escopo e fila. Cada processo usa seu login restrito no destino. Exigir status zero, OK e stderr vazio. Manter a verificação negativa sem rede e o ciclo funcional do pacote separado. Remover a imagem descartável ao fim do conjunto.

### Fila257
Na última passagem da candidata pelo banco restaurado, rodar o coletor e a fila em dois contêineres da imagem candidata. Exigir porta dinâmica do coletor, prontidão da fila, processamento até 16 eventos e duas ocorrências com recibos locais distintos. Confirmar no painel os dois aceites e conferir que o primeiro token e horário de recibo permanecem intactos. Parar fila antes do coletor e exigir saída zero dos dois.

### HTTP258
No T6, depois dos dois aceites locais, encerrar painel e ingestão do host e iniciar os equivalentes da imagem com fila e coletor ainda ativos. Conferir /live e /ready nas duas entradas, /projects ausente na ingestão e privado no painel, autenticação com chave efêmera do tmpfs, projeto restaurado, dois aceites, logout recusado sem CSRF, saída com CSRF e recusa do cookie anterior. Enviar duas vezes o mesmo evento sintético à imagem, exigir dois 202, exatamente 17 jobs, uma evidência correspondente e apenas duas tentativas de notificação. A sonda por stdin só devolve OK em caso de sucesso.

### Confiança259
No estágio local de scripts/check-services.sh, usar o par efêmero do ensaio e uma assinatura válida do perfil services-local. Alterar um dígito da impressão do PEM e exigir código 1. Referências truncadas ou vazias exigem código 2. Em todos os negativos exigir erro específico, stdout vazio e ausência de release e resíduos temporários. Com a referência correta, exigir instalação da candidata. A revisão anterior mantém a chamada de cinco argumentos.

### Homologação264
Executar tests/https-loopback.test.ts com OpenSSL, PG17 descartável e Node 24. O cliente conecta apenas a 127.0.0.1 e verifica o nome .test contra certificado efêmero. A sonda usa HTTPS até um servidor de teste e Fastify inject até a aplicação. Conferir recusa sem confiança e com nome errado, filtro de método, caminho, Host e Origin e prontidão 503 após arquivamento. Nenhuma resolução externa ou instalação de certificado no sistema. Em Chromium, conferir a separação entre rascunho e destinos HTTPS salvos em 360 px.

Em tests/https-installations-flow.test.ts, preservar o rascunho de A ao salvar e recarregar B no mesmo projeto. Validar os dois destinos e o aviso de origem comum mesmo em caminhos diferentes. Em tests/https-loopback.test.ts, cruzar os dois nomes e certificados independentes e fechar o primeiro listener antes de reconferir o segundo. Ambos usam a mesma aplicação de teste. Em tests/https-destination.test.ts, testar o validador compartilhado por painel e servidor.

### Conflito265
Executar tests/https-plan.test.ts e tests/https-conflict-flow.test.ts com PG17 sintético. Na corrida entre gravações da mesma revisão, somente uma pode persistir por inteiro. Em duas sessões Chromium, o 409 exige consultar a revisão atual e preservar o rascunho. As escolhas de descartar ou manter não devem gravar. A substituição exige nova ação explícita de salvar. Se a consulta falhar, bloquear a gravação até a leitura ser concluída.

Repetir o conflito após manter o rascunho, antes do POST final, para comprovar que uma terceira gravação também exige nova decisão. Simular a remoção da linha somente no banco descartável e conferir o retorno ao cadastro vazio por escolha explícita. Verificar foco e ausência de links nos valores em comparação.

### M5 #153 • Prontidão do painel e cadastro manual
No T4 de installation-link-flow, separar o vínculo da instalação da disponibilidade da página. Em 360 px, confirmar que /vendas em outro projeto mantém CTA manual após reabrir, sem consulta de descoberta, kit visível ou autorização de GET do kit. No projeto conectado, verificar /oferta manual e manter o controle positivo do kit. Em cta-discovery-flow, confirmar os três links da página servida.

No T6 de check-services, retirar e devolver individualmente as escritas das páginas, pausas, CTAs e históricos de política no banco sintético. Exigir /live 200 e /ready 503 durante a revogação e /ready 200 após a devolução. Pela sessão privada do projeto ativo, criar página, editar CTA e salvar políticas com taxas distintas. Conferir 403 sem CSRF, 409 por revisão vencida e ausência de gravação parcial. Com a origem indisponível, comparar os dados persistidos em cada login após restauração e troca de versão. O ensaio verifica configuração e recuperação. A execução de redirecionamentos continua coberta separadamente no laboratório.

### M5 #153 • Recebimento e imagem de homologação
Executar `python3 -I scripts/test-remittance.py` para os casos sintéticos de integridade, nomes, tipos, limites e manifesto sem extração. O T6 executa essa suíte e confere a revisão OCI da imagem descartável contra BUILD e HEAD. Confere por ID os quatro contêineres da aplicação em execução, o namespace do PG17 sintético, 1 CPU, 512 MiB e 128 PIDs por contêiner. O ensaio local usa porta efêmera do banco em loopback para o controlador de testes. Não comprova túnel SSH, MFA, comunicação externa ou capacidade de produção.

### Origem268 • M5 #153
No segundo build do conjunto T6, exigir recusa do SHA anterior sem dados em stdout e comparar o arquivo da revisão corrente com o pacote padrão services-local. O verificador offline requer cache npm já preenchido. Em checkout descartável, conferir também a recusa de referência simbólica, caminho de cache relativo e empacotador local alterado.

O ensaio de ingestão HTTPS usa POST /events com certificado efêmero e conexão HTTP local ao processo Fastify, sem DNS externo. Confere instalação, origem, vínculo e fila, replay idempotente e divergência. Os endereços das páginas seguem em HTTP de loopback. A prova não cobre distribuição externa de scripts, navegação real ou ativação do cadastro HTTPS.

### M5 #153 • Distribuição269
O T3 de browser-assets exige o conjunto completo antes da abertura de portas e preserva os bytes validados quando a cópia em disco muda. O verificador do pacote também compara os quatro arquivos com a representação de integrity.json gerada por compat.mjs. Qualquer mudança de formato deve considerar as versões de retorno. A assinatura da revisão continua obrigatória para distribuição autorizada.

Em https-assets-flow, os dois proxies TLS efêmeros aceitam somente GET das quatro rotas versionadas. Comparar os bytes brutos, SHA-256 e tipo JavaScript com o build e negar autoridade divergente, query, POST, versão desconhecida e rotas privadas. Desligar o primeiro e testar o segundo. Esta prova não usa os endereços externos do cadastro nem executa scripts no navegador.

M5 #153 Aceite270. Após build e migrações 001–032 em PG17 descartável, executar `node_modules/.bin/vitest run tests/{service-binding,https-origin-flow}.test.ts`. As duas entradas compiladas aceitam apenas vínculo válido e ativo. A ingestão atende dois nomes .test por TLS no loopback. O teste confere os quatro módulos por nome, CORS, POST e persistência de observação e job, além de recusas de SNI, autoridade e escopo. O T6 exige vínculo no pacote com papéis restritos. A prova de TLS usa o processo compilado, sem afirmar ingresso público ou execução das políticas em sites HTTPS externos.

M4C #153 • Em PG17 sintético após build, executar `tests/https-modules-flow.test.ts` com Chromium e `tests/https-origin-flow.test.ts` para o proxy. Conferir emissão por fonte, concorrência, isolamento de falhas, recusa fora do par e consumo sem incidente. O navegador usa interceptação local. O transporte TLS é exercitado separadamente.
