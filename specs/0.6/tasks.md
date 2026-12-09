# 0.6: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao fim de cada fase.

## Fase A: tokens, fontes e tema

- [x] **T01** Tailwind v4, `src/styles.css` com os tokens claro/escuro do `design/design-system.html`,
  fontes Fontsource e classes de tipografia.
  · feito quando: tokens iguais ao protótipo e fontes servidas pelo app · prova: C-01, C-02
- [x] **T02** Tema por cookie (`light` | `dark` | `system`), lido no SSR, script mínimo no `<head>`
  para `system`, função de troca que grava o cookie.
  · feito quando: os três casos de C-03 · prova: C-03

## Fase B: componentes

- [x] **T03** shadcn com Base UI (`components.json`), componentes da spec em `src/shared/ui/`
  ajustados aos tokens, helper do axe, testes DOM, página `/_dev/ui` só em desenvolvimento.
  · feito quando: cada componente com teste e axe, botão só com tokens · prova: C-04, C-05

## Fase C: casco

- [x] **T04** Casco desktop: `src/shared/components/app-shell/`, layout `src/routes/_authed.tsx`,
  páginas provisórias (`/`, `/textos`, `/ouvir`, `/ajustes`), menu recolhível com cookie no SSR.
  · feito quando: C-06 · prova: C-06
- [x] **T05** Casco celular: barra inferior; axe nos dois temas.
  · feito quando: C-07 e C-08 · prova: C-07, C-08

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | comparação dos tokens; busca de cor fora de `styles.css` | feito (Fase A) |
| C-02 | HTML/CSS gerado sem domínio externo; classes de tipografia | feito (Fase A) |
| C-03 | `curl` com cada cookie; teste DOM da troca | feito (Fase A) |
| C-04 | testes DOM + axe de `shared/ui` | feito (Fase B) |
| C-05 | leitura das variantes do botão | feito (Fase B) |
| C-06 | `curl` com `sidebar=collapsed`; teste DOM do menu | feito (Fase C) |
| C-07 | teste DOM da barra inferior | feito (Fase C) |
| C-08 | `pnpm gate` e `pnpm gate:all` | feito (Fase C) |

## Despachos

- 2026-12-09: Fase A (T01–T02) ao implementador (Sonnet)
