# 0.7: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [ ] **T01** Better Auth completo (sessão, cookies, origens, rate limit), `BETTER_AUTH_SECRET`
  no env, handler em `/api/auth/$`, `pnpm user:create` e `pnpm user:reset-password`.
  · feito quando: C-01 e C-05 · prova: C-01, C-05
- [ ] **T02** Middleware `authed` e check do gate exigindo a origem do `authed`; server function
  de prova com teste de banco.
  · feito quando: C-04 · prova: C-04
- [ ] **T03** `_authed` com redirecionamento, tela `/login` (protótipo), "Sair" provisório em
  `/ajustes`.
  · feito quando: C-02, C-03, C-06, C-08 · prova: C-02, C-03, C-06, C-08
- [ ] **T04** Cabeçalhos de segurança (CSP com hash ou nonce, `nosniff`, `Referrer-Policy`,
  `frame-ancestors`).
  · feito quando: C-07 e C-09 · prova: C-07, C-09

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm user:create` (ok, repetido, senha curta); `POST /api/auth/sign-up/email` | pendente |
| C-02 | teste de banco do login; teste DOM do formulário; `redirect` externo | pendente |
| C-03 | `curl` sem e com sessão nas quatro rotas e em `/login` | pendente |
| C-04 | teste de banco da server function de prova; check com `authed` de outro módulo | pendente |
| C-05 | `pnpm user:reset-password` e sessões | pendente |
| C-06 | tentativas erradas até 429 | pendente |
| C-07 | cabeçalhos em `pnpm build && pnpm start`; Chrome sem erro de CSP | pendente |
| C-08 | "Sair" e sessão no banco | pendente |
| C-09 | `pnpm gate` e `pnpm gate:all` | pendente |

## Despachos

- 2026-12-09: T01–T04 ao implementador (Sonnet)
