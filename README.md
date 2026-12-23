# Texto em Áudio

App web para estudar inglês com textos e áudio: leitura frase a frase com tradução, prática de escuta e revisão do que já foi estudado.

**Estado atual:** a fundação está pronta (entregas 0.1 a 0.8: banco, autenticação, armazenamento de áudio, testes, e2e e capturas). As funcionalidades do produto vêm a partir da 1.x, conforme o [backlog](backlog.md).

## Stack

TanStack Start (React 19), TypeScript, Tailwind CSS 4, Drizzle ORM com PostgreSQL, Better Auth, armazenamento S3 (Garage), Biome, Vitest e Playwright.

## Como rodar localmente

Pré-requisitos:

- Node 24 (versão em `.nvmrc`) e pnpm, ativado por corepack (`corepack enable`)
- Docker, para o PostgreSQL e o Garage locais
- ffmpeg, apenas para gerar os áudios de exemplo
- gitleaks, para o hook de pre-commit

Passos:

```sh
pnpm install
cp .env.example .env      # preencha os valores vazios; nada de segredo real no git
docker compose up -d
pnpm storage:init         # cria o bucket e imprime as chaves S3 para o .env
pnpm db:migrate           # aplica as migrações
pnpm db:seed              # dados de exemplo e conta de desenvolvimento
# ou: pnpm user:create    # cria só um usuário
pnpm dev
```

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm gate` | Biome, typecheck e testes afetados (rápido) |
| `pnpm gate:all` | Suíte inteira e build |
| `pnpm test` | Testes unitários, de DOM e de banco |
| `pnpm e2e e2e/<arquivo>.e2e.ts` | Um arquivo de ponta a ponta (Playwright); a suíte inteira roda no CI |
| `pnpm e2e:lanes <arquivo> <arquivo>` | Vários arquivos de ponta a ponta em até quatro filas ao mesmo tempo |
| `pnpm captures` | Capturas de tela dos protótipos |
| `pnpm lint` | Biome e verificações do repositório |
| `pnpm typecheck` | Checagem de tipos |

## Organização do repositório

- [`ideia.md`](ideia.md): o produto e o ciclo de estudo
- [`arquitetura.md`](arquitetura.md): decisões técnicas e o porquê
- [`backlog.md`](backlog.md): entregas planejadas
- [`design/`](design/): protótipos HTML das telas e princípios de design
- [`specs/`](specs/): spec e tarefas de cada entrega, mais as lições aprendidas

O projeto é desenvolvido com agentes de IA (Claude Code), seguindo uma spec por entrega e um gate de qualidade (lint, tipos e testes) obrigatório em todo commit.

## Licença

Ainda não definida.
