# 0.6: Design system no código

Porte: grande · Cumpre: arquitetura.md §1 (Pastas: `shared/ui`, `shared/components`), §4 (tema e
menu por cookie), §6 (CSP: nada de fonte ou script de terceiros) · Design: `design/README.md`
(Etapas 1 a 3), `design/design-system.html`, navegação dos protótipos em `design/telas/`

## Objetivo

Os tokens, as fontes, os componentes base do shadcn (sobre Base UI) e o casco do app (menu
lateral recolhível no desktop, barra inferior no celular) no código, com tema claro/escuro
lido no servidor, para que as telas da Fase 1 só montem conteúdo.

## Fora

Login e proteção das rotas (0.7: aqui o layout `_authed` existe sem checar sessão); mini-player
(1.4); telas de produto; navegação da Fase 2/3; comparação de capturas com o protótipo (0.8 traz
o script; a 0.8 reconfere o casco).

## Decisões

- Tailwind v4 pelo `@tailwindcss/vite`; tokens só em `src/styles.css` (`:root` e `.dark`), com
  os nomes do shadcn e os próprios (`--highlight`, `--highlight-soft`, `--phase-*`) e os valores
  exatos do `design/design-system.html`; `@theme inline` expõe as cores ao Tailwind.
- Fontes auto-hospedadas pelo Fontsource (variáveis): Literata, Instrument Sans, JetBrains Mono;
  nada de Google Fonts (CSP da §6).
- shadcn com Base UI (`components.json`, estilo com Base UI da versão instalada do CLI),
  componentes gerados em `src/shared/ui/` e ajustados aos tokens. Nesta entrega: `button`
  (primário caqui, contorno, fantasma, perigo), `input`, `label`, `card`, `separator`, `tooltip`,
  `badge` (tag), `toggle-group` (controle segmentado) e `kbd`. Ícones: `lucide-react`.
- Tema: cookie `theme` = `light` | `dark` | `system` (padrão `system`). O servidor lê o cookie e
  põe `class="dark"` no `<html>` quando `dark`; em `system`, um script inline mínimo no `<head>`
  aplica a classe antes da pintura (sem piscar), e o CSP da 0.7 o libera por hash.
- Menu lateral: cookie `sidebar` = `expanded` | `collapsed`, lido no SSR (sem salto ao carregar).
- Casco em `src/shared/components/app-shell/` e layout `src/routes/_authed.tsx` (a 0.7 acrescenta
  a checagem de sessão). Itens do MVP: Hoje (`/`), Textos (`/textos`), Ouvir (`/ouvir`),
  Ajustes (`/ajustes`), cada rota com uma página provisória só com o título. Celular: barra
  inferior; desktop: barra lateral recolhível por botão discreto no topo direito do menu, só
  ícones quando recolhida.
- Ponto de quebra celular/desktop: 620 px, o único `@media` dos protótipos (`max-width:620px`, em
  `design-system.html`). Celular até 620 px; desktop a partir de 621 px (variante `desk:` do Tailwind,
  `--breakpoint-desk: 621px` em `styles.css`).
- Os componentes de `shared/ui` são gerados pelo CLI e depois ajustados aos tokens e ao estilo do
  projeto (a regra "não edite" vale depois desse ajuste).
- Estado desabilitado: opacity 50%, porque o design system não define esse estado.
- Acessibilidade: `axe-core` nos testes DOM do casco e da página de exemplo (helper em
  `src/shared/lib/test/axe.ts`); contraste não é medido no happy-dom e fica para as capturas.
- Página `/_dev/ui` (só em desenvolvimento) com todos os componentes nos dois temas, para
  conferência visual contra `design/design-system.html`.

## Versões (exatas, ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| tailwindcss | 4.3.5 |
| @tailwindcss/vite | 4.3.5 |
| shadcn (CLI, dev) | 4.23.1 |
| @base-ui/react | 1.9.0 |
| lucide-react | 1.85.0 |
| class-variance-authority | 0.7.1 |
| clsx | 2.1.1 |
| tailwind-merge | 3.7.3 |
| tw-animate-css | 1.4.0 |
| @fontsource-variable/literata | 5.3.0 |
| @fontsource-variable/instrument-sans | 5.3.0 |
| @fontsource-variable/jetbrains-mono | 5.3.0 |
| axe-core | 4.14.1 |
| @testing-library/user-event (dev) | 14.6.14 |

Pacote que o CLI do shadcn pedir além destes: versão estável mais nova com ≥ 7 dias, relatada.

## Fases

- **A. Tokens, fontes e tema** (T01–T02): C-01, C-02, C-03.
- **B. Componentes** (T03): C-04, C-05.
- **C. Casco** (T04–T05): C-06, C-07, C-08.

Verificação ao fim de cada fase.

## Critérios

- **C-01** Todo token de `design/design-system.html` (claro e escuro) existe em `src/styles.css`
  com o mesmo valor; nenhum outro arquivo define cor (busca por `#hex`, `rgb(`, `oklch(` fora
  de `styles.css` e `shared/ui` vazia).
- **C-02** As três fontes carregam do próprio app (nenhuma requisição a domínio externo no HTML
  ou CSS gerado); leitura em Literata 20px/1.8, interface em Instrument Sans, números em
  JetBrains Mono, por classes utilitárias documentadas em `styles.css`.
- **C-03** Tema: com cookie `theme=dark`, o HTML do SSR já vem com `class="dark"`; com `light`,
  sem; com `system` ou sem cookie, o script do `<head>` decide pelo `prefers-color-scheme`.
  Trocar o tema grava o cookie (teste DOM) e não recarrega a página.
- **C-04** Cada componente de `shared/ui` tem teste DOM: renderiza, responde a teclado onde há
  interação (botão, toggle-group, tooltip) e passa no axe.
- **C-05** As variantes do botão usam só tokens (`bg-primary` etc.); o caqui aparece só na
  variante primária.
- **C-06** Casco no desktop: menu lateral com os quatro itens, item atual marcado
  (`aria-current="page"`), botão de recolher com rótulo acessível; recolhido mostra só ícones
  com tooltip; o estado vem do cookie no SSR (HTML do servidor já recolhido com
  `sidebar=collapsed`).
- **C-07** Casco no celular: barra inferior com os quatro itens, sem menu lateral (teste DOM
  com viewport estreito ou classes responsivas conferidas).
- **C-08** `pnpm gate` e `pnpm gate:all` verdes, dentro do orçamento; axe sem violações no
  casco nos dois temas.
