# 3.2: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00, sem código. Desvio depois da aprovação se relata antes.

## 1. Estado

| Estado | Onde | Regra |
|---|---|---|
| Meta, ofensiva, recorde, onda, semana | Query `todayKeys.all` (a mesma leitura) | calculados no servidor |
| Hora passou das 20h | `useState` + intervalo no aparelho | falso no servidor e na hidratação |
| Faixa já mostrada | `localStorage` `hoje:meta-batida:<userId>` = dia | uma chave por usuário, sobrescrita |
| "Hoje não" | `localStorage` `hoje:risco-oculto:<userId>` = dia | idem |
| Carimbos, números e "visto" | banco; Query `achievementKeys.all` | uma chave para Hoje e Conquistas |
| Carimbo escolhido | URL `/conquistas?carimbo=<chave>` | inválido é ignorado; abrir empilha, trocar usa `replace` |

`localStorage` sem limpeza (duas chaves por conta, só uma data). Lançando, vale um conjunto em memória do módulo (uma vez por
carregamento). `browserStorage` sai de `player-store` para `shared/lib`. Faixa e aviso nascem em efeito: SSR sem divergência.

## 2. Servidor e dados

### 2.1 Fase 1: uma conta só
`readToday` troca a soma por janela de instantes por `readGoalHistory` + `readStudyDays` (3.1, todo o histórico, um `group by` dia,
índice `user_id, started_at` que já existe), em série. Os minutos de hoje saem da mesma linha que o Progresso usa. Muda uma borda:
sessão de relógio adiantado, datada depois de hoje, passa a contar em hoje, como no Progresso. `dayWindow` fica (cards).

Função pura nova em `domain/today.ts`, `goalPanel(days, history, today)`, com `goalOn`, `goalMet`, `streaks` e `weekStart`:

| Campo novo de `TodayData` | Conteúdo |
|---|---|
| `today` | o dia no fuso (AAAA-MM-DD) |
| `minutes`, `goalMinutes` | já existem; a meta passa a ser `goalOn(today)` |
| `streak` | `{ current, longest }` |
| `wave` | 30 itens `{ day, minutes, goalMinutes, met }`, hoje no fim; o celular esconde os 16 primeiros por CSS |
| `week` | 7 itens `{ day, met, when: 'past' \| 'today' \| 'future' }`, de segunda a domingo |

O aparelho não refaz conta nem importa `domain/progress`.
**Medida** (banco de teste, transação desfeita, 3 usuários, cada um com 200 textos, 8.000 frases, 16.000 cards, 3.000 sessões,
10.000 escutas, 30.000 respostas, 5.000 palavras, 10.000 mudanças, 100 mudanças de fase; 2ª a 4ª rodadas):

`readToday` atual 49 a 53 ms (1ª 107); dias + meta + ofensiva 20 a 22; escutas acumuladas 11 a 12; respostas (1ª, 500ª, 30º dia)
42; eventos de palavra + curva 29 a 34; mudanças de fase 1.
Hoje nova: cerca de 70 ms (teto 200). Conferência inteira, nada ganho: cerca de 120 ms (teto 500). A T01 e a T03 repetem com
as funções finais.

### 2.2 Fase 2: tabela e migração (só aditiva)
`achievement`: `id` uuid v7, `user_id` (cascata), `key` text, `earned_on` date (dia do marco), `seen_at` timestamptz vazio,
`created_at`. Única `(user_id, key)`. Sem CHECK na chave: a lista fechada é do domínio e de Zod.

### 2.3 Server functions (ambas `POST`, `authed`, Zod)
- `syncAchievements({})`: confere, grava o que falta e devolve `{ status: 'ok', earned: [{ key, day, seen }], progress }`, com
  `progress` = `{ texts, listens, audioMs, words, streak, answers, answerDays }` (D16).
- `claimAchievements({ keys })`: `update ... set seen_at = now() where user_id, key in keys and seen_at is null returning key`;
  devolve `{ status: 'ok', claimed }`.

**Por que não dentro de `getToday`:** um GET não grava escondido; a falha dos carimbos não pode derrubar a Hoje (D18); e a
conferência não entra nos 200 ms nem no SSR. A Hoje usa `useQuery` só no navegador; `/conquistas` usa a mesma chave.

**Custo por abertura:** lê primeiro o que já foi ganho. A consulta de datas de uma família (eventos) só roda se ela tem marco
pendente; com os três de palavras ganhos, a curva não é refeita. Os números atuais são contagens baratas. Nada de cache no banco.

### 2.4 Data de cada marco (dia no fuso no momento da primeira conferência, no máximo hoje)

