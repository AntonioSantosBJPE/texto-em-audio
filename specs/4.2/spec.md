# 4.2: Desvendar continua e leva ao Praticar

Porte: médio · Cumpre: arquitetura.md §2 (tabelas), §4 (estado no cliente), §5 (gravação)

## Objetivo

O Desvendar abre na última frase vista, em qualquer aparelho, com um aviso discreto. No fim do texto, a mudança para
Praticar acontece no próprio painel, com a autoavaliação, e já abre o Praticar.

## Fora

- Posição no Praticar, no Dominar e no Ouvir.
- Mostrar a posição em Hoje, no Detalhe ou na lista de Textos ("frase 12 de 40").
- Mudança de fase automática: continua sempre manual (ideia.md §3).

## Decisões

| # | Assunto | Decisão |
|---|---|---|
| D1 | Onde fica | Tabela própria, uma linha por variante: última frase (pelo id) e horário em que foi vista. Escolha do dono em 29/12/2026, entre três opções |
| D2 | URL e servidor | Com a tela aberta, a URL manda: recarregar e link direto com `frase` abrem nela. A posição salva só vale quando se abre sem `frase` |
| D3 | Ao abrir | Direto na frase salva, com "Continuando da frase N" e "Começar do início". O aviso some ao trocar de frase. Na primeira frase não há aviso |
| D4 | Depois do fim | Chegar ao painel de fim limpa a posição: abrir de novo começa da primeira. Voltar do painel para uma frase grava essa frase |
| D5 | Dois aparelhos | Vale a posição vista por último, pelo horário do aparelho, com a regra dos 5 min da §5. Envio atrasado não apaga posição mais nova, nem o fim |
| D6 | Sem rede | O envio usa a fila do aparelho; só a posição mais recente de cada variante espera. Falha não mostra aviso. No mesmo aparelho, reabrir respeita o que ainda está na fila |
| D7 | Texto editado | Frase dividida ou mudada de lugar mantém a posição. Frase apagada: começa da primeira, sem aviso |
| D8 | Fim, em Desvendando | "Quanto você entende lendo?" (60, 80, 95) e "Mudar para Praticar": grava a fase e abre o Praticar na mesma variante. "Praticar sem mudar a fase" só abre |
| D9 | Fim, em Novo | Igual à D8. O histórico recebe as duas passagens, Novo → Desvendando → Praticando, juntas ou nenhuma |
| D10 | Fim, em Praticando ou adiante | "Ir para Praticar", sem pergunta e sem mudar a fase |
| D11 | Fim, sem áudio na variante | "Ir para Praticar" desligado, com o motivo e "Enviar áudio". Sem pergunta: a fase ainda muda pelo Detalhe |
| D12 | Falha e conflito | Falha: fica no painel, com a escolha e "Tentar de novo". Fase mudada em outra aba: avisa e mostra as ações da fase atual |

Protótipo: `design/telas/desvendar-dominar.html`, seção "Entrega 4.2".

Arquitetura: a tabela entra na §2 e a D2 entra na §4 (autorizado com a D1).

## Design técnico

Em [`design.md`](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos

- Sem rede nenhuma o app não abre o texto, como antes: a D6 vale quando o texto abre e só o envio da posição falhou ou ainda espera.
- Depois do fim, recarregar a página ou voltar pelo histórico do navegador reabre a frase que está na URL (D2), e ela volta a ser a salva.
- Se a mudança de fase foi gravada mas a resposta se perdeu, e a porcentagem é trocada antes de tentar de novo, a tela diz "A fase mudou
  em outra aba.". Os dados ficam certos, com a primeira escolha.
- Juntar frases apaga a de baixo: se a posição estava nela, recomeça da primeira (D7).

## Critérios

- **C-01** Parar na frase N, sair e reabrir por Hoje e pelo Detalhe: abre na N, com o aviso (e2e).
- **C-02** Outro aparelho (outro contexto do navegador, mesma conta) abre na mesma frase (e2e).
- **C-03** `?frase=` na URL vence a posição salva, inclusive na primeira frase; recarregar não muda de frase (e2e).
- **C-04** Chegar ao fim e reabrir: primeira frase, sem aviso. "Começar do início" e "Ver de novo" também recomeçam (e2e).
- **C-05** Envio atrasado não vence posição mais nova nem o fim; reenvio não muda nada; horário no futuro é recusado (db).
- **C-06** Sem rede: avançar, sair e reabrir no mesmo aparelho mantém a frase; quando a rede volta, o servidor recebe a última (e2e).
- **C-07** Cada variante guarda a sua; dividir ou mover frases mantém; apagar a frase volta à primeira (db).
- **C-08** Outra conta não lê nem grava a posição (db, com dois usuários).
- **C-09** Fim em Desvendando: avaliar grava a fase e abre o Praticar na mesma variante; "sem mudar a fase" não grava nada (e2e).
- **C-10** Fim em Novo grava as duas passagens numa transação; reenviar não duplica (db e e2e).
- **C-11** Fim em Praticando ou adiante, sem áudio, com falha e com conflito, como no protótipo (DOM).
- **C-12** Teclado, foco e leitor de tela no aviso e no painel; axe limpo; capturas em 1280 e 390 px, claro e escuro, iguais ao protótipo.
