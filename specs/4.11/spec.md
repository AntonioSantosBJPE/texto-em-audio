# 4.11: CI mais rápido

Porte: médio · Cumpre: arquitetura.md §1 (Testes), §7 (Verificação) e §8 (CI)

## Objetivo

Mediana do CI de até 5 min e nenhuma rodada normal acima de 7 min, sem perder proteção. Partida: 42 rodadas verdes de 28 a
30/12/2026 com mediana de 7,8 min (466 s) e máximo de 8,9 (533 s).

## Fora

- e2e só das áreas mexidas; sessão e textos semeados direto no banco; descer mais testes de nível (ganho de ~10 s para ~90 testes).
- Proteção da `main`, `gate`, comportamento do app.

## Decisões (dono, 30/12/2026)

- Duas filas de e2e por máquina, com banco, bucket, chave e porta próprios (o que o `e2e:lanes` já fazia na máquina local).
  Medido em 4 núcleos lógicos: 240 s numa fila, 161 s em duas, 138 s em três, com cada teste 20% e 62% mais lento.
- Oito máquinas: sete com duas filas e uma, a última, de fila única, só com os testes que medem fluidez ou precisão:
  `marcacao-200`, `marcacao-desktop`, `leitura-cores`, `praticar-200`, `desvendar-200`.
- Portas do e2e fora da faixa efêmera do Linux (32768 a 60999).
- `ffmpeg` e `ffprobe` do release `eugeneware/ffmpeg-static` b6.1.1, com SHA-256 fixado no workflow; sem apt.
- Retirar 20 testes repetidos, juntar 2, acelerar os que esperam sem provar e corrigir 3 que provam pouco.
- Se o CI real não chegar à meta, os números vão ao dono antes de mudar o rumo.
- Sem repetição automática (`retries`) e sem afrouxar prazo ou asserção.

## Critérios

- **C-01** Mediana de até 5 min e máximo de 7 em pelo menos 5 rodadas completas do código final. Prova: `gh api` das rodadas.
- **C-02** Todo arquivo `*.e2e.ts` roda exatamente uma vez por rodada. Prova: teste unitário da divisão e contagem de testes do CI.
- **C-03** O job `e2e` reprova com teste falho numa fila, grupo cancelado ou pulado sem motivo; uma fila sem nenhum teste aprovado reprova.
  Prova: rodada que quebra de propósito e exercício do passo de conferência.
- **C-04** Nenhuma porta do e2e entre 32768 e 60999. Prova: teste unitário.
- **C-05** `verificar` não usa apt, e binário com SHA-256 diferente reprova. Prova: log do CI e o passo com valor trocado.
- **C-06** Cada teste retirado tem substituto que falha com o defeito. Prova: mutação por linha da tabela abaixo.
- **C-07** Os três testes fracos falham quando o comportamento quebra. Prova: mutação.

## Testes que saem e quem protege

| # | Sai do e2e | Fica |
|---|---|---|
| R1 | `estudo-livre`: "estudo livre por teclado…" em 3 das 4 combinações (fica 390 dark) | a que fica (`checkAxeAndScroll` já percorre os 2 temas e as 2 larguras) |
| R2 | `cards-numeros`: "os números mudam depois da sessão" em 3 das 4 (fica 390 dark) | idem |
| R3 | `cards-dificeis`: "toque simples em Abrir no texto" | "abrir no texto e voltar pela seta…" e os dois de toque duplo |
| R4 | `cards-dificeis-falha`: "com a leitura abortada" | "sem rede de verdade ao abrir a lista" e `hard-page.dom.test.tsx` "mostra o aviso com Tentar de novo" |
| R5 | `ouvir-escuta`: "pular a faixa antes do fim não conta" | `playlist-tracking.dom.test.tsx` "pular a faixa antes do fim não grava" e o e2e "cada faixa que termina conta" |
| R6 | `lista-busca` C-08: "digitar rápido", "resposta atrasada", "falha da busca" | `textos.dom.test.tsx` C-08, os três equivalentes |
| R7 | `praticar`: "Ctrl, Alt e Meta…" e "levam o laço" | `textos.$textId.praticar.dom.test.tsx`, "setas trocam de frase…" e "anterior, próxima e o clique levam o laço" |
| R8 | `fluxo`: axe em `/` e em `/ajustes` (claro e escuro) | `hoje-axe` "sem nenhum texto" e `ajustes-velocidade` "axe claro e escuro…" |
| R9 | `ouvir-url`: "desmarcar as duas fases do padrão" | `ouvir-page.dom.test.tsx` "tirar todas as fases" e o e2e de `fases=` vazio |
| R10 | `dominar`: "texto inexistente" | o e2e "o texto de outra conta" e `textos.$textId.dominar.dom.test.tsx` "não encontrado" |
| J1 | `audio-upload`: os 2 de axe no tema escuro | os 2 do claro, que passam a medir os dois temas |

## Limites aceitos

- A análise com atraso cobriu a rede local simulada; candidatos da leitura que não falharam ficaram como estavam.
- `src/routes/ssr-false-pending.test.ts` roda no `gate:all` e no CI, mas o gate de afetados não o escolhe.

## Pendências resolvidas depois do merge (30/12/2026)

- Portas locais do Postgres (25440 e 25441) e do Garage (23900) fora da faixa efêmera.
- App: depois de "Próximo", vale o último passo que a pessoa escolher, em texto novo ou existente, antes ou depois de o salvamento responder;
  fechar o mini-player durante uma troca de tela leva o foco ao conteúdo principal.
- Oito testes conferidos quebrando o app: três já provavam (`desvendar-fim`, `hoje-revisar`, `triagem`); quatro foram reforçados (`carimbos`,
  `leitura-cores`, `desvendar-audio`, `tempo-estudo`); `praticar-fila` provava, mas a criação da segunda conta dependia de um `.env`.
