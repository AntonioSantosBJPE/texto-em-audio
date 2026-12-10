# 1.2c: Cadastro, passo 2

Porte: médio · Cumpre: arquitetura.md §2 (`full_translation`, `translation`, `note`), §4 (URL, Formulários, Cadastro em
etapas), §6 (Server functions) · Protótipos: `design/telas/cadastro.html` (Passo 2, estados e "o que muda" no Passo 1) e
`design/telas/textos-login-ajustes.html` (menu "⋯")

## Objetivo

Escrever a tradução e a nota de cada frase e a tradução completa de cada variante, com ajuda para distribuir a
tradução completa nas frases vazias.

## Fora

- Passo 3 e sua entrada na barra (1.3). Mostrar traduções e notas no estudo (1.6).
- Depois do MVP: montar a tradução completa a partir das frases; "Dividir de novo" sem perder traduções.

## Decisões

### Dados

- **Colunas novas:** `full_translation` em `text_variant`; `translation` e `note` em `sentence`. Vazias por padrão.
- **Salvar continua gravando o documento inteiro**, com uma só `revision` para os dois passos. Os campos novos são
  obrigatórios no envio: uma aba com o app antigo recebe erro em vez de apagar traduções. A comparação "o gravado já é
  igual ao enviado" também olha os campos novos.
- **Limites:** tradução da frase e nota, 2 mil caracteres cada; tradução completa, 30 mil.
- **Texto puro:** a tradução da frase fica em uma linha (quebra colada vira espaço); nota e tradução completa guardam as
  quebras. Só espaços conta como vazio.

### Ajustes nas frases

- **Corrigir** mantém tradução e nota. **Juntar** une as duas (tradução com espaço, nota com quebra de linha).
  **Dividir** deixa ambas na primeira parte. **Apagar** leva junto, sem confirmação.
- **"Dividir de novo"** perde as traduções e notas das frases e mantém a tradução completa. Pede confirmação, com a
  quantidade, só quando há tradução ou nota na variante.
- **Variante por cópia** leva traduções, notas e tradução completa.
- **Trocar o idioma da tradução** não apaga nada; a linha de aviso só aparece enquanto o idioma for outro e houver tradução.

### Passos

- **Rota:** `/textos/$textId/editar?passo=2`. Valor inválido abre o passo 1.
- **Um documento aberto para os dois passos:** trocar de passo, pela barra ou pelo histórico, não salva, não pergunta e
  não perde nada. A variante escolhida vale nos dois. Só sair do texto pergunta.
- **Texto ainda não dividido** impede ir ao passo 2, com a mensagem da 1.2.
- **"Próximo: traduções"** salva e só avança se gravou; sem mudanças, só avança. Em texto novo, o passo 2 fica desligado
  até o primeiro Salvar.
- **Erro em campo do outro passo** (título vazio, tradução longa depois de juntar): Salvar leva ao passo, à variante e ao
  campo.
- **Conflito:** o aviso diz que "Salvar a minha" substitui também traduções e notas.
- **Lista:** o menu "⋯" ganha "Traduções e notas", também nos arquivados. O cartão abre o passo 1.

### Tela do passo 2

- **Contagem:** por variante nas abas e no quadro; a barra de passos soma todas.
- **Teclado:** na tradução, Enter vai à próxima frase e Shift+Enter à anterior. Na nota, Enter quebra a linha.
- **"Próxima sem tradução"** segue a partir da última frase visitada e volta ao começo no fim da lista.
- **Nota** esvaziada some ao sair do campo e volta o botão "Adicionar nota".
- Todas as frases ficam na tela, sem paginação.

### Distribuir nas frases vazias

- Divide a tradução completa com as regras da 1.2 e alinha com a variante aberta:
  1. mesmo número de parágrafos: um a um, só nos que têm a mesma quantidade de frases;
  2. senão, mesmo total de frases: na ordem;
  3. senão, não preenche nada.
- Só preenche frase vazia. A já traduzida ocupa o seu lugar no alinhamento.
- Frase preenchida fica marcada como "sugerida · confira" até eu editar ou salvar. "Desfazer" esvazia só as que ainda
  estão marcadas. Trocar de passo ou de variante fecha o aviso e mantém as marcas.
- O aviso lista até 3 parágrafos que ficaram de fora e resume o resto ("e mais 5").

## Critérios

### Regras e servidor

- **C-01** Corrigir, juntar, dividir e apagar tratam tradução e nota como acima, inclusive com um lado vazio (unitário).
- **C-02** Distribuir: tudo, parágrafo que não bate, total igual com parágrafos diferentes, nada bate, uma frase por linha
  e frase já traduzida no meio (unitário).
- **C-03** Salvar e ler devolve os campos novos. Texto anterior à migração abre com eles vazios (banco).
- **C-04** Mudar só uma tradução, uma nota ou a tradução completa sobe a `revision`; versão antiga é recusada, e com
  conteúdo igual responde como salvo (banco).
- **C-05** O servidor recusa, sem gravar nada, cada limite estourado e envio sem os campos novos (banco).

### Tela

- **C-06** Passo 1 alterado, passo 2 alterado e um só Salvar gravam os dois. Trocar de passo pela barra e por voltar e
  avançar mantém tudo e não pergunta; sair do texto pergunta (DOM e e2e).
- **C-07** "Próximo" salva e avança; com falha, conflito, sem título ou texto não dividido, fica no passo 1 (DOM).
- **C-08** `?passo=2` abre direto, recarrega no mesmo lugar e, com valor inválido, abre o passo 1. O menu da lista e dos
  arquivados leva ao passo 2 (e2e).
- **C-09** Salvar com erro no outro passo leva ao campo certo (DOM).
- **C-10** Enter, Shift+Enter, "Próxima sem tradução" e nota funcionam por teclado, e o foco não se perde (DOM).
- **C-11** Distribuir, editar uma sugerida, desfazer e salvar; as marcas somem ao salvar e ficam se o salvamento falhar
  (DOM).
- **C-12** "Dividir de novo" confirma com a quantidade certa e não pergunta sem tradução nem nota; cópia de variante leva
  tudo, e mudar uma não altera a outra (DOM).
- **C-13** Duas abas, uma em cada passo: o conflito aparece e os dois botões fazem o que dizem. Texto apagado em outra
  aba desliga o Salvar no passo 2 (e2e).
- **C-14** Contagens, variante sem frases e tudo traduzido (DOM).
- **C-15** Com 500 frases, digitar numa não redesenha as outras (DOM). Tempo entre tecla e tela, medido no build, abaixo
  de 100 ms e registrado.

### Fechamento

- **C-16** Axe sem violações no passo 2, nos avisos e no diálogo, claro e escuro. Sem rolagem horizontal em 390 px e área
  de toque de 44 px.
- **C-17** Capturas em 1280 e 390 px, claro e escuro, conferem com o protótipo.
- **C-18** `pnpm gate:all` e `pnpm e2e` verdes, com o gate dentro de 60 s.

## Limites aceitos

- Juntar uma frase traduzida com uma vazia conta como traduzida, com a tradução incompleta.
- Se a quantidade bater por acaso, com frases em ordem diferente, a sugestão sai trocada; por isso fica marcada.
- A tradução completa e as traduções das frases podem divergir, sem aviso.
- "Salvar a minha" continua substituindo o texto inteiro, como na 1.2.
