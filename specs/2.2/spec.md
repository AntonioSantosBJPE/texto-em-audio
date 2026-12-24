# 2.2: Dicionário, triagem de vocabulário e cores na leitura

Porte: grande, três fases · Cumpre: ideia.md §3 (marcar palavras), §5 e §6 (mudanças de status), arquitetura.md §2 (`word`,
`word_occurrence`, `word_status_change`) e §4 · Protótipos: `design/telas/triagem-leitura.html` e `palavras.html`

Situação: em 24/12/2026 o dono aceitou as recomendações do orquestrador e delegou a ele a aprovação de regras e telas desta
entrega. As decisões abaixo valem como aprovadas e vão no relatório final.

## Objetivo

Ao salvar um texto, o app junta as palavras dele. Digo quais já conheço, quais quero aprender e quais ignorar, vejo isso em cor
enquanto leio e tenho uma tela com todo o meu vocabulário.

## Fora

- Cards de palavra, pronúncia, tradução automática (nenhum serviço externo), curva de palavras no tempo e progresso por tag (3.1).
- Juntar formas sozinho: o app só sugere. Apagar palavra à mão. Tempo de estudo na triagem e na tela Palavras (arquitetura §5).

## Regras

| # | Tema | Regra |
|---|---|---|
| D1 | O que é palavra | Letras, com apóstrofo ou hífen no meio ("I'm", "well-known"); apóstrofo curvo vale como reto. Minúscula. O que tem algarismo ("31", "3rd") fica fora. Termo com mais de 64 caracteres, depois de normalizado, também não é palavra: a extração o ignora, e a base digitada é recusada |
| D2 | Identidade | Uma palavra por usuário, idioma do texto e termo. Mudar o idioma do texto liga o texto às palavras do outro idioma, sem levar o status |
| D3 | Quando extrai | Na mesma transação de cada salvamento do texto. Os textos que já existem entram uma vez, junto da migração |
| D4 | Palavra que some do texto | Perde a ligação. Se nunca foi tocada (nova, sem significado, anotação, forma nem histórico) e não está em outro texto, sai do dicionário; senão fica, com 0 frases |
| D5 | Texto arquivado | Suas palavras e frases continuam valendo: o que aprendi não some |
| D6 | Variantes | As palavras do texto são as de todas as variantes. Frase igual em duas variantes conta uma vez |
| D7 | Status | Nova, aprendendo, conhecida, ignorada. Qualquer um vai para qualquer outro. Repetir o mesmo não grava nada; a última escolha vale |
| D8 | Histórico | Cada mudança grava de, para, quando e onde (triagem, leitura, Palavras). Agrupar e separar também ficam, para a 3.1 montar a curva |
| D9 | Agrupar | Significado e anotação são da base, que herda o significado da forma se não tiver. Uma forma fica sob uma palavra base, em um nível só. A forma passa a ter o status da base e o grupo conta como uma palavra. Agrupar uma base leva as formas dela junto. Só no mesmo idioma |
| D10 | Base que não existe | Posso digitar a base ("be"): ela é criada com o status que a forma tinha. Na triagem, base que continua nova toma o lugar da forma e pede a decisão na hora |
| D11 | Separar | A forma volta a contar sozinha, com o status que a base tem na hora |
| D12 | Porcentagem | Conhecidas ÷ (novas + aprendendo + conhecidas), grupos contam um, ignoradas fora, arredondada para baixo. Sem palavra que conte, mostra "—" |
| D13 | O que entra na triagem | As palavras novas do texto, na ordem em que aparecem, inclusive as que ficaram sem triar em outro texto. As outras: "N já no seu dicionário · ver quais" |
| D14 | Ações da triagem | Conhecida (K), Aprender (A), Ignorar (I), Agrupar (G); escolher avança para a próxima sem decisão; ← e → navegam; posso voltar e trocar. Significado curto opcional. Atalho não vale com o cursor num campo |
| D15 | Fim da triagem | "Marcar restantes como conhecidas" pede confirmação com o número. "Deixar para depois" sai e as outras ficam novas. Sem restantes, o botão vira "Concluir triagem". Os dois vão ao detalhe do texto |
| D16 | Onde fica | Passo 4 do cadastro, "Vocabulário", em `/textos/<n>/vocabulario`; também pelo bloco do detalhe. Não torna o texto incompleto e não é obrigatória |
| D17 | Sugestão de nome próprio | A palavra só aparece com maiúscula, ao menos uma vez fora do começo de frase → sugere Ignorar. Não vale para "I" e suas contrações, dias e meses |
| D18 | Sugestão de forma | Só inglês: terminações comuns ('s, s, es, ies, ed, ing) quando a base já existe, e uma lista curta de irregulares (be, have, do, go e os mais comuns) → sugere Agrupar. O app nunca aplica sozinho |
| D19 | Cores | Nova azul, aprendendo marca-texto, ignorada cinza, conhecida sem marca. A forma usa a cor da base. Ligadas por padrão; o botão é lembrado no aparelho |
| D20 | Onde há cores | Praticar e Desvendar. Dominar não tem texto |
| D21 | Clique com cores ligadas | Clicar numa palavra abre o quadro dela (popover no desktop, gaveta no celular), com "Ouvir desta frase", porque o clique na frase tocava dali. Clicar fora de palavra segue tocando. Com cores desligadas, tudo como antes |
| D22 | Teclado na leitura | Só as palavras da frase atual recebem Tab; os atalhos que já existem não mudam. Esc fecha e devolve o foco à palavra |
| D23 | Quadro da palavra | Termo, vezes no texto e textos, significado editável, status, "Agrupar com…", "Ver no dicionário". O áudio não para |
| D24 | Tela Palavras | Um idioma por vez (o padrão de Ajustes; o seletor só aparece com mais de um). Busca por termo e significado, sem acento; filtro por status e por uma tag; ordem por frequência (textos, depois frases), recentes ou A–Z. Tudo na URL. 100 por vez, com "Mostrar mais" |
| D25 | Lista | Mostra as bases e as palavras sem grupo. Buscar uma forma acha a base dela |
| D26 | Detalhe da palavra | Status (1 a 4), ↑ e ↓ navegam na lista, significado (até 200 letras) e anotação (até 2.000) salvos sozinhos, frases de 5 em 5 com ouvir, link e "+ Cards", formas, dicionários e histórico |
| D27 | Dicionários externos | Inglês: Cambridge e Oxford Learner's. Espanhol: RAE. Português: Priberam. Abrem em nova aba; só o termo vai no endereço |
| D28 | Resposta na hora | Status, agrupar e significado mudam a tela antes do servidor, com fila que reenvia; se falhar de vez, volta e avisa. Sem rede, nada se perde enquanto a aba estiver aberta |
| D29 | Bloco no detalhe do texto | Porcentagem, barra por status e "N novas · revisar triagem"; sem novas, o atalho some |

## Diferenças do protótipo antigo

- Sai "significado sugerido pela tradução da frase": pediria serviço de tradução. A frase com a tradução já aparece.
- O total do bloco do detalhe não conta as ignoradas, para bater com a porcentagem.
- Entram: "Ouvir desta frase", diálogo de agrupar, confirmação das restantes, "ver quais", vazio, carregando e falha.

## Decisões técnicas

- Extração, sugestões e contas são regra pura em `domain/words`, a mesma no servidor, no navegador e na carga inicial.
- A leitura separa as palavras no navegador e consulta um mapa termo → status; o servidor não manda texto marcado.
- Otimismo no status de palavra: exceção nova em arquitetura §4.

## Design técnico

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Critérios

- **C-01** Extração segue D1 a D6, também ao editar, trocar idioma, apagar frase e apagar texto. Prova: unidade e banco.
- **C-02** Textos antigos ganham palavras uma vez; rodar de novo não muda nada. Prova: banco.
- **C-03** Status, agrupar e separar seguem D7 a D11 e deixam histórico; reenvio não duplica. Prova: banco, com mutação.
- **C-04** Porcentagens e contagens batem entre bloco, leitura e Palavras. Prova: unidade e banco.
- **C-05** Triagem inteira por teclado, com sugestões, voltar, restantes e sair no meio. Prova: DOM e e2e.
- **C-06** Cores certas em Praticar e Desvendar; trocar o status recolore na hora; karaokê, clique na frase e atalhos seguem. Prova: DOM e e2e.
- **C-07** Palavras: busca, filtros, ordem e palavra aberta sobrevivem a recarregar e voltar. Prova: DOM e e2e.
- **C-08** Rede fora ou lenta e duas abas não perdem escolha nem mostram status errado. Prova: DOM e e2e.
- **C-09** Uma conta não vê nem muda palavra de outra. Prova: banco.
- **C-10** Teclado, foco, axe, 1280 e 390 px, claro e escuro. Prova: e2e, percurso e capturas.
- **C-11** Tetos atuais do pacote sem aumento; rotas novas com teto próprio. Karaokê sem engasgo com texto de 500 frases. Prova: `check-bundle-size` e medida.
- **C-12** Num texto de 500 frases, editar fica até 300 ms mais lento e o primeiro salvamento leva entre 0,6 e 1,2 s. Lista com 5.000 palavras abre em até 1 s. Prova: medida.

## Limites aceitos

Aceitos pelo orquestrador em 24/12/2026.

- **Salvar texto muito longo** (C-12). Com 500 frases (cerca de 7.500 ocorrências), o primeiro salvamento leva de 638 a 1.180 ms
  (66 a 103 ms sem a extração), editar uma frase leva cerca de 205 ms (100 sem) e apagar o texto, cerca de 400 ms. O gasto é a
  conferência das chaves estrangeiras de cada ocorrência, que ficam: o banco garante a integridade, como a chave composta da base
  garante um nível só, por usuário e idioma. Textos reais têm bem menos frases.
- **Reenvio de escolha sem efeito.** Escolha que não muda nada não deixa histórico, e o reenvio dela não é reconhecido: se outro
  aparelho mudar o mesmo status nesse intervalo, o reenvio passa por cima. Vale o mesmo para significado e anotação, sem histórico.
- **Escolha pendente de palavra que sai do texto.** Se a edição tira a palavra (D4) antes de a escolha ser entregue, ela se
  perde.
- **Relógio do aparelho adiantado.** Com mais de 5 min à frente, o servidor recusa a escolha; a fila a guarda e tenta de
  novo até o horário dela passar.
- **Texto enorme com as cores ligadas** (C-11). Com 500 frases e 6.000 palavras num parágrafo só, pular de frase leva cerca de
  120 ms (46 sem as cores na versão anterior) e abrir, cerca de 1,1 s (0,3). O pulo é o recálculo do esmaecimento das frases lidas;
  a abertura, o layout de um elemento por palavra. Sem as cores nada muda. Alternativas (esmaecer pela CSS Custom Highlight API ou
  tirar o esmaecimento) ficam para quando um texto real incomodar.
- **Escolha ainda no aparelho e o bloco do Detalhe.** Ela só entra na conta quando o arquivo do bloco chega. Se zerar as novas, o
  atalho some e o que está abaixo sobe uma vez.
- **Karaokê com cores em frase de várias linhas.** O contorno da frase atual sai por linha, não em volta do bloco.
