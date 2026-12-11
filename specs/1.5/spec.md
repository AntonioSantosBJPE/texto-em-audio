# 1.5: Marcação das frases no áudio

Porte: grande · Cumpre: arquitetura.md §2 (`start_ms`, `end_ms`, `mark_offset_ms`), §3 (Reprodução, Marcação), §4 (Cadastro em
etapas) · Protótipos: `design/telas/marcacao.html` (passo 3 inteiro), `design/telas/cadastro.html` (barra, dividir de novo, cópia)
e `design/telas/textos-login-ajustes.html` ("falta marcação", "Desconto do toque")

Situação: aprovada pelo dono em 2026-12-11, com as recomendações.

## Objetivo

Marcar o fim de cada frase enquanto o áudio toca, ajustar os tempos e ouvir só um trecho. Sem isso não há karaokê, repetição de
frase nem cards de escuta.

## Fora

- Karaokê, repetir frase em laço e velocidade nas telas de estudo (1.7). Velocidade padrão em Ajustes (1.7).
- Copiar a marcação de uma variante para outra. Marcação automática (futuro).
- Rascunho da marcação guardado no aparelho.

## Decisões

### Tempos

- **Colunas `start_ms` e `end_ms`** em `sentence`, vazias ou preenchidas juntas, com `0 ≤ início < fim`. `mark_offset_ms` em
  `user_settings`, padrão 150.
- **Frase marcada** é a que tem os dois tempos. O fim de uma é o início da seguinte. A primeira começa em 0, e o início dela pode
  ser ajustado para pular uma introdução.
- **A marca** vale `posição − desconto × velocidade`: o atraso do dedo é em tempo real, e a 0,75× o áudio anda menos nesse tempo.
  Mudar o desconto vale para as próximas marcas.
- Cada frase tem no mínimo 0,2 s. Toque antes disso não faz nada, o que também segura o toque duplo.
- **Buraco:** frases sem tempo entre duas marcadas. Marcar começa na primeira frase sem tempo e vai até a próxima marcada ou o fim
  do áudio. A última frase do buraco fecha sozinha nesse ponto, e também aceita o toque antes dele. Fechado um buraco, o áudio pausa.
- **Acabou o trecho e faltam duas frases ou mais:** nada é inventado. A tela avisa quantas faltam e oferece continuar.

### O que muda os tempos

| Ação | Tempos |
|---|---|
| Corrigir a frase, traduzir, anotar | ficam |
| Juntar duas marcadas | do início da primeira ao fim da segunda; se faltar uma, fica sem tempo |
| Dividir | as duas partes ficam sem tempo; as outras frases não mudam |
| Apagar | saem com a frase; as vizinhas não mudam |
| Dividir de novo | todos se perdem, com a confirmação que já existe |
| Copiar variante | não vão na cópia, como o áudio |
| Trocar o áudio | os da variante são apagados quando o novo é confirmado; antes de escolher o arquivo, a tela pergunta |

### Salvar

- **A marcação faz parte do documento:** vale pelo botão Salvar, com a mesma `revision`, como manda a arquitetura §4. Ela depende
  das frases abertas na tela, que podem ter mudanças não salvas. "Salvar marcações", no fim, é o mesmo Salvar.
- Dá para salvar pela metade e continuar depois, da primeira frase sem tempo.
- **Sair sem salvar** usa a pergunta que já existe. **Duas abas** usam o aviso de conflito que já existe, agora citando as marcações.
- **O envio diz de qual áudio são os tempos.** Se o áudio foi trocado em outra aba, o servidor salva o resto, descarta só esses
  tempos e a tela avisa. Assim ninguém fica impedido de salvar o texto.
- O servidor recusa tempo pela metade, fora de ordem, sobreposto ou além da duração do áudio. Os campos novos são obrigatórios:
  uma aba com o app antigo recebe erro em vez de apagar marcações.

### Marcando

- **Modo próprio dentro do passo 3**, na URL (`?passo=3&modo=marcar`): o Voltar do navegador ou do celular sai do modo, não do texto.
  Sem áudio, sem frases ou com tudo marcado, a URL abre o passo 3. Trocando o áudio, o botão fica desligado.
