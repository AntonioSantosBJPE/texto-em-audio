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
- Dado do servidor: loader com `ensureQueryData`, componente com `useSuspenseQuery`. Proibido buscar com
  `useEffect` + `useState`. Depois de salvar, invalide a consulta (otimista só em escutas e ajustes).
- Chaves e opções de consulta ficam em `queries.ts` da feature.
- Formulários: TanStack Form + Zod, o mesmo esquema do servidor (§4).
- `shared/ui` é só shadcn gerado pelo CLI: não edite. Peças nossas ficam em `shared/components`.
- Cores e espaçamentos pelos tokens do tema, nunca valores soltos (§1, `design/README.md`).
- Fronteiras (o Biome reprova): uma feature não importa outra; `domain` não importa React; só
  `*.server.ts` importa `server/`; sem `index.ts` reexportando.
- Telas de áudio (estudo, marcação, Ouvir) usam `ssr: 'data-only'` (§4). Interface só em português, sem i18n.
- Acessibilidade ligada no Biome; telas principais ganham teste com axe.
