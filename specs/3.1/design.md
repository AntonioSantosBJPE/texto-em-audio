# 3.1: design técnico
Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00, sem código. Desvio depois da aprovação se relata antes.

## 1. Estado
| Estado | Onde | Regra |
|---|---|---|
| Período `periodo` (`7d`, `90d`, `tudo`; 30d omitido) e agrupamento `por` (`dia`, `semana`) | URL | inválido cai no padrão; `replace`, como os filtros da lista |
| Tag `tag` (nome) | URL | o servidor devolve `tag: null` se não existe; a tela tira o parâmetro com `replace` |
| Dados | Query, `progressKeys.data(tag)` = `['progress', tag]` | **o período não entra na chave**: uma leitura serve os quatro |
| Ponto ativo do gráfico | `useState` da peça | some ao sair |

`parseProgressSearch`/`progressSearchParams` em `domain/progress`, como em `domain/text-list`. Padrão de `por`: dia em 7d e 30d, semana em 90d; em Tudo o parâmetro é
ignorado (semana; mês com mais de 53 semanas).

## 2. Servidor e dados
**Sem migração e sem índice novo** (medida abaixo).
### 2.1 Uma server function: `getProgress({ tag?: string })`
Uma resposta, uma chave, um estado de falha. Entrada com Zod, `authed`. Saída `{ status: 'ok', ... }`:
| Campo | Conteúdo | Quem agrega |
|---|---|---|
| `today`, `tag`, `tags`, `hasActivity` | dia no fuso; tag aplicada; `{ name, texts }[]` na ordem da D15; se a conta já estudou (D19; com tag, `days` vem filtrado) | servidor |
| `goal` | `{ current, changes: [{ day, from, to }] }` | SQL dá o dia de cada mudança |
| `days` | esparso, todo o histórico: `{ day, seconds, listens, audioMs, answers, firsts, correct }` | SQL, `group by` dia |
| `top` | por período (7, 30, 90, tudo): até 7 `{ textId, number, title, phase, listens }` | SQL `count(*) filter`; domínio ordena (escutas, depois mais recente) |
| `words` | `{ now, series: [{ day, known }], percent }` | SQL lê eventos; domínio refaz (2.4) |
| `texts` | contagem por fase (D10) | SQL |
| `cards` | `{ total, mature }` | `readCandidates`, como `readCardStats` |

O domínio (`domain/progress`) deriva no aparelho tudo o que depende do período: `summarize(data, period, grouping)` dá os números do topo, as barras, o mapa, a
ofensiva e "+N". Trocar período ou agrupamento não vai à rede e funciona sem ela. Cabe: 1.096 dias dão cerca de 112 KB de JSON antes da compressão (medido na T02).

Arquivos: `server/progress/days.ts` (dias, meta e `mergeDays`), `time.ts` (tags, fases e atividade; o desempate dos mais ouvidos é de `rankTopTexts`), `knowledge.ts` (palavras e cards), `progress.ts` (compõe, em série) e
`features/progress/progress.server.ts`. A fase 1 entrega o contrato inteiro com `words`, `cards`, `top` e os contadores de card dos dias vazios; a fase 2 preenche.

**Peça comum com a 3.2:** `readStudyDays(db, userId, timezone, tag?)`, `readGoalHistory(db, userId, timezone)` e, no domínio, `goalOn(day, history)`,
`goalMet(seconds, goal)` e `streaks(days, history, today)`. A Hoje da 3.2 só chama as quatro.
### 2.2 Fuso: vai ao SQL
`(coluna at time zone $fuso)::date`, com o fuso como parâmetro (nome IANA da lista fechada com CHECK). Muda o costume da Hoje (janela em instantes) porque aqui o dia
é calculado por linha: `localDay` custa 62 µs, 618 ms em 10.000 linhas, acima do teto de C-10 sozinho. A Hoje não muda. Teste de banco prende a paridade SQL ×
`localDay` na virada, nos quatro fusos.
### 2.3 Regras de cálculo
- Sessão no dia de `started_at`; soma segundos e só então converte em minutos (`minutesFromSeconds`). Dia com estudo: soma > 0.
- **Meta do dia D (D7):** `to` da última mudança com dia ≤ D (várias no dia: vale a última, por `changed_at, id`); sem nenhuma até D, `from` da primeira; sem
  mudança, a atual. Batida: `seconds >= meta * 60`. Ofensiva: dias de calendário seguidos; hoje soma se bateu e, se não, a atual conta até ontem.
