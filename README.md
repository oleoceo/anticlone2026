# AntiClone Personal

A primeira entrega implementa a ingestão de observações. Leia STATUS.md para o escopo atual e ARCHITECTURE.md para o destino arquitetural.

## Verificação local
Com Node 24, npm, Docker, Bash e OpenSSL disponíveis, execute na raiz:

```sh
npm ci
npx playwright install chromium --only-shell
bash scripts/check.sh
```

O script levanta PostgreSQL 17 descartável em porta aleatória no loopback, reaplica a migração e roda os testes em banco isolado. O encerramento elimina apenas o contêiner de teste e seu volume anônimo. Caso faltem bibliotecas nativas do Chromium, use a CI em Linux.

## Serviço local
Use um banco de desenvolvimento dedicado. Configure DATABASE_URL no ambiente, sem registrar o valor. Aplique db/001.sql com psql no banco selecionado, execute npm run build e npm start. O servidor escuta em 127.0.0.1 porta 4310. GET /live verifica o processo e GET /ready consulta o esquema. POST /v1/observations exige instalação cadastrada. O teste tests/ingestion.test.ts exemplifica provisionamento sintético, repetição e envio via navegador. Não exponha este serviço de desenvolvimento à internet.
