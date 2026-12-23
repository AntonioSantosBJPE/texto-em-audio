# 2.1b: Revisão de cards

Porte: grande, uma fase · Cumpre: ideia.md §4 (Algoritmo, Revisão normal) e §6 (Histórico), arquitetura.md §2 (`card_review`),
§3 (Motor único) e §5 (Tempo de estudo) · Depende: 2.1a · Protótipo: `design/telas/cards.html`

Situação: regras D1 a D12, protótipo e plano aprovados pelo dono em 23/12/2026, junto com a [2.1a](../2.1a/spec.md).

## Objetivo

A tela Cards mostra quantos cards tenho para hoje e abre a revisão em modo foco. Respondo De novo, Difícil, Bom ou Fácil,
e o FSRS marca a próxima data.

## Fora

- 2.1c: estudo livre, escopo por tag e texto, limites e tipos em Ajustes, próximos 7 dias, devidos por texto e números.
- Desfazer a última resposta. Cards em Hoje.

## Dúvidas e recomendações (decididas pelo dono em 23/12/2026: todas as recomendações)

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | Limites até a 2.1c | Fixos no padrão do protótipo: 20 novos e 200 revisões por dia |
| D2 | O que é "hoje" | O dia no fuso de Ajustes, virando à meia-noite, como na tela Hoje |
| D3 | Escuta e Leitura da mesma frase | Nunca no mesmo dia: ver um entrega a resposta do outro. O segundo fica para o dia seguinte |
| D4 | Card respondido com "De novo" | Volta na mesma sessão, depois dos outros. Se só ele sobrou, aparece sem esperar os minutos |
| D5 | Ordem | Novos misturados às revisões, como no protótipo |
| D6 | Texto arquivado | Os cards saem da revisão e voltam ao desarquivar, com o agendamento intacto |
| D7 | Sair no meio | Cada resposta é gravada na hora; ao voltar, continuo com o que falta |
| D8 | Sem rede no meio | A resposta fica na fila do aparelho e vai quando a rede voltar, como a escuta. Card de Escuta sem áudio mostra "Tentar de novo" |
| D9 | Duas abas ou dois aparelhos | O mesmo card respondido duas vezes na mesma rodada conta uma vez; vale a primeira que chegar |
| D10 | Tempo de estudo | A sessão de cards mistura textos, e a arquitetura pede um texto por sessão. Recomendo uma sessão só, de modo `cards`, **sem texto**. Muda a arquitetura §2 e §5: `study_session.text_id` passa a aceitar vazio neste modo |
| D11 | Menu | Hoje, Textos, Cards, Ouvir e Ajustes: cinco itens cabem na barra do celular. Ajustes só sai dela com Palavras (2.2) |
| D12 | Mini-player | Entrar na revisão pausa o que toca. O trecho do card troca a fila do player, como já acontece no Desvendar |

## Decisões

- `ts-fsrs` (ideia.md §7) com os parâmetros padrão. A regra fica em `src/domain`; o servidor é quem agenda.
- `card_review` guarda card, texto, tipo, resposta e horário, com ID do cliente para o reenvio não repetir.
- O intervalo mostrado no botão é o mesmo que o servidor grava.

## Critérios

- **C-01** A contagem de hoje respeita D1, D2, D3 e D6 e o que falta em cada card (2.1a D2). Prova: unidade e banco.
- **C-02** Cada resposta agenda como o FSRS manda, e o intervalo do botão é o gravado. Prova: unidade e banco.
- **C-03** "De novo" volta na mesma sessão; o fim só aparece quando nada resta. Prova: unidade e e2e.
- **C-04** Reenvio, clique duplo e duas abas contam uma resposta. Prova: banco, com mutação.
- **C-05** Sem rede, nenhuma resposta se perde. Prova: DOM e e2e com a rede toda fora.
- **C-06** Escuta toca ao aparecer e ao pedir de novo, só o trecho da frase; se o navegador barrar, o botão continua à mão. Prova: e2e.
- **C-07** Tempo de estudo da revisão soma no dia, em modo `cards`. Prova: banco e e2e.
- **C-08** Texto com resposta não pode ser apagado, só arquivado. Prova: banco.
- **C-09** Só o dono vê e responde seus cards. Prova: banco.
- **C-10** Espaço revela, 1 a 4 respondem, P ouve; 1280 e 390 px, claro e escuro, console sem erros. Prova: percurso e capturas.
