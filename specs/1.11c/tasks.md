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
- [x] **T03** Animações dos componentes e "reduzir movimento".
  · feito quando: C-05 · prova: e2e
- [x] **T04** Foco na fila, nas tags e em Ajustes; mini-player com título longo.
  · feito quando: C-06 a C-09 · prova: testes de tela, e2e e captura
- [x] **T05** Limpeza: URL canônica, `ScreenAudio`, exports sem uso, esperas fixas.
  · feito quando: C-10 · prova: gate e e2e tocados
- [x] **T05b** Carga direta do editor: o que se digita antes de a página hidratar aparece no campo, mas não entra no formulário, e o
  Salvar o apaga. Já acontecia; o editor tardio alargou a janela. Ler o DOM ao montar, como no login.
  · feito quando: o digitado antes da hidratação é salvo · prova: e2e com o código atrasado, e mutação
- [x] **T07** Correções da verificação: o "voltar" do navegador não repõe valor velho no editor; chaves das frases iguais no
  servidor e no navegador.
  · feito quando: os dois casos não reproduzem · prova: e2e que caem sem a correção
- [x] **T06** Verificação: `verifier` (Sonnet) e `conformance` (Haiku); percurso no navegador; correções.
  · feito quando: sem achado que bloqueia · prova: relatórios

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-10 | spec, CI verde em `e471a8e`, verificação e reverificação | ok; C-03 com o limite do esqueleto na spec |

## Despachos

- 22/12/2026: T00 ao implementador (Sonnet); design revisado e aprovado com condições.
- 22/12/2026: lote 1 (T01, T02) ao implementador (Sonnet).
- 22/12/2026: lote 1 concluído (`546233b`, `97fe8b7`, `533bf4a`), `gate:all` verde. **Pausa a pedido do dono.**
- 23/12/2026, 09:36: retomada no fluxo da 1.11d. Lote 2 (T03, T04) e lote 3 (T05, T05b) ao implementador (Sonnet), nessa ordem.
- Verificação: **completa** para T01, T02 e T05b (código tardio, rede fora e texto digitado); **leve** para T03, T04 e o resto da T05.

- 23/12/2026, 10:05: lote 3 (`2603c63`, `40488f1`) concluído; `verifier` (completa: T01, T02, T05b) e `conformance` (leve: o resto).
- Verificação: um bloqueio (o "voltar" do navegador repunha valor velho, efeito da T05b) e um defeito antigo (chaves das frases na carga
  direta de `?passo=2`). Corrigidos na T07 (`f46f17b`, `c1ba7f3`); reverificação só desse diff.

## A conferir na T06 (resolvido: limites aceitos na spec)

- "Novo texto" e "Editar" (cerca de 300 KB) não têm teto no script.
- Na troca de tela, a anterior fica à vista enquanto o editor baixa, sem esqueleto (C-03).

## Tempo

| Etapa | Quando | Minutos |
|---|---|---|
| Spec e tarefas | 22/12, 16:30 | 1 |
| T00 (design) | 22/12, 16:31 | 21 |
| Lote 1 (T01, T02), fluxo antigo | 22/12, 16:53 | 21 |
| Lote 2 (T03, T04) | 23/12, 09:36 | 15 |
| Lote 3 (T05b, T05) | 23/12, 09:51 | 14 |
| Verificação completa e conformance, juntas | 23/12, 10:05 | 10 |
| Correções (T07) | 23/12 | 5 |
| Reverificação do diff | 23/12, 10:22 | 6 |
| CI, em paralelo com o trabalho | 23/12 | cerca de 5 por rodada |
| **Retomada até o CI verde e a reverificação** | 23/12, 09:36 a 10:29 | **cerca de 53** |
| **Total com o dia 22/12** | | **cerca de 96** |

Medida do fluxo da 1.11d (C-04): a 1.11b, também média, levou cerca de 175 min. Na 1.11b, verificação, correção e segunda verificação somaram
93 min; aqui, 21. As entregas não são iguais, então é indício, não prova.
