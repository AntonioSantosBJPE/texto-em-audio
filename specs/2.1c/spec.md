# 2.1c: Cards por texto e tag, estudo livre, limites e números

Porte: grande, três fases · Cumpre: ideia.md §4 (Sessões, Limites) e §6 (Histórico), arquitetura.md §2 (`user_settings`,
`card_review`), §4 (filtros na URL) e §5 (Tempo de estudo) · Depende: 2.1b e 2.1d · Protótipo: `design/telas/cards.html`

Situação: regras D1 a D22, protótipo (seção "Entrega 2.1c") e plano aprovados pelo dono em 23/12/2026.

## Objetivo

Escolho o que revisar (tudo, uma tag ou alguns textos), estudo cards fora da hora sem mexer no agendamento, ajusto os
limites do dia e vejo quanto tenho pela frente.

## Fora

- Desfazer resposta, cards em Hoje, progresso por tag e gráficos (3.1), cards de palavra (2.2), produção e lacuna.

## Dúvidas e recomendações

| # | Dúvida | Recomendação (aprovada) |
|---|---|---|
| D1 | Escopo da revisão | "Todos", **uma** tag ou **um ou mais** textos; não combina tag com texto. Fica na URL e volta a "Todos" ao abrir Cards pelo menu |
| D2 | Limite do dia com escopo | O limite é um só, do dia inteiro. Revisar por tag gasta do mesmo limite |
| D3 | Tags que aparecem | As que têm card em texto não arquivado, das que têm mais cards para hoje às que têm menos. Até 5; as outras em "Mais tags" |
| D4 | Notas do estudo livre | Só **Errei** e **Acertei**, como no protótipo. O errado volta no fim da mesma sessão |
| D5 | O que entra no estudo livre | Os cards prontos dos textos marcados, vencidos ou não, Escuta e Leitura, embaralhados. Sem limite diário |
| D6 | Estudo livre e revisão do dia | Não se misturam: não muda data, não gasta limite e não bloqueia o outro tipo da mesma frase |
| D7 | Estudo livre no histórico | Conta no tempo de estudo e no histórico. Não conta no acerto. Texto com resposta de estudo livre também só arquiva |
| D8 | Desligar Escuta ou Leitura | Os cards desse tipo somem da revisão, do estudo livre e dos números; o agendamento fica guardado e volta ao ligar. "Adicionar aos cards" continua criando os dois |
| D9 | Desligar os dois | Não deixa: o último ligado fica travado, com o motivo escrito |
| D10 | Faixas dos limites | Novos: 0 a 100, de 5 em 5 (padrão 20). Revisões: 25 a 1000, de 25 em 25 (padrão 200) |
| D11 | Mudar o limite no meio do dia | Vale na hora, descontando o que já respondi hoje |
| D12 | Novos na sessão | "Misturados" (padrão) ou "No fim" |
| D13 | Acerto em 30 dias | Primeira resposta de cada card no dia, só na revisão normal e só de card que já não era novo. Difícil, Bom e Fácil contam como acerto. Sem resposta, mostra "—" |
| D14 | Maduro | Intervalo de 21 dias ou mais, como no Anki |
| D15 | Próximos 7 dias | Só cards já agendados; atrasados entram em "hoje". Novos ficam fora, e a nota diz isso |
| D16 | Cards por texto | Textos com card para hoje, do maior para o menor, 5 à vista e "Ver todos". Tocar num texto põe a revisão no escopo dele |
| D17 | Tirar card que só teve estudo livre | Sai sem perguntar: não há data de revisão a perder |
| D18 | Soma por texto ou tag maior que "Todos" | Pode acontecer quando o limite corta: cada número é o que aquele escopo mostra |
| D19 | Card esperando tradução ou marcação | Conta em "cards" e "maduros", não nos próximos 7 dias |
| D20 | Barra "hoje" | Todas as revisões vencidas, mesmo acima do limite, uma por frase (o irmão segue a regra da fila, D3) |
| D21 | Limite de novos em 0 | Novos não contam em "ficam para amanhã" nem em "Limite de hoje alcançado" |
| D22 | Card já tirado | Suas respostas ficam fora do acerto em 30 dias |

## Decisões

- `user_settings` ganha os limites (já previstos na arquitetura §2), a ordem dos novos e os tipos ligados.
- A resposta do estudo livre é evento do histórico, separada da revisão normal, com a mesma fila do aparelho e a mesma
  garantia de reenvio. Como guardar é decisão da T00.
- A sessão é a mesma peça da 2.1b; muda a origem dos cards, as notas e o fim.
- Números são calculados dos eventos (arquitetura §2), nunca guardados.

## Design técnico

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Critérios

- **C-01** Escopo por tag e por textos filtra a contagem e a sessão, e o limite do dia continua um só. Prova: unidade, banco e e2e.
- **C-02** O escopo sobrevive a recarregar e voltar; tag ou texto que não existe mais cai em "Todos". Prova: DOM e e2e.
- **C-03** Limites, ordem dos novos e tipos valem na hora, descontando o que já foi respondido. Prova: unidade e banco.
- **C-04** Desligar e ligar um tipo não perde agendamento. Prova: banco.
- **C-05** Estudo livre não muda data, limite nem bloqueio de nenhum card. Prova: banco, com mutação.
- **C-06** Resposta de estudo livre sem rede, reenviada ou de outra conta segue as regras da 2.1b. Prova: banco e e2e.
- **C-07** Números, próximos 7 dias e cards por texto batem com os eventos, no fuso do usuário. Prova: banco.
- **C-08** Uma conta não vê tag, texto, card nem número de outra. Prova: banco.
- **C-09** Teclado (espaço, 1 e 2, P), foco, axe, 1280 e 390 px, claro e escuro, rede fora. Prova: e2e, percurso e capturas.
- **C-10** Tetos do pacote sem aumento. Prova: `check-bundle-size`.

## Limites aceitos

- **Estudo livre e escopo:** sair do estudo livre volta Cards a "Todos"; os textos marcados não ficam guardados.
- **Ajuste por gravar:** a primeira troca de tela espera o envio por até 3 s, uma vez por mudança. Sem a espera, a tela
  seguinte lia o limite antigo.
- **Armazenamento do navegador cheio:** a resposta fica na memória da aba e é entregue; fechar ou recarregar a aba, ou
  sair da conta, antes do envio perde, sem aviso. Avisar pede texto e lugar na tela, decisão do dono.
- **Conta trocada em outra aba:** a aba antiga para de enviar até ser recarregada, mesmo que a primeira conta volte.
- **Estudo livre:** até 500 textos por vez.
- **Barra "hoje":** conta Escuta e Leitura vencidas da mesma frase, mas só uma entra no dia; pode passar do que dá para
  revisar. O dono decidiu contar uma por frase; muda na 2.1e.