- Média (D4): divide pelos dias de `max(início do período, primeiro dia com estudo)` até hoje. "Tudo" começa no primeiro dia com sessão, escuta ou resposta.
- **Áudio (D5):** `coalesce(áudio atual da variante da escuta, áudio da primeira variante do texto por posição que tem áudio pronto, 0)`. Cobre `variant_id` nulo,
  variante sem áudio e várias variantes.
- Com tag: filtra `text_id` pelos textos da tag hoje; sessão de cards (sem texto) sai sozinha (D17).
- **Cards (D13):** `answers` = respostas com `round` não nulo. `firsts`/`correct` = regra da 2.1c: `row_number()` por card e dia, ficam a 1ª com `round <> 0`, só de
  card que existe, não arquivado e de tipo ligado. Teste de paridade com `readCardStats` (30 dias). Acerto do período = soma de `correct` / soma de `firsts`.
### 2.4 Curva de palavras
Os eventos bastam: toda palavra nasce `new` e solta; status só muda com evento (a base criada já com status grava o seu); agrupar grava um evento por palavra movida
(a base leva as formas junto); separar grava o status que a forma espelhava. A forma não registra as mudanças da base, e não precisa: agrupada, quem conta é a base.
Poda só apaga palavra sem histórico.

Algoritmo (`domain/progress/words-curve.ts`), sobre os eventos em ordem `changed_at, received_at, id`:
- Estado por palavra: `status` (começa `new`) e `base` (começa vazia). `status`: `status[w] = to`. `group`: `status[w] = to`, `base[w] = baseWordId`. `ungroup`:
  `status[w] = to`, `base[w] = null`.
- Conjunto M: geral, todas as palavras; com tag, as que têm ocorrência em texto da tag hoje. Unidade de w = `base[w] ?? w`.
- `conhecidas` = unidades distintas de M com `status = known`, mantida por contagem de referências (cada evento é O(1)).
- Um ponto por dia, do primeiro evento (D12) até hoje; evento com dia depois de hoje (relógio adiantado) entra em hoje.

`words.now` e `percent` **não saem da curva**: vêm da situação atual (`word`, e `countVocabulary` sobre as palavras da tag, a conta da D12 da 2.2). O teste de C-05
compara os dois. "+N" = `now` − valor no fim da véspera do período (antes do histórico, 0).

**Falta uma coisa:** dois eventos da mesma palavra podem ter o mesmo `changed_at` (o `record` segura o horário atrasado), e `received_at` é o início da transação,
que pode inverter duas operações disputando a trava. Saída: o `record` (`server/words/apply.ts`) grava `received_at = statement_timestamp()`, já sob a trava (um por operação). Sem
migração. Vai na T04.
### 2.5 Desempenho (C-10), medido
Banco `app_test_31` (criado e apagado), Postgres de teste, 3 usuários iguais, cada um com 200 textos, 8.000 frases, 80.000 ocorrências, 5.000 palavras e o volume da
C-10. Tempo por consulta, 2ª e 3ª rodadas estáveis:
| Consulta | ms | Consulta | ms |
|---|---|---|---|
| dias | 4,8 | eventos de palavra (10.000) | 13 |
| dias com tag | 3,1 | palavras da tag | 22 a 30 |
| escutas com duração | 9,1 | fases, conhecidas | ≈ 1 cada |
| respostas por dia (30.000) | 40 | maduros (consulta simplificada) | 6 |

Cerca de 105 ms de SQL; a curva no domínio, 2 ms. Folga de mais de 4 vezes. A T02/T04 repete com `readProgress` inteiro por script temporário (fora do gate) e põe o
número no relatório.

## 3. Peças
- **Reusa:** `StatusBar` (textos por fase, com altura por classe, e faixa da tag), `LoadFailure`, `RetryNotice`, `SkeletonStatus`, `ToggleGroup` (período e
  dia/semana), `filter-chip` (tags), `useCssVar`, `Figure` de cards (sobe para `shared/components` se o KPI do protótipo couber nela), `PHASE_INFO`,
  `countVocabulary`, `minutesFromSeconds`, `localDay`, filas de entrega. O acerto é `retentionPercent` em `domain/card-stats.ts`, usado também pelos cards (T01).
- **Novas em `shared/components/chart/`** (três genéricas): `BarChart` `{ label, columns: [{ key, label, value, tone, tip, goal? }], format }` (tempo e cards; `goal`
  por coluna desenha a linha em degraus), `LineChart` `{ label, points: [{ key, label, value, tip }] }` e `ChartFrame` com o hook `useChartPoint(count)` (mouse,
  toque, setas, Home/End), o balão e a tabela `sr-only` `{ caption, headers, rows }`.
