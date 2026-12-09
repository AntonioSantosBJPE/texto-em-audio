# 0.3: Processo dos agentes

Porte: médio · Cumpre: arquitetura.md §7 (Instruções, Papéis e modelos, Fluxo por porte, Decisões e lições)

## Objetivo

Instruções curtas para que qualquer sessão (orquestrador, implementador, verificador, Haiku)
trabalhe no projeto sem reler a arquitetura inteira: onde fica cada coisa, como se entrega e
o que não se negocia.

## Fora

Regras de áreas que ainda não existem em código (banco, auth, design no código) ganham só o
que a arquitetura já decidiu; detalhes entram quando a entrega da área chegar (0.4, 0.6, 0.7).
Sem agente de telas e sem skill de performance (não há necessidade ainda).

## Decisões

- Inspiração: `../../task-door-workspace/.claude` e `CLAUDE.md` (≈ 470 linhas no total).
  Meta aqui: menos que isso. Nada é copiado sem caber nas decisões deste projeto.
- `conformance` é um agente (Haiku) chamado pelo orquestrador, não um slash command.
- Idioma: instruções em português; nomes de arquivos, agentes e skills em inglês.
- Regras por área com `paths:` no frontmatter, para carregar só quando o agente mexe na área.
- O "como" de cada regra cita a seção da `arquitetura.md` que é o "porquê", sem repetir a justificativa.

## Entregáveis

- `CLAUDE.md` (≤ 50 linhas): mapa de pastas e documentos, comandos (`pnpm gate`, `gate:all`,
  `test:*`, `dev`), fluxo de entrega por porte, inegociáveis (gate verde em todo commit, sem
  `--no-verify`, decisões só com o dono, commits em Conventional Commits em português com
  Co-Authored-By, nada de segredo no repositório).
- `.claude/rules/`:
  - `frontend.md` (`src/routes/**`, `src/features/**`, `src/shared/**`): rota só monta tela;
    estado no lugar certo (§4); `ensureQueryData` + `useSuspenseQuery`; proibido buscar com
    `useEffect`; formulários TanStack Form + Zod; shadcn e tokens; fronteiras.
  - `server.md` (`src/server/**`, `**/*.server.ts`): server functions com `authed` e Zod;
    toda consulta filtra por `userId`; eventos só acrescentam e com ID do cliente (§5);
    UUID v7, `timestamptz`, ms inteiros (§2); logs sem segredo.
  - `testing.md` (`**/*.test.ts`, `**/*.dom.test.tsx`, `**/*.db.test.ts`): três camadas e o
    que vai em cada; "este teste falharia se o comportamento estivesse errado?"; teste lento
    é defeito; sem mock do que é nosso no banco.
  - `design.md` (`design/**`, `src/**/*.tsx`): protótipo em `design/telas` é a referência;
    tela muda primeiro no protótipo; princípios do `design/README.md`.
- `.claude/agents/`:
  - `implementer.md` (model sonnet): lê spec, tasks e regra da área; um commit por tarefa com
    gate verde; para e relata após duas tentativas vermelhas; relatório com provas.
  - `verifier.md` (model sonnet): contexto novo; confere cada critério rodando a prova; mutação
    manual nos testes centrais; classifica achados (bloqueia / deveria corrigir / observação);
    não altera arquivos versionados.
  - `conformance.md` (model haiku): compara o diff com as regras da área e o protótipo; lista
    divergências com arquivo:linha; não julga gosto.
- `.claude/skills/deliver/`: `SKILL.md` com o fluxo (porte → spec → tasks → despacho →
  verificação → correções → merge com o ok do dono) e modelos `templates/spec.md` e
  `templates/tasks.md` no formato usado em `specs/0.1` e `specs/0.2`.
- `specs/LESSONS.md`: formato de lição (data, entrega, o que aconteceu, o que mudar) e a regra
  "repetiu em duas entregas → vira regra ou script, com o ok do dono".

## Critérios

- **C-01** `CLAUDE.md` existe, ≤ 50 linhas, e todo caminho e comando citado existe
  (conferido à mão na verificação).
- **C-02** Cada arquivo de `.claude/rules/` tem `paths:` válidos e nenhuma regra contradiz a
  `arquitetura.md` (verificador lê as duas).
- **C-03** Os três agentes têm frontmatter válido (`name`, `description`, `model`, e `tools`
  quando restringe) conforme a documentação do Claude Code; o verificador e o conformance não têm
  ferramenta de escrita.
- **C-04** A skill `deliver` tem frontmatter válido e os dois modelos; uma spec escrita pelo
  modelo tem as mesmas seções das specs 0.1 e 0.2.
- **C-05** Total de linhas de `CLAUDE.md` + `.claude/**/*.md` menor que o do task-door (472).
- **C-06** `pnpm gate:all` verde (Biome ignora `.md`, mas nada pode quebrar).
