# Painel privado
Login separado. Quatro áreas autenticadas conforme B3. Dashboard com período e projeto globais, Meus Projetos com resumo, políticas, conversões, incidentes e instalação, Incidentes com linha do tempo e evidências, Configurações com conta, rede, notificações, integrações e armazenamento.
Base de 4 px, texto 16 px, contraste AA, foco visível e controles com rótulos. Tabelas viram cartões em telas estreitas. Estados carregando, vazio, indisponível e erro separados de zero real. Usar texto e ícone para autorizado, pendente e confirmado. Exibir fonte na evidência, horário com fuso, moeda e rótulo de estimativa. Nunca apresentar atribuição incerta como fato.

## Visão geral e navegação · B3

- Alinhar cabeçalho e conteúdo em 90% da janela, até 1120 px. Usar 12 px entre controles, 16 px entre indicadores e 24 px entre grupos.
- Reservar o verde-menta sobre azul-escuro para ações e destaques. Marcar a área selecionada com `aria-pressed`, fundo e traço inferior. Manter a ordem visual igual à de Tab, controles nativos e foco âmbar de 3 px com afastamento de 3 px.
- Exibir projetos, incidentes ativos agora e aberturas no período nessa ordem, com números tabulares. Destacar ativos em âmbar apenas acima de zero. Manter o estado por escrito e separar horário UTC e identificador.
- Ao mudar filtros, retirar o resumo anterior e orientar a atualização. Durante a consulta, anunciar o carregamento. Em caso de falha, indicar nova tentativa e preservar a mensagem global. Mostrar zero e listas vazias somente após resposta válida.
- Em 1440 px, dispor cobertura e incidentes lado a lado. Até 64 rem, empilhar essas seções, mantendo os três indicadores em linha em 860 px. Até 48 rem, empilhar filtros e indicadores. Até 32 rem, empilhar a navegação e ampliar as ações dos incidentes. Em 360 px, conferir nomes longos, UUIDs e seletores sem rolagem horizontal ou corte do foco.

## Áreas autenticadas • #91

O Dashboard é a entrada após autenticação. Meus projetos contém a busca, os cartões e o cadastro. Incidentes abre a central privada. Configurações reúne as notificações e o diagnóstico do laboratório.

Abaixo de 64 rem, a navegação ocupa duas linhas de dois botões. A partir de 64 rem, a barra lateral de 224 px permanece visível durante a rolagem. A área autenticada usa até 1200 px e mantém a ordem de foco do menu. Ao voltar de um detalhe, o foco retorna ao cartão de origem, quando disponível.

## Percentuais de proteção
Agrupar os seletores por ação e incluir ação e categoria no nome acessível. Explicar o efeito de 0% e indicar que salvar não ativa redirecionamentos. Manter o rascunho em caso de conflito, focar o aviso local e liberar nova edição após recarregar. Projetos arquivados permitem consulta.

## Navegação do projeto

O projeto abre em Resumo com a situação da instalação, o próximo passo e o cadastro. Proteção reúne políticas, percentuais, origens e o ensaio local. Conversões reúne páginas e suas ofertas. Incidentes contém ocorrências e alertas. Instalação contém o código e a verificação. As cinco abas usam setas, Home e End. Apenas o painel ativo é visível e participa da navegação. Os outros permanecem montados para preservar os rascunhos.

Ao invalidar a avaliação, manter o foco no campo de edição. Se a ação em andamento perdeu o foco para o corpo da página ou o link focado desapareceu, direcionar ao aviso de atualização. Não guardar o código de teste fora do formulário.

Na aba Proteção, separar Redirecionamento de página (na visita) e Redirecionamento de CTA (no clique). Cada cartão reúne estado, destino ou acesso aos links, inclusão por tipo de tráfego e gravação própria. “Não incluir” corresponde a 0%. Os cartões ficam lado a lado quando há espaço e empilhados em telas estreitas. Em Conversões, cada link detectado identifica o mapeamento salvo e permite alterar seu destino.

O acesso “Configurar links de CTA” abre o inventário em Conversões. Se houver várias páginas, pedir a escolha da página antes de mostrar destinos. Manter um rascunho por página durante a navegação. “Gerenciar páginas” reúne cadastro, filtros, pausa e arquivo fora do inventário.
