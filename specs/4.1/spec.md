# 4.1: cards do dia e texto novo na Hoje

Porte: médio (uma tela, sem tabela nova) · Cumpre: backlog 4.1 · Muda: 2.1b ("Cards em Hoje" fora) e 1.11 D6 ("Começar" só sem nenhum texto estudado)

## Objetivo

- Ver na Hoje quantos cards tenho para hoje e abrir a revisão com um toque.
- Ver na Hoje o texto que acabei de cadastrar. Hoje ele só aparece se nenhum outro texto foi estudado.

## Fora

- Selo com número no menu; tempo estimado da revisão; escolha de escopo (fica na aba Cards).
- Lista de todos os textos sem estudo (fica em Textos).
- Mudança na meta, nos avisos, em "Revisar ouvindo" e nos carimbos.

## Decisões

| id | Tema | Decisão |
|---|---|---|
| D1 | Número | O mesmo total da aba Cards em "Todos": novos + revisões, com o limite diário, uma vez por frase. Mesma regra de domínio: a escolha dos cards do dia é um passo só, usado por `buildReviewQueue` (aba Cards) e por `countReviewQueue` (Hoje, só os números) |
| D2 | Botão | "Revisar" abre a revisão direto, sem escopo |
| D3 | Sem card para hoje | A seção some, também com o limite alcançado e com tudo respondido |
| D4 | Texto novo | Seção "Começar" com um texto: o cadastrado por último entre os não arquivados, sem estudo, com frases e não concluído. Abre o modo da fase dele |
| D5 | Quando some | Ao ser estudado, o texto passa a "Continuar" pela regra que já existe, e "Começar" mostra o próximo sem estudo, se houver |
| D6 | Nenhum texto estudado | Como hoje: "Começar" no destaque escuro, sem repetir na seção nova. Texto sem frases também não vai ao destaque se houver outro com frases |
| D7 | Só concluídos | "Começar" não tem candidato; os cards aparecem, porque frase de texto concluído também tem card |
| D8 | Ordem no celular | Destaque, Revisar cards, Começar, Outros em andamento, Revisar ouvindo. "Outros em andamento" ganha título visível |
| D9 | Computador | Esquerda: destaque, Revisar cards, Revisar ouvindo. Direita: Começar, Outros, carimbos |
| D10 | Atualização | A Hoje relê ao entrar, ao voltar o foco e quando uma resposta de card chega ao servidor |

## Limites aceitos

- Resposta de card ainda não enviada (sem rede) só sai do número quando chegar ao servidor.
- Voltando à Hoje sem rede, o aviso de falha fica até "Tentar de novo", mesmo depois de a rede voltar.
- Com 16.000 cards todos para hoje, a leitura fica no limite: medianas de 130 a 197 ms, pior caso 206 ms e primeira chamada até 270 ms.
  Com 30% de novos: 106 a 139 ms, pior 155 ms. Quem acrescentar outra leitura à Hoje mede antes.

## Critérios

- **C-01** O número e a divisão novos/revisões são iguais aos da aba Cards, com limite diário, Escuta e Leitura da mesma frase, respondidos hoje, texto arquivado e virada do dia no fuso de Ajustes. Prova: banco, comparando as duas leituras, e e2e.
- **C-02** "Revisar" abre a revisão com esse total; ao terminar e voltar, a seção sumiu sem recarregar. Prova: e2e.
- **C-03** Sem card, com limite alcançado ou com tudo respondido, a seção não aparece. Prova: DOM e banco.
- **C-04** Texto cadastrado agora, com outros já estudados, aparece em "Começar"; depois de estudado, vira "Continuar". Prova: e2e.
- **C-05** Escolha da D4: mais recente, sem arquivado, sem texto sem frases, só do próprio usuário. Prova: domínio e banco.
- **C-06** Só concluídos, nenhum estudado e nenhum texto: telas das D6 e D7 e o convite atual. Prova: DOM.
- **C-07** Com 16.000 cards, a leitura da Hoje continua em até 200 ms no banco de teste (C-11 da 3.2). Prova: medida antes e depois.
- **C-08** Telas a 1280, 390 e 320 px, claro e escuro, iguais ao protótipo; axe limpo; alvos de 44 px; rota dentro de 300 KB e 30 arquivos. Prova: capturas e teste de tamanho.

Protótipo: `design/telas/gamificacao.html` (#entrega-41).
