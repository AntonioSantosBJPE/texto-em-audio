# 0.8: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** Áudios fictícios: `scripts/generate-audio.ts` (ffmpeg), `seed/audio/` com MP3, M4A
  e `manifest.json`; teste que confere o manifest com o `ffprobe`.
  · feito quando: parte de áudio do C-05 · prova: C-05
- [x] **T02** `pnpm db:seed` idempotente com `SEED_USER_EMAIL` e `SEED_USER_PASSWORD` no env
  (só fora de produção), com teste de banco.
  · feito quando: parte de seed do C-05 · prova: C-05
- [x] **T03** Playwright: config, `pnpm e2e` com build de produção e banco `app_e2e` recriado,
  migrado e semeado; falha automática em erro de console ou de CSP.
  · feito quando: C-01 e C-04 · prova: C-01, C-04
- [x] **T04** E2E de login e do casco.
  · feito quando: C-02 e C-03 · prova: C-02, C-03
- [x] **T05** `pnpm captures` (rotas logadas e arquivos de `design/telas/`, 1280/390,
  claro/escuro), saída ignorada pelo git.
  · feito quando: C-06 e C-07 · prova: C-06, C-07

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm e2e` verde; contagem de usuários do banco de desenvolvimento antes e depois | ok: `pnpm e2e` verde, app derrubado (porta 45173 livre); usuários no banco de desenvolvimento: 0 antes, 0 depois |
| C-02 | e2e de login | ok: 3 testes verdes em `e2e/login.e2e.ts` (senha errada, entrar/recarregar/sair, rota protegida com retorno) |
| C-03 | e2e do casco | ok: 4 testes verdes em `e2e/shell.e2e.ts` (desktop, 390 px, menu recolhido após recarregar, tema por cookie no HTML do servidor) |
| C-04 | mutação: um `console.error` provocado faz o e2e falhar | ok: `console.error` no login-form reprovou o teste com a mensagem do console; desfeito. O guarda também pegou, de verdade, a exceção "Variáveis de ambiente inválidas" no cliente e a violação de CSP `script-src eval` (corrigidas, ver commit) |
| C-05 | `pnpm db:seed` duas vezes; teste do manifest com `ffprobe` | áudio: ok (3 faixas x MP3/M4A, manifest bate com o ffprobe em até 50 ms, 190 KB); seed: ok (`pnpm db:seed` 2x num banco descartável: 1ª "criada", 2ª "existente", 1 usuário e 1 conta; teste de banco `seed.db.test.ts`) |
| C-06 | `pnpm captures /login /textos design/telas/textos-login-ajustes.html` | ok: 12 PNGs em `captures/2026-12-09/` (login, textos, textos-login-ajustes x 1280/390 x claro/escuro); `/textos` saiu logado (menu e título) e escuro |
| C-07 | `pnpm gate` e `pnpm gate:all` | ok: gate verde em cada commit (pre-commit); `gate:all` verde (biome, typecheck, 7 arquivos de teste sem e2e, build); Biome e typecheck cobrem `e2e/`, `playwright.config.ts` e os scripts novos |

## Despachos

- 2026-12-09: T01–T05 ao implementador (Sonnet)
