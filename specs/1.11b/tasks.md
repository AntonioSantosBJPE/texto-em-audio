# 1.11b: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao final.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`). Nunca `git checkout` sobre trabalho não commitado. Cada correção
começa pelo teste que falha.

- [x] **T00** Design técnico: ler o código das áreas tocadas e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T01** Login antes da hidratação (`features/auth`).
  · feito quando: C-01 · prova: e2e `login`
- [x] **T02** Limite cru e normalização linear (`domain/texts.ts`, `features/*/schemas.ts`).
  · feito quando: C-02 · prova: unidade
- [x] **T03** Pool, tempos limite e erro genérico (`server/db`, `server/storage`, middleware de função).
  · feito quando: C-03, C-04, C-05 · prova: testes de banco e unidade
- [x] **T04** Fase da escuta pelo horário (`server/study/listen.ts`).
  · feito quando: C-13 · prova: teste de banco
- [x] **T05** Motor do player: renovação, pausa externa, próximo e anterior (`shared/audio`).
  · feito quando: C-07, C-08, C-09 · prova: unidade do motor
- [x] **T06** Editor: apagado em outra aba, resposta depois de sair, "Editar frase" (`features/texts`).
  · feito quando: C-10, C-11, C-12 · prova: teste de tela e e2e `cadastro`
- [x] **T07** Sessão sem espera na troca de tela (`routes/_authed.tsx`).
  · feito quando: C-14 · prova: e2e `login`, `shell`
- [x] **T08** E2E instável do Desvendar e esperas ambíguas iguais.
  · feito quando: C-06 · prova: e2e `desvendar-audio` e os tocados
- [x] **T09** Verificação: `verifier` (Sonnet) e `conformance` (Haiku); percurso no navegador sobre o build; correções.
  · feito quando: sem achado que bloqueia · prova: relatórios
- [x] **T10** Correções da verificação, um commit por grupo:
  1. **B1** a limpeza da URL ao abrir o editor voltou a acontecer (o registro da abertura vale antes dos efeitos dos filhos).
  2. **B2, B3** nenhum log leva token, parâmetro ou texto do usuário: o Better Auth usa o `logEvent`; a pilha perde a mensagem
     antes do filtro; a máscara cobre qualquer `esquema://`.
  3. **B4, B5** ficar na tela depois de "Continuar editando" com a sessão vencida: nada digitado se perde sem pergunta, nenhuma
     leitura fica pendurada e, com a sessão de volta, tudo funciona sem recarregar.
  4. **B6** com a rede fora ou o servidor fora, nenhuma troca de tela sai do app (visitada ou não), como na `main`.
  5. **M3, M5, M6** testes que faltavam; `user_id` nas subconsultas de `phase_change`; servidor TCP mudo, `menu` e a sentinela de
     recarga numa cópia só; desvio do `changeMarking(true)` anotado no design.
  · feito quando: cada achado reproduzido em teste e corrigido · prova: testes novos, `marcacao-url`, `login`, `cadastro`, `*-falha`

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-04, C-06 a C-13 | testes da spec, 1ª verificação e CI do PR | passou |
| C-05, C-14 | corrigidos na T10 (B2 a B6), 2ª verificação e CI do PR | passou |

## Despachos

- 22/12/2026: T00 ao implementador (Sonnet).
- 22/12/2026: T00 em `8d8dae6`, revisada. Lote 1 (T01 a T04) ao implementador (Sonnet).
- 22/12/2026: lote 1 em `3383101`, `81f9ef7`, `88006d1`, `d9613c6`. Lote 2 (T05, T06) ao implementador (Sonnet).
- 22/12/2026: lote 2 em `860f1bf`, `f2455dc`. **Pausa pedida pelo dono.** Ao retomar, lote 3: T07, T08 e a sobra da T06 ("Nova
  variante" com cópia aplica antes a frase em edição, D6); depois a T09.
- Retomada a pedido do dono: lote 3 (T07, T08 e a sobra da T06) ao implementador (Sonnet).
- 22/12/2026: lote 3 em `5b1dda7`, `8013fe1`, `bae0890`. T09: `verifier` (Sonnet) e `conformance` (Haiku).
- 22/12/2026: verificação com 6 achados que bloqueiam (B1 a B6) e 3 testes fracos; T10 ao implementador (Sonnet).
- 22/12/2026: T10 em `edd155d`, `734c123`, `79ddd6d`, `40c3ee7`, `16045c0`. PR em rascunho para o CI rodar a suíte inteira e
  segunda verificação (`verifier`, Sonnet) só sobre a T10.
- 22/12/2026: 2ª verificação sem bloqueio; o teste que faltava (máscara da mensagem no log do Better Auth) foi escrito e provado
  por mutação no fechamento. CI do PR 33 verde em `e9e571a`.
