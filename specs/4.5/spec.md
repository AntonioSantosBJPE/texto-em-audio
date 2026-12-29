# 4.5: Desfazer a resposta do card e abrir a frase no texto

Porte: médio, no limite do grande · Cumpre: ideia.md §4, arquitetura.md §2 (`card_review`), §4 (estado no cliente), §5 (gravação)

## Objetivo

Na revisão e no estudo livre, desfaço a última resposta e dou outra nota. Com o card revelado, abro a frase no Desvendar do texto de
origem e volto ao mesmo card, sem perder a sessão nem a posição no texto.

## Fora

- Desfazer várias respostas em sequência; desfazer depois de sair da sessão ou recarregar.
- Guardar a sessão para sobreviver ao recarregamento.
- Frases difíceis (4.4), que deverá ignorar as respostas desfeitas.

## Decisões (dono, 29/12/2026: todas as recomendações do estudo)

| # | Assunto | Decisão |
|---|---|---|
| D1 | Guardar | A resposta fica na tabela, marcada com `undone_at`, e nenhuma conta a considera: agendamento, limites, irmão, Hoje, Progresso, acerto e contagem dos carimbos. Reenviar não duplica nem ressuscita |
| D2 | Alcance | Só a última resposta, até a próxima, até sair da sessão ou recarregar. Vale na tela de fim |
| D3 | Volta do card | Na frente, já revelado, com os intervalos recalculados. A cópia que tinha voltado para o fim da sessão sai. O áudio não toca sozinho |
| D4 | Estudo livre | Igual, com as notas dele. O agendamento continua sem mudar |
| D5 | Dois aparelhos | Se o card foi respondido depois em outro aparelho, vale a resposta mais nova: desfazer não muda nada no servidor, sem aviso |
| D6 | Posição no texto | Vindo dos cards, o Desvendar não grava a posição, nem ao trocar de frase, nem no fim |
| D7 | Link | Só com o card revelado: a linha "#014 · Título · frase 12". Na revisão e no estudo livre |
| D8 | Volta | Mesma aba. A seta, o aviso e o voltar do navegador levam ao mesmo card, revelado, com a contagem e o desfazer. Recarregado no texto, a revisão remonta com o que falta |
| D9 | Casos difíceis | Texto arquivado abre. Frase editada ou movida é achada pelo ID. Frase apagada: primeira frase, com aviso. Sem rede: "Tentar de novo" e "Voltar à revisão", com a sessão guardada. Card tirado durante a consulta: a sessão segue no próximo |

O carimbo já ganho fica (arquitetura §2). O tempo de estudo fica, e com ele a meta e a ofensiva. Texto que só teve resposta desfeita
continua com histórico: só arquiva. Tirar dos cards não pergunta quando a única resposta foi desfeita, porque não há data a perder.

Protótipo: `design/telas/cards.html`, seção "Entrega 4.5" e "Sessão de revisão".
Arquitetura: §2, §4 e §5 atualizadas, autorizadas com a D1 e a D6.

## Design técnico

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos

- Voltar aos cards antes de o servidor confirmar "Tirar dos cards": o card ainda pode aparecer; a resposta fica no histórico, sem card.
- Respostas guardadas no aparelho pela versão anterior esperam para sair se o armazenamento do navegador estiver cheio; nada se perde.
- Sem rede, o erro usa o aviso comum do app, com "Confira a conexão e tente de novo.".

## Critérios

- **C-01** Desfazer devolve ao card o agendamento exato de antes, em card novo, em revisão e em passo, e a nova nota agenda a partir dele (db).
- **C-02** Limites, irmão, Hoje, Progresso, acerto e contagem dos carimbos ignoram a resposta desfeita; carimbo gravado fica (db, um teste por leitura, com mutação).
- **C-03** Reenvio da resposta, do desfazer, dos dois, atrasado ou repetido: nada duplica nem ressuscita (db e fila).
- **C-04** Sem rede ou em envio: responder, desfazer e responder de novo chega ao servidor com só a última valendo, inclusive depois de recarregar (e2e e DOM).
- **C-05** Card respondido depois em outro aparelho: desfazer não muda nada (db e e2e).
- **C-06** Na tela: card na frente e revelado, contagem certa, sem cópia do "De novo", um desfazer por resposta, tecla Z e botão, também na tela de fim (DOM e e2e).
- **C-07** Estudo livre desfaz e tira a resposta das contas, sem tocar no agendamento (db e e2e).
- **C-08** Outra conta não desfaz a resposta (db, com dois usuários).
- **C-09** O link só existe com o card revelado e abre a frase certa, que não seja a primeira; texto arquivado abre; frase movida é achada; apagada avisa (DOM e e2e).
- **C-10** Vindo do card, a posição salva não muda ao abrir, trocar de frase ou chegar ao fim, nem ao recarregar; abrir por outro caminho grava como antes (e2e).
- **C-11** Voltar pela seta, pelo aviso e pelo navegador: mesmo card, revelado, mesma contagem, desfazer valendo; vale no estudo livre, na mesma ordem (e2e).
- **C-12** Sem rede ao abrir: erro com volta, sessão intacta. Card tirado na consulta não reaparece (DOM e e2e).
- **C-13** Teclado, foco, leitor de tela e axe; 1280 e 390 px, claro e escuro, como no protótipo; tetos do pacote sem aumento, com o `/login` em até 219,6 KB.