- Abre pausado, na primeira frase sem tempo e **a 0,75×**, com opção de 1×. A escolha vale só enquanto se marca.
- **Um botão só:** começar ou continuar quando pausado, "Fim da frase N" quando toca e "Salvar marcações" no fim. No toque e no
  mouse, vale o instante em que o botão desce, não quando solta.
- **Continuar volta ao início da frase atual**, para ouvi-la inteira.
- **Teclado:** espaço faz o mesmo que o botão, onde quer que esteja o foco, e Enter aciona o botão focado. Segurar o espaço conta uma
  vez. `Z` desfaz. Com um diálogo aberto, os atalhos não valem.
- **Desfazer** apaga a última marca e volta ao início daquela frase, tocando se já tocava. Repetir desfaz as anteriores; sem marca
  feita agora, apaga a da última frase marcada.
- **Recomeçar** apaga as marcas da variante, com confirmação.
- **Celular:** tela cheia, sem barra inferior, com o botão de 80 px embaixo, ao alcance do polegar.
- A onda só mostra o andamento. Esconder a aba ou bloquear a tela pausa.
- **Falha ao tocar** mantém as marcas, e "Tentar de novo" volta ao início da frase atual.

### Ajuste fino

- Na lista do passo 3 e enquanto se marca: fim com − e + de 0,1 s e "Ouvir trecho". O fim empurra o início da seguinte quando os dois
  estão encostados.
- O início só aparece quando não está encostado numa frase anterior: na primeira frase ou depois de um espaço.
- O tempo aparece em décimos e é guardado em ms.

### Motor

- **Trecho:** toca do início ao fim pedidos e para. O laço confere a cada quadro; com a aba escondida, um temporizador garante a
  parada. Depois volta, pausado, ao ponto de antes se o áudio é o mesmo. Se tocava outro áudio, ele é substituído, como no "Tocar".
- **Velocidade** entra no motor, sem mudar o tom, e chega à tela bloqueada. Sair da marcação volta a 1×.
- **Marcar substitui o que tocava**, inclusive a fila, como "Tocar" já faz. O mini-player some enquanto se marca.
- **O ponto guardado no aparelho não muda** durante a marcação nem ao ouvir um trecho. Ao sair, o áudio fica pausado no começo e
  só então é guardado.
- Pausar pelo fone ou pela tela bloqueada funciona e pausa a marcação.

### Telas

- O passo 3 passa a se chamar **"Áudio e marcação"**, também no menu "⋯". A barra mostra quantos áudios foram enviados e, com todos,
  quantas frases estão marcadas; a aba da variante mostra "4/20".
- Faltando marcar, a ação principal é "Marcar frases" e "Concluir" fica de contorno, mas ligado. Com tudo marcado, ela volta a ser
  "Concluir".
- **Lista:** "Incompleto · falta marcação" quando alguma frase está sem tempo, depois de "faltam frases" e "falta áudio". Os textos
  que hoje estão completos passam a mostrar isso até serem marcados.
- **Ajustes:** "Desconto do toque", de 0 a 500 ms, de 25 em 25.
- **Seed:** um texto todo marcado, um pela metade e um com áudio e sem marcação.

## Critérios

### Regras e servidor

- **C-01** Marcar, desconto a 0,75× e 1×, mínimo, fechar sozinha, buraco no meio, vários buracos, desfazer, recomeçar e ajuste nos
  limites (unitário).
- **C-02** Cada linha da tabela "O que muda os tempos", com um lado sem tempo, na primeira e na última frase (unitário).
- **C-03** Salvar e ler devolve os tempos. Mudar só um tempo sobe a `revision`; versão antiga é recusada. Texto anterior à migração
  abre sem tempos (banco).
- **C-04** Recusados sem gravar nada: tempo pela metade, fora de ordem, sobreposto, além da duração, em variante sem áudio e envio
  sem os campos (banco).
- **C-05** Confirmar um áudio novo apaga os tempos só daquela variante; falhar ou repetir a confirmação não apaga. Salvar com o áudio
  antigo grava o resto e descarta os tempos (banco).
