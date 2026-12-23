# 2.1a: Criar cards

Porte: médio · Cumpre: ideia.md §4 (Tipos de card, Criação) e §3 (Desvendar), arquitetura.md §2 (Fases seguintes: `card`)
· Protótipo: `design/telas/cards.html`, seção "Entregas 2.1a e 2.1b"

Situação: regras D1 a D8, protótipo e plano aprovados pelo dono em 23/12/2026, junto com a [2.1b](../2.1b/spec.md).

## Objetivo

No Desvendar, adiciono a frase aos cards com um toque; no Detalhe, adiciono todas as frases do texto de uma vez.
Cada frase vira dois cards, Escuta e Leitura, prontos para a revisão da 2.1b.

## Fora

- Rever os cards: 2.1b. Estudo livre, limites, tipos ligáveis, escopo por tag e texto, previsão e números: 2.1c.
- Cards de palavra, produção, lacuna e importação do Anki: fora do escopo (ideia.md §4 e §5).

## Dúvidas e recomendações (decididas pelo dono em 23/12/2026: todas as recomendações)

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | O que "adicionar" cria | Os dois cards da frase, Escuta e Leitura, de uma vez. Um botão só, como no protótipo |
| D2 | Frase sem tradução ou sem marcação | Pode ser adicionada. O card fica guardado e só entra na revisão quando tiver o que mostrar: Leitura pede tradução; Escuta pede tradução, áudio e marcação |
| D3 | Tirar dos cards | Tocar em "Nos cards" tira os dois. Sem resposta dada, sai na hora; com resposta, pergunta antes, porque o agendamento se perde (a pergunta entra na 2.1b, quando passa a haver resposta) |
| D4 | Mudar a frase no cadastro | Corrigir texto, tradução, nota ou marcação mantém o card e o agendamento. Dividir: a primeira parte fica com o card. Juntar, apagar ou dividir o texto de novo: o card da frase que sumiu sai junto |
| D5 | Aviso no cadastro | Se o salvamento vai apagar cards, o editor pergunta antes ("4 frases com cards vão sair") |
| D6 | Histórico das respostas | Fica mesmo quando o card sai: os números de progresso são calculados dos eventos (arquitetura §2) |
| D7 | Apagar o texto | Com alguma resposta dada, só arquivar, como os outros históricos. Só com cards sem resposta, apagar continua valendo e leva os cards |
| D8 | "Adicionar todas" com variantes | Vale para a variante aberta no Detalhe. As que já estão nos cards não mudam |

## Decisões

- Tabela `card` por migração: dono, frase, tipo (`listening` ou `reading`); uma linha por frase e tipo.
  O estado do FSRS entra na migração da 2.1b, com a `ts-fsrs` (design §7).
- `ts-fsrs` entra na 2.1b, que é quem agenda. Aqui o card nasce novo.
- Adicionar duas vezes (clique duplo, duas abas) dá o mesmo resultado.

## Critérios

- **C-01** Adicionar e tirar no Desvendar; o botão mostra o estado certo ao recarregar. Prova: DOM, banco e e2e.
- **C-02** "Adicionar todas" cria só o que falta e mostra quantas frases estão nos cards. Prova: banco e e2e.
- **C-03** Clique duplo e duas abas não duplicam nem dão erro. Prova: banco, com mutação da restrição única.
- **C-04** Cada operação do cadastro segue D4; o aviso de D5 aparece só quando há card a perder. Prova: banco e DOM.
- **C-05** Ninguém lê nem muda card de outro usuário. Prova: banco.
- **C-06** Texto só com cards sem resposta pode ser apagado e leva os cards. Prova: banco.
- **C-07** Sem rede, o botão volta ao estado anterior e avisa. Prova: DOM.
- **C-08** 1280 e 390 px, claro e escuro, teclado e leitor de tela, console sem erros. Prova: percurso e capturas.
