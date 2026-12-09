# 0.5: Gate, parte 2

Porte: médio · Cumpre: arquitetura.md §1 (Gates), §6 (Server functions)

## Objetivo

O gate reprova duas falhas que passam despercebidas na revisão: schema do Drizzle alterado sem
migração, e server function sem o middleware `authed` ou sem validação Zod dos dados.

## Fora

O middleware `authed` em si (0.7): aqui o script só exige que ele seja usado. Regras de
estilo (componentes, tokens, chaves de consulta, tamanho), que só entram com lição.

## Decisões

- **Migrações em dia:** etapa no `lint` do gate que falha se o schema em `src/server/db/schema/`
  geraria uma migração nova. O meio (`drizzle-kit check`, geração num diretório temporário e
  comparação, ou outro) é escolha do implementador, desde que não toque em `src/server/db/migrations/`
  nem no banco e caiba no orçamento. `drizzle-kit check` também roda (colisões entre migrações).
- **Server functions:** `scripts/check-server-fns.ts`, com `oxc-parser` (AST), roda no `lint`.
  Para cada chamada `createServerFn(...)` em `src/**`:
  - a cadeia precisa ter `.middleware([...])` contendo o identificador `authed`;
  - se o handler usa o argumento de dados (`data`), a cadeia precisa ter `.inputValidator(...)`
    (ou o nome da API na versão instalada do TanStack Start) com um schema Zod importado de
    `schemas.ts` ou declarado com `z.`;
  - exceções numa lista no próprio script, cada uma com arquivo, nome e motivo; exceção sem
    uso também falha.
- Erro no formato `arquivo:linha mensagem`, em português.
- Prova permanente: `scripts/check-server-fns.test.ts` (projeto `unit`) com casos que passam e
  que falham, como strings de código, sem arquivos de exemplo em `src/`.

## Versões

| Pacote | Versão |
|---|---|
| oxc-parser | 0.161.0 |

## Critérios

- **C-01** Com uma coluna nova temporária no schema e sem migração, `pnpm gate` reprova com
  mensagem que manda rodar `pnpm db:generate`; com a migração gerada, passa. Desfeito.
- **C-02** O teste do script cobre: sem `authed` → falha; com `authed` → passa; handler com
  `data` sem validador → falha; com validador Zod → passa; handler sem `data` e sem validador
  → passa; exceção listada → passa; exceção sem uso → falha; `createServerFn` importado com
  outro nome (alias) → ainda é pego.
- **C-03** Mutação: trocar a condição do `authed` no script por sempre verdadeira faz o teste
  ficar vermelho (feito e desfeito pelo implementador; refeito pelo verificador).
- **C-04** `pnpm gate` e `pnpm gate:all` verdes e dentro do orçamento.

## Limites aceitos

- A origem de `authed` não é conferida (basta o identificador no `.middleware([...])`); a 0.7 passa
  a exigir o import do módulo do middleware.
- `.middleware(variavel)` dá falso positivo (reprova mesmo com `authed` dentro): falha segura.
- A detecção de schema sem migração só lê o schema exportado por `schema/index.ts`, como o
  `drizzle.config.ts`.
