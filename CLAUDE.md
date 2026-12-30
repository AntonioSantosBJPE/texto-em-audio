# Texto em Áudio

App de estudo de idiomas por texto e áudio (TanStack Start, Node 24, pnpm, TypeScript 7, Biome, Vitest).
Código e pastas em inglês; interface, URLs, documentos e commits em português.

## Onde está cada coisa

- `ideia.md` produto · `arquitetura.md` decisões técnicas (o porquê) · `backlog.md` entregas.
- `specs/<entrega>/spec.md`, `design.md` (quando há decisão técnica) e `tasks.md` por entrega; `specs/LESSONS.md` lições.
- `design/` protótipos HTML (`design/telas`) e `design/README.md` (princípios, navegação).
- Alias `@/` aponta para `src/`. Testes ficam ao lado do código: `*.test.ts`, `*.dom.test.tsx`, `*.db.test.ts`.
- Primeiro passo: Node 24 (`.nvmrc`) e `pnpm install` (liga o hook do git).
- `src/` routes, features, domain, server, shared (mapa na arquitetura §1).
- `scripts/gate.ts` o gate · `.githooks/pre-commit` gitleaks + gate.
- `.claude/rules/` o como por área (carregam sozinhas) · `.claude/agents/` papéis · `.claude/skills/deliver/` fluxo.

## Comandos

- `pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm format` · `pnpm typecheck`
- `pnpm gate` (Biome, typecheck, testes afetados; 120 s) · `pnpm gate:all` (suíte inteira + build)
- `pnpm e2e:lanes <arquivo> <arquivo>` e2e das áreas mexidas, em até quatro filas (a suíte inteira é do CI)
- `pnpm test` · `pnpm test:unit` · `pnpm test:dom` · `pnpm test:db`

## Fluxo de entrega (arquitetura §7)

Use `/deliver`. Porte pequeno: código + gate. Médio: spec curta + tarefas, dono aprova o plano.
Grande: spec, plano por fases, verificação por fase. Uma branch por entrega.
Design técnico (T00, `design.md`) só quando há decisão de estado, concorrência ou contrato. Verificação no tamanho do risco.
PR em rascunho desde o primeiro lote.
A entrega termina com push da branch e PR (resumo, critérios e provas); o merge é no GitHub, depois do "sim" do dono.
Orquestrador (Opus) não lê código; implementador e verificador são Sonnet; Haiku faz conformance.
Opus no lugar do Sonnet só com autorização do dono.

## Inegociáveis

- Gate verde em todo commit. Nunca `--no-verify`. Não afrouxe TypeScript nem Biome para passar.
- Decisão de produto ou arquitetura só com o dono; `ideia.md` e `arquitetura.md` só com autorização.
- Merge em `main` só com o "sim" do dono, por PR com o CI verde. Push só das branches de entrega, nunca da `main`; antes de cada push, `gitleaks git --redact` (o repositório é público).
- Commits em Conventional Commits, em português, terminando com a linha `Co-Authored-By` do modelo que escreveu.
- Nenhum segredo no repositório (só `.env.example`); gitleaks barra no hook.
- Regra nova no gate só depois de lição repetida em duas entregas (`specs/LESSONS.md`), com prova.
- Tela muda primeiro no protótipo e volta para aprovação.
- Cópia ou worktree do projeto faz a própria instalação (`pnpm install --frozen-lockfile`); nunca ligue nem copie o `node_modules` de outra pasta.
- Comentário só para o porquê não óbvio.