- **Em `features/progress`:** `HeatMap` (grade 13 × 7; setas ↑↓ dia, ←→ semana; usa `ChartFrame`), KPIs, fases, mais ouvidos.
- SVG com atributos em porcentagem (sem medir largura, serve ao SSR); a linha usa `<svg viewBox="0 0 100 100" preserveAspectRatio="none">` com
  `vector-effect="non-scaling-stroke"`; balão posicionado por variável CSS. Nenhum `style`.
- Gráfico: um foco só (`tabindex=0`), anúncio `aria-live` do ponto escolhido por teclado. Meta batida: cor **e** "meta ✓" no balão e na tabela.
- **Compartilhado com a 3.2:** só domínio e servidor (2.1). As peças de gráfico ficam disponíveis, sem uso previsto na Hoje.
- Menu: item em `nav-items.ts` com `desktopOnly` (ícone `ChartColumn`), depois de Ouvir; ícone no topo da Hoje ao lado de Ajustes (`today-states.tsx`), e voltar no
  topo do Progresso no celular.
- Rota `_authed/progresso.tsx`: SSR, `validateSearch`, loader `ensureQueryData` sem `loaderDeps`, `shouldReload: false`.
### Pacote
- `/_authed/progresso`: teto **260 KB**. Se a T03 medir menos, fixar o medido + 3; se passar, parar e relatar (não subir).
- `/_authed/` (240,1 de 245): item, ícone e rota somam estimados 0,5 a 1 KB; fica perto de 241. Medir na T03. Nada tardio: gráficos vão no pedaço da rota. `features/progress` e `shared/components/chart` não podem cair em `common`/`shell`.

## 4. Concorrência
- Só leitura: duas abas não se atrapalham. Resposta atrasada de uma tag entra na chave dela.
- Trocar período: instantâneo, sem rede. Trocar tag: `useQuery` com os últimos dados guardados até a nova chegar (inclusive na falha, quando o `placeholderData`
  sozinho se perde), com `RetryNotice`; a altura não muda. Sai do `useSuspenseQuery` por isso.
- Entrar de novo: mostra o cache e relê (`refetchOnMount` e `refetchOnWindowFocus: 'always'`). Primeira vez sem rede: `errorComponent` com `LoadFailure`.
- Estudar, revisar, ouvir e marcar em outra tela: cobertos pela releitura ao entrar. Com a tela aberta, `useRefreshProgress` invalida `progressKeys.all` nas entregas
  de sessão, escuta, resposta e palavra. Ajustes (meta, fuso) já invalida tudo.

## 5. Testes por critério
| C | Arquivos |
|---|---|
| 01 | `domain/progress/days.test.ts` (meta, ofensiva, média, semana e mês, dia atrasado), com mutação; paridade de fuso em `days.db.test.ts` |
| 02, 07 | `server/progress/progress.db.test.ts` (eventos conhecidos, tag, outro usuário, `variant_id` nulo, variante sem áudio) |
| 03 | `domain/progress/search.test.ts`, `features/progress/progress-page.dom.test.tsx`, `e2e/progresso.e2e.ts` |
| 04 | DOM: mapa, tempo, fases e cada vazio; capturas |
| 05 | `domain/progress/words-curve.test.ts` e `server/progress/words.db.test.ts` (via `recordWordOp`: agrupar base com formas, separar, ignorar, voltar; último ponto = `now`, com e sem tag) |
| 06 | `knowledge.db.test.ts` (paridade com `readCardStats`), DOM dos blocos |
| 08 | `shared/components/chart/*.dom.test.tsx` (setas, toque, tabela), `e2e/progresso-axe`, `progresso-celular` (320, 390, 1280, claro e escuro) |
| 09 | `e2e/progresso-falha.e2e.ts` (rota abortada e `setOffline`; posição dos blocos igual) |
| 10, 11 | medida (2.5); `scripts/check-bundle-size.ts` |

Afetados: `app-shell.dom.test.tsx`, `today-page.dom.test.tsx`, `e2e/shell`, `e2e/hoje-*`. Acrescentar a linha "Progresso" à tabela de `.claude/rules/testing.md` na
T06.