| Família | Regra |
|---|---|
| textos | repete `phase_change` em ordem (+1 ao entrar em `done`, -1 ao sair); dia em que a contagem chega a N. É o número do Progresso, não "textos já concluídos alguma vez" |
| escutas | a N-ésima escuta por `listened_at, id` |
| horas | soma acumulada da duração (regra D5 da 3.1) até 10 h e 100 h |
| palavras | a repetição de `words-curve` (nova `firstDaysKnown`), conferida no fim de cada **operação** (mesmo `received_at`): no meio de um agrupamento a contagem sobe de passagem |
| ofensiva | `streaks` estendida: primeiro dia em que uma sequência chega a N, com a meta de cada dia |
| cards | 1ª e 500ª resposta com `round` não nulo; 30º dia distinto |

Domínio em `domain/achievements.ts`: catálogo dos 16 (`texts-1`, `texts-10`, `texts-50`, `texts-100`, `listens-100`, `hours-10`,
`hours-100`, `words-100`, `words-500`, `words-1000`, `streak-7`, `streak-30`, `streak-100`, `cards-1`, `cards-500`,
`cards-days-30`), datas a partir dos eventos, próximo (maior proporção, empate pela ordem) e último (dia, empate pela ordem).

## 3. Peças

- **Reusa:** `readStudyDays`, `readGoalHistory`, `readListenDays` (só o total de áudio), `readPhaseCounts`, `readWordEvents` e a
  contagem de conhecidas de `knowledge.ts` (exportados, `received_at` junto), a `fallback` de duração (extraída de
  `readListenDays`), `useReviewPlayback`, `ModeLink`, `useLazyModule`, `ProgressBar`, `LoadFailure`, `RetryNotice`, `dialog`.
- **Fase 1, `features/today`:** `GoalCard` ganha ofensiva, recorde, `GoalWave` (SVG em porcentagem, texto equivalente, sem `style`)
  e `GoalWeek` (cor e forma). Vão no pedaço da rota, porque saem no SSR. `today-notices.tsx` (**tardio**): faixa e aviso de risco;
  região `role="status"` montada antes do texto, para ser anunciada; faixa `fixed` no topo, 4 s, sem foco. `device-day.ts`: as duas chaves.
- **Risco:** `isAtRisk({ nowMs, today, timezone, current, done })` no domínio: `localDay(agora) === today`, hora no fuso de Ajustes ≥ 20,
  `current >= 2`, meta por bater. O relógio é o do aparelho (instante), o fuso é o de Ajustes. Confere a cada 10 s e ao voltar à
  aba; não relê. Virou o dia com a tela aberta: o aviso some até a próxima leitura.
- **Botão do aviso:** com `data.review`, "Ouvir N min" (N = o que falta) toca a mesma revisão, sem limitar a duração; sem ela e com
  destaque de áudio, o `ModeLink` do destaque; senão, só o texto.
- **`userId`:** a rota passa por prop (`Route.useRouteContext`); a feature não importa rota.
- **Fase 2:** `features/achievements` (rota, `achievements.server.ts`, `queries.ts`, página, grade, painel, gaveta **tardia**, textos
  D19, e os pedaços da Hoje: `today-stamps`, `stamp-dot`, `stamp-window`). `server/achievements/`. A chave vai a
  `shared/lib/achievement-keys.ts`, porque `useRefreshToday` também a invalida. Como feature não importa feature, a rota `index`
  carrega o módulo de `achievements` com `useLazyModule` e o entrega à `TodayPage` por slots (cartões, ponto, janela).
  `TodayTitle` ganha o ícone e o slot do ponto; o Progresso ganha um link.
- **Janela:** abre se há carimbo sem `seen`, a faixa já saiu, não há outro `[role=dialog|alertdialog]` e nenhuma playlist toca;
  chama `claimAchievements` e só abre com o que voltou. Bloqueada, espera a próxima montagem da Hoje.
- **Rota:** `_authed/conquistas.tsx`, loader `ensureQueryData`, `validateSearch`, sem item no menu.

### Pacote (nenhum teto sobe)
- `/_authed/` (241,7 de 245): card, onda e semana estimados em +1 a 1,5 KB; slots da fase 2, +0,3. Aviso, faixa, janela e cartões de
  carimbo são tardios. Nada novo entra no `common` nem no `shell`.
- `/conquistas`: teto provisório 255 KB; fixar o medido + 3 na T04.
- **`cards/` estoura só com a rota nova.** Medido: rota vazia soma 0,1 KB a todas as telas e o `check-bundle-size` acusa `cards/`
  (246,0 de 246; progresso 258,2 de 260). A T04 começa tirando pelo menos 0,3 KB da primeira carga de `cards/` (algo que só aparece
  depois de ação vira `import()`), medindo. Não achando, para e relata.

