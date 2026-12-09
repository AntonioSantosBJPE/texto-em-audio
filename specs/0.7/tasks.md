# 0.7: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** Better Auth completo (sessão, cookies, origens, rate limit), `BETTER_AUTH_SECRET`
  no env, handler em `/api/auth/$`, `pnpm user:create` e `pnpm user:reset-password`.
  · feito quando: C-01 e C-05 · prova: C-01, C-05
- [x] **T02** Middleware `authed` e check do gate exigindo a origem do `authed`; server function
  de prova com teste de banco.
  · feito quando: C-04 · prova: C-04
- [x] **T03** `_authed` com redirecionamento, tela `/login` (protótipo), "Sair" provisório em
  `/ajustes`.
  · feito quando: C-02, C-03, C-06, C-08 · prova: C-02, C-03, C-06, C-08
- [x] **T04** Cabeçalhos de segurança (CSP com hash ou nonce, `nosniff`, `Referrer-Policy`,
  `frame-ancestors`).
  · feito quando: C-07 e C-09 · prova: C-07, C-09

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm user:create` (ok, repetido, senha curta); `POST /api/auth/sign-up/email` | ok: `user:create` (ok, repetido, senha curta) e `POST /api/auth/sign-up/email` 400; teste de banco |
| C-02 | teste de banco do login; teste DOM do formulário; `redirect` externo | ok: teste de banco do login, teste DOM do formulário, `safeRedirect`; Chrome: `//evil.com` e `https://evil.com` vão a `/` |
| C-03 | `curl` sem e com sessão nas quatro rotas e em `/login` | ok: `curl` 307 com `Location` nas quatro rotas sem sessão; 200 com sessão; `/login` com sessão 307 a `/` (dev e build) |
| C-04 | teste de banco da server function de prova; check com `authed` de outro módulo | ok: teste de banco do middleware (401 sem sessão, `userId` com sessão); check reprova `authed` local ou de outro módulo |
| C-05 | `pnpm user:reset-password` e sessões | ok: CLI de ponta a ponta (antiga 401, nova 200, sessão aberta cai) e teste de banco |
| C-06 | tentativas erradas até 429 | ok: teste de banco (5 erros, 6ª 429); Chrome mostra a mensagem de muitas tentativas |
| C-07 | cabeçalhos em `pnpm build && pnpm start`; Chrome sem erro de CSP | ok: cabeçalhos em `pnpm build && pnpm start`; Chrome headless sem erro de CSP, tema aplica, login e navegação funcionam; inline sem nonce é bloqueado |
| C-08 | "Sair" e sessão no banco | ok: `sign-out` zera o cookie e a sessão some do banco (antes 1, depois 0); teste de banco |
| C-09 | `pnpm gate` e `pnpm gate:all` | ok: `pnpm gate` 5,2 s e `pnpm gate:all` 5,4 s |

## Despachos

- 2026-12-09: T01–T04 ao implementador (Sonnet)
