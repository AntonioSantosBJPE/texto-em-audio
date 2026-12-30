# 4.8: Próximo texto pelo vocabulário

Porte: médio · Cumpre: ideia.md §5 (% de palavras conhecidas por texto), arquitetura.md §2 (`word`, `word_occurrence`; ordem no
navegador) e §4 · Base: [poc.md](poc.md), `specs/2.2/spec.md` (D5, D6, D9, D12) · Protótipo: `design/telas/textos-login-ajustes.html`

Situação: em 2026-12-29 o dono pediu a entrega até o merge e delegou a aprovação do protótipo. As decisões abaixo são do
orquestrador, nessa delegação, e vão no relatório final.

## Objetivo

Na lista de textos, cada cartão diz quanto do vocabulário eu já conheço e quantas palavras são novas, e a ordem "Mais fáceis
primeiro" ajuda a escolher o próximo.

## Fora

- Recomendação na Hoje, porcentagem em Ouvir e em Arquivados, filtro por porcentagem. Nada novo é guardado: sem migração.

## Decisões

| # | Tema | Regra |
|---|---|---|
| D1 | Conta | A da D12 da 2.2, por texto, com todas as variantes: conhecidas ÷ (novas + aprendendo + conhecidas), grupo conta um, ignoradas fora, arredondada para baixo. Bate com o bloco do Detalhe |
| D2 | Cartão | "71% conhecidas · 15 novas", na linha de frases e escutas. Sem novas, só a porcentagem. "1 nova" no singular |
| D3 | Sem número | Texto sem palavra que conte (sem frases, só ignoradas) não mostra nada; não aparece "—" nem "0%" inventado |
| D4 | Ordem | "Mais fáceis primeiro", `ordem=faceis`: maior porcentagem; empate por menos novas, depois pelo número. A comparação usa a porcentagem mostrada |
| D5 | Fim da ordem | Os concluídos vêm depois dos outros, também por facilidade, porque a ordem serve para escolher o próximo; textos sem número ficam por último, na ordem de Recentes |
| D6 | Filtros | Busca, fase e tags seguem valendo com a ordem nova |
| D7 | Pouca triagem | Com a ordem nova, havendo texto ativo não concluído com número e nenhum deles com 10% ou mais, um aviso diz que a ordem ainda ajuda pouco e leva à triagem de um texto: o estudado mais recentemente que tenha novas; sem nenhum, o primeiro da lista com novas. Sem texto por concluir com número, não há aviso |
| D8 | À parte | A leitura é uma consulta própria e não atrasa a lista. Nas outras ordens, o cartão aparece antes e ganha o número quando ele chega, sem empurrar o que está embaixo no computador |
| D9 | Ordem sem dados | Aberta direto com `ordem=faceis`, a página espera a leitura. Escolhida antes de os dados chegarem, mostra que está calculando e mantém a ordem de Recentes até lá |
| D10 | Falha | Nas outras ordens, o cartão fica sem o número, sem aviso. Na ordem nova: lista em Recentes e aviso com "Tentar de novo" |
| D11 | Atualização | Triar, mudar status, agrupar, salvar ou apagar texto atualiza os números. Escolha ainda não entregue pelo aparelho só conta depois de entregue |

## Desenho

- **Regra:** `src/domain/words/count.ts` ganha a conta a partir de totais por status, e `countVocabulary` passa a usá-la: uma porcentagem
  só. A ordem e o aviso (D4, D5, D7) são regra pura em `src/domain/text-list.ts`.
- **Servidor:** `readVocabularyByText(db, userId)` em `src/server/words`, com uma consulta agregada por texto não arquivado e grupo
  (`coalesce(base_word_id, id)`), devolve `{ textId, known, learning, new }[]`, só com texto que tem palavra que conta.
- **Query:** chave sob `['words']` (`wordKeys`), que a fila de palavras e o editor já invalidam ou removem. Não entra em `listTexts` nem na Hoje.
- **Loader de `/textos`:** espera a leitura só com `ordem=faceis`, e a falha dela não derruba a página.

## Critérios

- **C-01** Conta por texto igual à de `countVocabulary` sobre as mesmas palavras: grupos, forma e base no mesmo texto, base fora do texto,
  ignoradas, duas variantes, só ignoradas; arquivado fora; outra conta não aparece (unitário e banco, com mutação).
- **C-02** Ordem e aviso: D4, D5, D6 e D7 nos limites, e `ordem=faceis` na URL (unitário e DOM).
- **C-03** Cartão com os textos da D2 e D3; a lista aparece com a leitura ainda pendente (DOM).
- **C-04** Falha e espera da D9 e D10, inclusive sem rede de verdade, e "Tentar de novo" (DOM e e2e).
- **C-05** Triar um texto e voltar à lista mostra o número novo e a ordem nova; o cartão bate com o Detalhe (e2e).
- **C-06** Com 500 textos, 5.000 palavras e cerca de 196 mil ocorrências, a leitura leva até 0,5 s (medida).
- **C-07** Axe claro e escuro, 390 px sem rolagem horizontal, capturas em 1280 e 390 conferem com o protótipo; `/login` até 220 KB e
  `/textos` dentro do teto; `gate:all` e CI verdes.

## Limites aceitos

- Com a leitura falhando e números já lidos antes, o cartão e a ordem mantêm os últimos números.
- Com a falha na tela, uma releitura automática (voltar à janela) troca o aviso por "Calculando" até terminar. Se o foco estava em
  "Tentar de novo", ele se perde; se a leitura falhar outra vez, o aviso volta.