## 4. Concorrência

- Dois aparelhos conferindo: `insert ... on conflict (user_id, key) do nothing` e releitura; fica o primeiro, sem trava. Trocar fuso
  ou áudio depois não muda data: não há `update` de `earned_on`, e carimbo nunca é apagado.
- Janela em dois aparelhos: o `update ... where seen_at is null` entrega cada chave a um só. Custo: fechar a aba entre o claim e o
  desenho perde a janela (o carimbo fica). Claim sem rede: não abre, tenta na próxima. Abrir Conquistas não marca visto.
- Faixa e "Hoje não" em duas abas: a mesma chave; no pior caso as duas abertas ao mesmo tempo mostram.
- Voltar rápido e sair no meio: os tempos limpam ao desmontar; o `POST` é idempotente. Resposta atrasada: o Query cancela a leitura
  velha na invalidação.
- Rede fora: a Hoje fica como hoje (D9); cartões somem ou mantêm o último dado; Conquistas sem dado mostra "Tentar de novo" (D18).

## 5. Testes por critério

| C | Arquivos |
|---|---|
| 01 | `domain/today.test.ts` (`goalPanel`, com mutação), `server/today/today.db.test.ts` (igual a `readProgress` na virada, 4 fusos, meta mudada, sessão atrasada), `e2e/hoje-meta` |
| 02, 03 | DOM do card (0, 1, 12, batida, conta nova) e dos avisos (relógio falso, 4 s, foco, armazenamento lançando); capturas |
| 04 | `domain/today.test.ts` (19h59, 20h, ofensiva 1 e 2), DOM, `e2e/hoje-risco` |
| 05 | `domain/achievements.test.ts` (antes, no ponto, depois, queda, agrupamento; mutação), `server/achievements/*.db.test.ts` |
| 06 | banco com duas conexões do pool (trava a primeira até a segunda inserir), outro usuário, fuso e áudio trocados |
| 07, 10 | DOM da janela (bloqueios, reduzir movimento, foco, Esc), `e2e/carimbos`, `e2e/conquistas-falha` (rota abortada e `setOffline`) |
| 08, 09 | DOM da página, `e2e/conquistas`, axe, 320/390/1280, claro e escuro |
| 11, 12 | medida (2.1) e `check-bundle-size` |

**Hora no e2e:** semear com `seedHistory` (fuso longe da meia-noite, dia do servidor = hoje) e, antes do `goto`,
`page.clock.install({ time })` no instante de 19h59 desse dia no fuso da conta; `fastForward` de 2 min faz o aviso aparecer, sem
chamada a `getToday`. O servidor segue no relógio real; só o aparelho muda. Instante no futuro não grava evento pela tela
(limite de 5 min): o teste só lê e semeia pelo banco.

Afetados: `today-page.dom.test.tsx`, `today-test-utils`, `today.db.test.ts`, `e2e/hoje-*`; linha "Conquistas" nova em `testing.md`.
## 6. Fora do desenho

Playlist e `readProgress` não mudam. Escuta apagada sai do que falta ganhar, nunca do ganho. Dias antes da conta: barra vazia.

## 7. Furos da spec, com o que assumo

1. **D10/D11, textos:** vale o maior número de concluídos ao mesmo tempo (o que o app mostra), não textos distintos já concluídos.
2. **D7, "Ouvir 8 min":** toca a revisão, que não para aos 8 min.
3. **D14:** "playlist de revisão tocando" vale para qualquer playlist tocando; carimbo ganho com a Hoje já montada espera a próxima
   abertura; visitar Conquistas antes não impede a janela.
4. **D8:** sessão com relógio adiantado passa a contar em hoje na Hoje (antes ficava fora).
5. **C-12:** `cards/` não tem folga nem para a rota (§3).

## Desvios aceitos

- Conquistas: abaixo de 900 px o detalhe abre em gaveta, não em painel.
- Data do carimbo sem o ano quando é o ano corrente.
- Hoje: a coluna da direita (e nela os carimbos) só existe a partir de 1024 px.
- Janela do carimbo novo: o carimbo tem a inclinação própria de cada um.
- A janela pode abrir com a Hoje já montada, quando a releitura por foco traz o carimbo (vale sobre o furo 3 do §7).

28/12/2026: aprovado por delegação do dono, com os cinco furos do §7 como assumidos. A folga de `cards/` (§3) sai em tarefa própria, antes da T04.
A tabela nova não está em `arquitetura.md` §2: o dono decide no relatório final se ela entra lá.
