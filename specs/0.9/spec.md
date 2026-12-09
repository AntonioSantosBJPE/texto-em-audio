# 0.9: CI no GitHub Actions

Porte: pequeno · Cumpre: arquitetura.md §7 (Gates: CI), backlog 0.9

## Objetivo

Todo PR e todo push na `main` rodam no GitHub o que o fechamento de entrega roda localmente:
`gate:all`, e2e, gitleaks e `pnpm audit`. A `main` só recebe merge por PR com o CI verde.

## Fora

Deploy e VPS (1.12; o fluxo de PR e a proteção podem mudar lá). Garage no CI (entra quando um
teste usar S3). Dependabot/Renovate.

## Decisões

- Gatilhos: `pull_request` e `push` na `main`. Nunca `pull_request_target`.
- `.github/workflows/ci.yml` com três jobs em paralelo, `permissions: contents: read`, actions
  fixadas por SHA de commit (com a versão em comentário):
  - `verificar`: Node do `.nvmrc`, pnpm via corepack, cache do store, Postgres 18.7-alpine como
    serviço, ffmpeg, `pnpm gate:all`.
  - `e2e`: o mesmo ambiente com o Chromium do Playwright; `pnpm e2e`; em falha, sobe
    `test-results/` e `playwright-report/` como artefato por 7 dias.
  - `seguranca`: gitleaks 8.30.1 baixado com checksum conferido, no histórico inteiro;
    `pnpm audit --audit-level high`.
- Nenhum segredo no CI: o env vem de valores de teste escritos no workflow.
- Proteção da `main` (configurada com `gh api`): merge só por PR, os três jobs obrigatórios,
  sem push direto nem force push.
- Fluxo novo: a entrega termina com push da branch e PR (resumo, critérios e provas); o merge
  é feito no GitHub depois do "sim" do dono. `CLAUDE.md` e `/deliver` mudam junto.

## Critérios

- **C-01** Um PR de teste roda os três jobs e todos ficam verdes.
- **C-02** Mutação: um PR com erro de Biome reprova `verificar`; um PR com `console.error` no
  login reprova `e2e`; um PR com um segredo falso reprova `seguranca`. As provas são descartadas
  (branch apagada, PR fechado).
- **C-03** O workflow só tem permissão de leitura, todas as actions fixadas por SHA, sem
  `pull_request_target` e sem `secrets.*`.
- **C-04** A proteção da `main` está ativa: `git push origin main` direto é recusado, e o PR sem
  os três checks verdes não pode ser mesclado.
- **C-05** `CLAUDE.md` e `.claude/skills/deliver/` descrevem o fluxo com PR; o push liberado
  vale só para as branches de entrega.
