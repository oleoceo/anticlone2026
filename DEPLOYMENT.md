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
