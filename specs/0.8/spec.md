# 0.8: E2E e capturas

Porte: médio · Cumpre: arquitetura.md §1 (Testes: E2E), §7 (Verificação: capturas),
§8 (Local: seed)

## Objetivo

Testes de ponta a ponta no navegador para os fluxos que só o navegador prova, um seed
reproduzível com áudios gerados, e um comando de capturas (1280/390, claro/escuro) para
comparar telas com o protótipo no fechamento de cada entrega.

## Fora

CI (0.9). Fluxos do player (entram com a 1.4 em diante). Textos no seed: as tabelas de texto
nascem na 1.2; aqui o seed cria só a conta e deixa os áudios prontos, e a 1.2/1.3 acrescentam
os três textos fictícios.

## Decisões

- Playwright com o Chromium do próprio Playwright (`pnpm exec playwright install chromium`);
  testes em `e2e/*.e2e.ts`, fora do Vitest e fora do `pnpm gate`; comando `pnpm e2e`.
  `gate:all` não roda e2e (o fechamento de cada entrega e o CI rodam).
- O e2e sobe o app de produção (`pnpm build` + `pnpm start`) numa porta própria, com um banco
  próprio `app_e2e` no Postgres de teste (tmpfs), recriado, migrado e semeado no
  `globalSetup`. Nunca usa o banco de desenvolvimento.
- `pnpm db:seed`: idempotente; cria a conta de desenvolvimento (e-mail e senha do `.env`,
  variáveis `SEED_USER_EMAIL` e `SEED_USER_PASSWORD`, só fora de produção) e, a partir da 1.2,
  os textos. O e2e usa o mesmo seed com a conta de teste.
- Áudios fictícios gerados com `ffmpeg` por `scripts/generate-audio.ts` (blocos de tom
  separados por silêncios, um bloco por frase, durações conhecidas), em MP3 e M4A, versionados
  em `seed/audio/` com um `seed/audio/manifest.json` (duração e tempos de cada bloco em ms).
  Nada do Mairo (direitos autorais). Tamanho total ≤ 1 MB.
- `pnpm captures <rota|arquivo.html>...`: captura cada alvo em 1280 e 390 px, claro e escuro,
  logado com a conta do seed quando for rota do app; arquivos de `design/telas/` abrem direto.
  Saída em `captures/<data>/<nome>-<largura>-<tema>.png` (ignorada pelo git). Para o protótipo,
  aceita um seletor ou âncora para recortar a tela certa.

## Versões (exatas, ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| @playwright/test | 1.65.2 |

## Critérios

- **C-01** `pnpm e2e` sobe o app de produção com o banco `app_e2e`, roda e derruba; termina
  verde. O banco de desenvolvimento não muda (contagem de usuários antes e depois).
- **C-02** E2E de login: senha errada mostra o erro; senha certa leva a Hoje; recarregar
  mantém a sessão; "Sair" volta ao login; rota protegida sem sessão vai ao login e, depois de
  entrar, volta à rota pedida.
- **C-03** E2E do casco: navegar pelos quatro itens no desktop e no celular (390 px); recolher
  o menu, recarregar e continuar recolhido; trocar o tema por cookie e recarregar sem piscar
  (classe `dark` presente no HTML do servidor).
- **C-04** E2E sem erro de console nem de CSP em nenhum teste (falha automática se houver).
- **C-05** `pnpm db:seed` duas vezes não duplica nada; `scripts/generate-audio.ts` gera os
  arquivos e o `manifest.json` bate com a duração real (`ffprobe`), tolerância 50 ms.
- **C-06** `pnpm captures /login /textos design/telas/textos-login-ajustes.html` gera as
  capturas esperadas (4 por alvo) e as rotas do app saem logadas.
- **C-07** `pnpm gate` e `pnpm gate:all` verdes e sem e2e; o Biome e o typecheck cobrem
  `e2e/` e os scripts novos.

## Limites aceitos

- **Tolerância do manifest.** O teste confere a duração com o `ffprobe` com tolerância de 50 ms. O MP3 tem folga
  natural de cerca de 40 ms (frames e atraso do codificador), então a tolerância não pode ser menor.
- **Rate limit fora do e2e.** O e2e manda um `x-forwarded-for` distinto por teste e não exercita o limite de
  tentativas de login; esse limite tem teste de banco.
- **Zod sem `jitless` nos scripts.** Os scripts (seed, captures, geração de áudio) não ativam o `jitless` do Zod,
  porque não há CSP lá; só o app no navegador precisa dele.
