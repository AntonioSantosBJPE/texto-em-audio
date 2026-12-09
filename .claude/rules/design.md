---
paths:
  - "design/**"
  - "src/**/*.tsx"
---

# Design

Referência: `design/README.md` e `arquitetura.md` §7. O protótipo em `design/telas` é a verdade visual.

- Tela muda primeiro no protótipo e volta para aprovação do dono antes do código (§7).
- Implemente a tela comparando com o protótipo: layout, estados, tema claro e escuro, 1280 e 390 px.
- Princípios: texto em primeiro lugar; uma ação principal por tela (cor de ação só nela); progresso
  visível, nunca barulhento; sem tabelas; cor com significado (fases e status).
- Tokens com nomes do shadcn mais `--highlight*` e `--phase-*`; nunca cor solta no componente.
- Fases distinguem-se também por rótulo, não só por cor (daltonismo); contraste mínimo 4,5:1.
- Mobile-first nas telas de estudo e escuta; telas de estudo escondem a navegação.
- Tipografia: Literata no texto de estudo, Instrument Sans na interface, JetBrains Mono nos números.
- Não invente tela, fluxo ou texto de interface: o que falta no protótipo vai para o dono.
