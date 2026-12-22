# 1.11c: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao final.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`); a suíte inteira roda no CI do PR em rascunho. Nunca `git checkout`
sobre trabalho não commitado. Cópia do repositório nunca leva `node_modules`.

- [x] **T00** Design técnico: ler o código das áreas tocadas, medir e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T01** Medida e teto por rota no build.
  · feito quando: C-02 · prova: script e o caso que reprova
- [x] **T02** Código por tela: editor, Markdown e telas fora do pedaço inicial.
  · feito quando: C-01, C-03, C-04 · prova: medida, e2e
- [ ] **T03** Animações dos componentes e "reduzir movimento".
  · feito quando: C-05 · prova: e2e
- [ ] **T04** Foco na fila, nas tags e em Ajustes; mini-player com título longo.
  · feito quando: C-06 a C-09 · prova: testes de tela, e2e e captura
- [ ] **T05** Limpeza: URL canônica, `ScreenAudio`, exports sem uso, esperas fixas.
  · feito quando: C-10 · prova: gate e e2e tocados
- [ ] **T06** Verificação: `verifier` (Sonnet) e `conformance` (Haiku); percurso no navegador; correções.
  · feito quando: sem achado que bloqueia · prova: relatórios

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-10 | ver spec | pendente |

## Despachos

- 22/12/2026: T00 ao implementador (Sonnet); design revisado e aprovado com condições.
- 22/12/2026: lote 1 (T01, T02) ao implementador (Sonnet).
- 22/12/2026: lote 1 concluído (`546233b`, `97fe8b7`, `533bf4a`), `gate:all` verde. **Pausa a pedido do dono.**

## Na retomada

- Lote 2: T03, T04, T05. Depois T06, PR e CI (a suíte inteira de e2e ainda não rodou com o agrupamento novo).
- Entra no lote 2: na carga direta do editor, o que se digita antes de a página hidratar aparece no campo mas não entra no
  formulário, e o Salvar o apaga. Já acontecia; o editor tardio alarga a janela. Ler o DOM ao montar, como no login.
- A conferir na T06: "Novo texto" e "Editar" (cerca de 300 KB) não têm teto no script; na troca de tela, a anterior fica à
  vista enquanto o editor baixa, sem esqueleto (C-03).
- O dono pediu a 1.11d (desempenho na entrega) antes do deploy. Sugestão, a confirmar: fazê-la antes do lote 2.