- **C-06** Trocar o áudio e salvar ao mesmo tempo não deixam tempo do áudio antigo no novo, nas duas ordens (banco, por mutação).
- **C-07** Motivo do incompleto na ordem certa, com várias variantes (unitário e banco). Desconto salva, valida limites e é de cada
  usuário (banco).

### Motor

- **C-08** Trecho para no fim, volta ao ponto, para com a aba escondida e a 0,75×; tocar, trocar ou fechar no meio cancela a parada
  antiga (unitário, por mutação).
- **C-09** Velocidade aplicada a cada áudio carregado, informada à Media Session e de volta a 1× ao sair (unitário).
- **C-10** Durante marcação e trecho nada é gravado no aparelho, inclusive ao recarregar; ao sair, é (unitário e e2e).

### Telas

- **C-11** Enviar, marcar tudo com espaço, salvar, recarregar e ver os tempos; o cartão da lista deixa de ser incompleto (e2e).
- **C-12** Com áudio de blocos conhecidos, cada marca cai no instante do toque menos o desconto, com folga de 100 ms, a 0,75× e 1×
  (e2e).
- **C-13** Espaço com foco em outro botão marca uma vez e não aciona o botão; segurar, toque duplo e diálogo aberto (DOM e e2e).
- **C-14** No celular, marcar por toque vale ao descer o dedo; Voltar sai do modo sem perder marcas (e2e com toque).
- **C-15** Salvar pela metade e continuar; faltaram frases; buraco no meio; desfazer depois do fim (DOM e e2e).
- **C-16** Sair sem salvar pergunta. Duas abas de verdade: conflito ao salvar e áudio trocado na outra aba (e2e).
- **C-17** A rede cai marcando: marcas ficam e "Tentar de novo" volta ao início da frase (e2e).
- **C-18** "Ouvir trecho" para no fim no navegador, com folga de 100 ms; ajuste move a vizinha (e2e).
- **C-19** Mini-player some marcando e volta ao sair, com o áudio pausado no começo (e2e).
- **C-20** Cada estado do protótipo no passo 3, na marcação, na lista e em Ajustes (DOM).
- **C-21** Foco não se perde ao entrar, sair, desfazer, concluir e recomeçar. As marcas não são anunciadas por cima do áudio; fim,
  falta e falha são (DOM e e2e).

### Fechamento

- **C-22** Axe sem violações, claro e escuro, toque de 44 px e sem rolagem horizontal em 390 px. Capturas em 1280 e 390 px
  conferem com o protótipo. Com 200 frases, marcar continua fluido (medido).
- **C-23** `pnpm gate:all` e `pnpm e2e` verdes, com o gate dentro de 60 s, na máquina e no CI.

## Limites conhecidos

- Se o navegador ou a bateria fechar a página antes do Salvar, as marcas não salvas se perdem.
- A duração vem da leitura do arquivo e pode diferir alguns centésimos do que o player informa. Em MP3 de taxa variável, o salto para
  o início de um trecho pode errar um pouco.
- O e2e roda no Chromium. A precisão do toque no iPhone fica para o teste do fim do MVP.
- A URL do modo não leva a variante: com duas variantes, recarregar marcando abre a primeira. As marcas vão sempre para a variante
  aberta. No computador, a tela de marcação não diz qual é, como no protótipo.
- Se a consulta de áudios falhar, o passo 3 aparece como se a variante não tivesse áudio, sem aviso de erro (já era assim na 1.3).
- A parada do trecho com a aba escondida foi medida com a visibilidade simulada, não com a limitação real do navegador.

## Mudanças na arquitetura

Autorizadas pelo dono em 2026-12-11:

1. §3, Marcação: o desconto é proporcional à velocidade, e a última frase fecha sozinha.
2. §3, Upload: confirmar um áudio novo apaga os tempos da variante.
3. §4, SSR: o texto manda a marcação usar `ssr: 'data-only'`, mas a rota do cadastro usa SSR normal desde a 1.2 e o motor já trata
   o servidor. "Marcação" saiu dessa linha, e da regra de frontend que a repetia.