## 6. Fora do desenho e lotes
Fica: `readCardStats` como está (só a paridade testada). Limites: trocar o áudio de um texto muda as horas passadas (a escuta não guarda duração); renomear a tag com
a tela aberta volta ao Geral.
| Lote | Tarefa | Pasta | Minutos de agente |
|---|---|---|---|
| L1 | T01 domínio e os tipos do contrato | principal | 12 a 18 |
| L2 | T02 servidor fase 1 | A | 15 a 20 |
| L2 | T03 tela e peças de gráfico (a maior) | B, com dados fixos | 35 a 45 |
| L2 | T04 servidor fase 2 (`knowledge.ts`, `apply.ts`) | C | 18 a 25 |
| L3 | T05 três blocos (precisa de T03) | principal | 18 a 25 |
| L4 | T06 e2e e capturas | principal | 25 a 35 |

Base: 2.2 fez cinco tarefas da fase 1 em 58 min; 2.1c, lotes de 18 a 38 min e verificação com correções de 29 a 82 min. Com L2 em paralelo, lotes em cerca de 2 h de
relógio; com duas verificações completas (30 a 60 min cada), **3 a 4 h** até os dois PRs.

## 7. Decisões para o dono
Furos da spec, com o que o desenho assume (quem decide pode trocar):
1. **D6, cinco tons:** o protótipo pintava "meta batida" em 76% e usava a cor cheia a partir de 160%. Assumido pela spec: nada; < 1/3; < 2/3; < meta; meta batida =
   cor cheia. Vale o protótipo revisto, se disser outra coisa compatível com D6.
2. **D9, semana e mês:** o protótipo desenha meta × 7; a spec só dá linha em dia. Assumido: sem linha e sem cinza em semana e mês.
3. **D13 em 90d e Tudo:** "por dia" dá até 1.095 barras. Assumido: dia em 7d e 30d; semana em 90d; Tudo como o gráfico de tempo.
4. **D19, "primeiro estudo":** assumido: nenhuma sessão, escuta ou resposta. Marcar palavras na triagem não conta.
5. **D5:** áudio trocado muda o passado; aceitar, pois guardar a duração pede migração e não recupera o que já passou.
6. **D16 com tag:** a ofensiva some, mas os "dias com estudo" ficam. Assumido.
## Revisão do orquestrador
24/12/2026: aprovado por delegação do dono. As seis decisões do §7 valem como assumidas e já estão na spec. Nenhuma migração. Desvios da T01 e T02 aceitos (§2.1 e §3).

## Desvios aceitos
### Tela
- Quatro tags à vista mais a escolhida (D15); sem tag nenhuma, a fileira some.
- Números em Literata; o texto é "meta batida", sem "✓".
- T01 e T02: os de §2.1 e §3.
- T03: `vite.config.ts` tira o `toggle-group` do pedaço comum (ciclo entre pedaços) e o menu "Mais tags" baixa à parte.
- T03: horas de áudio abaixo de 1 h em minutos (D5); mapa vazio diz "Nenhum estudo nas últimas 13 semanas."; com tag, o
  cartão "dias com estudo" não estica.
- T03: o aviso de falha no computador fica no canto, com 380 px (o protótipo o estica pela área do conteúdo, que muda com o
  menu recolhido).
- T05: palavras, cards e mais ouvidos baixam num pedaço à parte, contra o "Nada tardio" do §3, pelo teto de tamanho da rota; se ele
  falha, um aviso com "Tentar de novo" ocupa o lugar dos três.
- T05/T06: as alturas do protótipo valem para o gráfico com o eixo (palavras 190 no computador e 170 no celular, cards 110); o
  desenho sem o eixo é 164, 144 e 84.
- Textos que o protótipo não tem: "Nenhuma palavra conhecida neste período.", "Nenhuma resposta neste período.", "Não foi possível
  carregar palavras, cards e mais ouvidos." e "menos de 1min" (há segundos estudados e menos de um minuto; o número do topo
  sai menor).

### Leitura (T04)
- **Cards (§2.1 e §2.3):** contados direto no SQL, pela mesma regra, sem `readCandidates`; com 16.000 cards a leitura deles caiu de até 418 ms para cerca de
  70 ms. A paridade com `readCardStats` é testada.
- **Mais ouvidos (§2.1):** `readTopTexts` mora em `knowledge.ts`, não em `time.ts`. `MATURE_DAYS` é exportado de `server/cards/card-stats.ts`.
- **C-10, leitura inteira (§2.5):** 3 usuários com o volume da spec, máquina em uso: 167 a 268 ms no Geral e 167 a 226 ms com tag, da primeira à sexta
  chamada, com 4.000 e com 16.000 cards; JSON de até 154 KB antes da compressão.
