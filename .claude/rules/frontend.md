---
paths:
  - "src/routes/**"
  - "src/features/**"
  - "src/shared/**"
---

# Frontend

O porquê está em `arquitetura.md` §1 e §4.

- A rota só monta a tela; `_authed` garante a sessão (§1). Rota não importa rota.
- Cada estado tem um lugar só (§4): servidor no Query, filtros e posição na URL (search params com Zod),
  tema e menu em cookie, player no motor de `shared/audio`, passageiro em `useState`.
- Dado do servidor: loader com `fetchQuery` e `staleTime: 0` nas telas que precisam da versão atual (Detalhe, estudo,
  edição), `ensureQueryData` nas outras; componente com `useSuspenseQuery`. Proibido buscar com
  `useEffect` + `useState`. Depois de salvar, invalide a consulta (otimista só em escutas, ajustes e palavras).
- Chaves e opções de consulta ficam em `queries.ts` da feature. Uma entidade tem uma chave só; outra feature que lê a
  mesma entidade não cria chave própria. Chave de entidade lida por duas features mora em `shared/lib` (raiz da entidade e
  uma visão por formato, como `text-keys.ts`); as features importam dali.
- Formulários: TanStack Form + Zod, o mesmo esquema do servidor (§4).
- `shared/ui` é só shadcn gerado pelo CLI. Ajuste só quando tokens, CSP, acessibilidade ou SSR pedem, com o motivo num comentário ou no
  commit; antes, veja se resolve em `shared/components`, onde ficam as peças nossas.
- Antes de criar componente, hook ou regra, procure se já existe. A segunda cópia vira peça compartilhada na mesma tarefa;
  nunca uma terceira cópia.
- Cores e espaçamentos pelos tokens do tema, nunca valores soltos (`design/README.md`).
- Fronteiras (o Biome reprova): uma feature não importa outra; `domain` não importa React; só
  `*.server.ts` importa `server/`; sem `index.ts` reexportando.
- Telas de áudio também usam SSR: o motor é inerte no servidor (§4). Interface só em português, sem i18n.
- Nada de `style` inline no HTML do servidor (nem nosso, nem de componente de terceiros): a CSP é `style-src 'self'`.
  Estilo dinâmico por `useCssVar` (`shared/lib/use-css-var.ts`). O `pnpm lint` reprova a prop `style` no JSX
  (`scripts/check-inline-style.ts`) e `shared/ui/no-inline-style.dom.test.tsx` renderiza no servidor cada peça de `shared/ui`.
- Acessibilidade ligada no Biome; telas principais ganham teste com axe.
