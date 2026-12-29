# Nuvora · landing de homologação

Página estática de um produto fictício. Servir o conteúdo de `landingpage/` na raiz do site de teste. O checkout demonstrativo em `/checkout/` confirma visualmente a navegação do CTA, sem formulários, venda ou captação de dados. Preserve caminhos relativos ao copiar todos os arquivos para a segunda origem HTTPS autorizada.

## Configuração do navegador

Na cópia estática preparada para a publicação, substitua o conteúdo de `protection-config.js` por uma configuração pública da instalação de homologação. Preserve o mesmo arquivo na cópia autorizada. O arquivo versionado desativa a integração para que o conteúdo possa ser revisado em isolamento.

```js
export default {
  installationId: "<UUID público da instalação exclusiva desta landing>",
  version: "1.2.0",
  allowedOrigins: ["https://original.exemplo.test", "https://copia.exemplo.test"],
  bootstrapOrigin: "https://scripts-a.exemplo.test",
  legacyOrigin: "https://scripts-b.exemplo.test",
};
```

O carregador compara origens HTTPS canônicas e exatas, sem porta explícita, e usa destinos distintos para Runtime (export `bootstrap`) e Legacy (export `legacy`). O adaptador está preparado para o contrato ESM 1.2.0. Cada fonte importa seu módulo versionado e recebe somente o UUID público da instalação. Cada módulo envia para `/events` no host do qual foi importado. O retorno da fonte representa apenas o aceite da observação, sem sessão, heartbeat ou execução de políticas. A configuração, os nomes reais e o vínculo da instalação são fornecidos pelo canal operacional da homologação. Não colocar tokens, senhas ou chaves na pasta publicada.

Ative a configuração somente depois de revisar e aprovar a CI dos módulos HTTPS 1.2.0 e confirmar as rotas nos dois destinos. As versões de navegador anteriores restringem a coleta ao laboratório. O HTML, as imagens e o checkout demonstrativo funcionam sem a integração.

## Matriz de aceite

- Cadastrar projeto ativo e instalação exclusivos. Manter as origens original e cópia explicitamente autorizadas para o ensaio e fora dos destinos de distribuição. Evitar reaproveitar dados de outro projeto.
- Conferir certificado, SNI e Host em cada destino. Conferir o módulo versionado e aguardar a ingestão aceita e registrada para cada fonte no navegador da origem original e da cópia de teste.
- Confirmar no painel que as observações e qualquer incidente pertencem somente à instalação de teste. A visita numa origem não informada fica fora do vínculo. Um cabeçalho de origem não comprova a publicação de uma cópia.
- Ensaiar políticas de página e de CTA separadamente quando seus contratos HTTPS estiverem disponíveis. Para página, verificar navegação sem clique. Para CTA, manter página pausada e clicar no botão para verificar a chegada. Repetir com cada ação pausada e confirmar que a outra conserva sua configuração. Os botões principais usam o mesmo destino demonstrativo `/checkout/`. A página não implementa redirecionamentos de proteção por conta própria.
- Publicação do HTML, ativação da ingestão e validação em hosts reais pertencem à homologação autorizada. A base estática não é um checkout comercial e não deve receber tráfego de vendas.

As fotografias de produto e campanha são originais, geradas por imagem para a marca fictícia Nuvora.
