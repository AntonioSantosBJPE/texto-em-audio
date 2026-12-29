# 4.4: Frases difíceis

Porte: médio · Cumpre: ideia.md §4 (Sessões), arquitetura.md §2 (números calculados dos eventos), §3 (motor único), §4 (estado no cliente)

## Objetivo

Vejo as frases que mais erro na revisão, ouço cada uma ali mesmo, abro no texto e treino só elas.

## Fora

- Tirar a frase da lista por ação minha; marcar frases uma a uma para o treino.
- Número guardado, migração, item novo no menu, frases difíceis no Progresso.

## Decisões (dono, 29/12/2026: todas as recomendações do estudo; protótipo e merge com CI verde autorizados)

| # | Assunto | Decisão |
|---|---|---|
| D1 | Erro | Só "De novo" na revisão normal. Estudo livre e resposta desfeita não contam |
| D2 | Medida | Erro em 2 dias ou mais nos últimos 30 (hoje incluído, fuso de Ajustes), somando Escuta e Leitura. São dias distintos da frase: os dois tipos errados no mesmo dia valem um |
| D3 | Mesmo dia | Só a primeira resposta do card no dia, como no acerto (2.1c D13) |
| D4 | Card novo | O dia em que a primeira resposta é a estreia do card (`round = 0`) não conta, nem como erro nem como acerto |
| D5 | Tipos | Uma linha por frase, com os erros de cada tipo: "Escuta 3 · Leitura 1" |
| D6 | Saída | Um tipo está superado com 2 dias seguidos de acerto (Difícil, Bom ou Fácil) depois do último erro. A frase fica enquanto tem a D2 e ao menos um tipo com erro não superado. Sai sozinha; um novo erro pode trazê-la de volta |
| D7 | Lugar | `/cards/dificeis`, aberta por uma linha em Cards com a quantidade. Menu igual |
| D8 | Lista | Mais erros primeiro; empate, erro mais recente, depois ordem fixa. 20 por vez, "Mostrar mais". Filtro por tag ou textos como em Cards, na URL. Linha: frase, tradução escondida até tocar, "#014 · Título · frase 12", erros por tipo, Ouvir, Abrir no texto |
| D9 | Casos | Arquivado, tipo desligado ou card tirado: fora. Frase editada mantém os erros. Sem tradução ou áudio marcado: fica, diz o que falta, sem treino (e sem Ouvir se falta o áudio). Vazios distintos: poucas respostas (contadas em menos de 2 dias na janela); nenhuma difícil; nada no filtro. Falha e sem rede com "Tentar de novo". Falha da quantidade não atrapalha Cards. Resposta presa no aparelho entra depois de enviada |
| D10 | Ouvir | Entrar não pausa o que toca. Ouvir toca só o trecho; mesmo áudio volta ao ponto de antes, outro é substituído |
| D11 | Abrir | Consulta, como na 4.5: não grava a posição. "Voltar às frases difíceis"; a lista volta com filtro, rolagem, quantidade à vista e foco |
| D12 | Treinar | "Treinar 20 frases": as 20 primeiras do filtro que têm como ser treinadas (menos, se houver menos), só nos tipos com erro não superado, pelo estudo livre |
| D13 | Treino e saída | Não tira da lista. A tela diz "A frase sai quando você acertar na revisão." |
| D14 | URL | `/cards/estudo-livre?dificeis=1` mais o filtro. Recarregar refaz pela regra e embaralha de novo |

Medida (16.000 cards, 362.721 respostas simuladas, Postgres de teste): 426 frases, 52 ms na primeira chamada e 36 ms depois.
Protótipo: `design/telas/cards.html`, seção `entrega-44`. Arquitetura §4 ajustada (D11), autorizada.

## Design técnico

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos

- Quem só respondeu em texto arquivado ou tipo desligado vê "Nenhuma frase difícil agora.", não "Ainda não há respostas suficientes.".
- Recarregar no meio da consulta perde a quantidade à vista e as traduções reveladas; o filtro fica, porque está na URL.
- A lista vai inteira na resposta (271 frases: 178,8 KB, 35,8 com gzip). Rever se passar de umas 2 mil frases difíceis.
- Anteriores à 4.4, sem mudança aqui: "Sair da sessão" com 38 px; "Nos cards" com o ponteiro em cima a 3,9:1 no tema claro; sessões de cards sem `lang` na frase.

## Critérios

- **C-01** D1 a D6 no banco: um caso que cada filtro exclui, virada do dia no fuso, janela de 30 dias, 1 e 2 acertos, dois tipos. Mutação: trocar a view pela tabela derruba um teste por leitura (lista, quantidade e treino).
- **C-02** Outra conta não aparece em nenhuma leitura (db, dois usuários).
- **C-03** Com o volume acima, cada leitura leva até 150 ms no servidor, inclusive a primeira.
- **C-04** Lista, ordem, "Mostrar mais", filtro na URL (recarregar, voltar, valor inválido) e casos da D9 (db, DOM e e2e).
- **C-05** Ouvir toca só o trecho da frase certa, que não seja a primeira; um por vez; D10 com o player tocando antes (e2e).
- **C-06** Abrir não muda a posição salva; seta, aviso e voltar do navegador devolvem a lista com filtro, rolagem e quantidade; também com dois toques, sem atraso e com 200 ms (e2e).
- **C-07** O treino só leva as frases e os tipos da D12; não muda agendamento, limite nem lista; recarregar refaz (db e e2e).
- **C-08** Rede toda fora e rota abortada: falha com "Tentar de novo", sem esqueleto eterno; Cards segue usável se só a quantidade falhar (e2e).
- **C-09** Teclado, foco, axe; 1280 e 390 px, claro e escuro, como no protótipo; nenhum teto de pacote sobe, `/login` até 219,6 KB; rota nova com teto próprio.
