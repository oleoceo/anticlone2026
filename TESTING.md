# Matriz de aceite
- T1 Vitest + PostgreSQL real. Esquema v1, nulo/vazio/ausente, origem com porta, subdomínio e slug, projeto trocado, colisão de ID, limites, migrações e expurgo.
- T2 Playwright em original e cópia sintética controlada. Runtime sozinho, Legacy sozinho com Core bloqueado, ambos em ordens invertidas, file e srcdoc. Comparar campos efetivamente recebidos por fonte. Validar endpoint, alias desativado, versão anterior, timeout, resposta inválida, navegação e CTA intactos. Inspecionar bundle por segredos.
- T3 Reprocessar em paralelo 100 visitas, reiniciar worker e simular falha SMTP com caixa local. Um incidente confirmado por projeto/host, um alerta inicial, novo host independente, conflitos preservados e sessões incertas sem inflação. Sem confirmação só por falta de host.
- T4 E2E sem painel aberto até persistência. Depois autenticar, validar filtros, instalação, evidências e auditoria. Negar acesso público, sessão expirada e CSRF. Testar teclado e mobile.
- T5 Direto desconhecido não vira pago. Exercitar limites 0 e 100%, destinos autorizados, política desativada e reversão. Dez cliques × 2% × R$100 = R$20 estimados.
- T6 Restaurar em banco isolado, comparar contagens, verificar readiness e ausência de alertas repetidos, reverter imagem. Medir latência e tamanho JS contra baseline M1.
