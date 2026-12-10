# 1.2: Cadastro, passo 1

Porte: grande · Cumpre: arquitetura.md §2 (`text`, `tag`, `text_variant`, `sentence`), §4 (Formulários,
Cadastro em etapas, SSR), §6 (Server functions) · Protótipos: `design/telas/cadastro.html` (Passo 1 e estados),
`design/telas/textos-login-ajustes.html` (cartões, primeiro uso, carregando e erro)

## Objetivo

Cadastrar e editar um texto: dados, tags, variantes, frases e notas, com salvamento pelo botão Salvar.
Uma lista simples em Textos mostra o que foi cadastrado e abre cada texto para editar.

## Fora

- Busca, filtros, ordenação, "incompleto", menu "⋯", arquivar e apagar (1.2b).
- Traduções e notas por frase, tradução completa (1.2c). Áudio (1.3) e tempos (1.5).
- Detalhe do texto e notas formatadas (1.6). A lista do que ficou para depois do MVP está no `backlog.md`.

## Decisões

### Dados

- **Tabelas novas:** `text`, `tag`, `text_tag`, `text_variant`, `sentence`. Cada coluna entra na entrega que a usa, como
  na 1.1: ficam para depois `archived_at` (1.2b), `full_translation`, `translation` e `note` (1.2c), as de áudio (1.3) e
  os tempos (1.5).
- **Número:** sequencial por usuário, dado na criação, único por usuário, não muda. Duas criações ao mesmo tempo
  recebem números diferentes.
- **ID do texto:** nasce no navegador (UUID v7) ao abrir "Novo texto". Se a resposta se perder e eu salvar de novo,
  não surge um segundo texto. Variantes e frases recebem ID do servidor.
- **Salvar grava o documento inteiro** numa transação: dados, tags, variantes e frases. Ou grava tudo, ou nada.
- **Identidade das frases:** frase mantida ou corrigida conserva o ID. Ao dividir, a primeira parte conserva o ID;
  ao juntar, fica o da primeira. "Dividir de novo" cria frases novas. ID que não é da variante conta como frase nova.
- **Versão (`revision`):** sobe 1 a cada salvamento. Se a versão enviada não é a atual, o servidor recusa sem gravar,
  a não ser que o conteúdo gravado já seja igual ao enviado (resposta perdida): aí responde como salvo.

### Regras (em `src/domain`)

- **Divisão:** corta em `. ! ? …` (e `?!`, `...`) seguido de espaço e de algo que não comece com minúscula; aspas e
  parênteses de fechamento ficam na frase. Toda quebra de linha encerra a frase e o parágrafo.
- **Não corta** em Mr., Mrs., Ms., Dr., Prof., St., Jr., Sr., vs., etc., iniciais (J. K.), decimais, "No. 5" e
  numeração de lista ("1. Open"). "a.m.", "p.m." e "U.S." cortam só antes de maiúscula. As regras são as mesmas nos
  seis idiomas.
- **Texto completo:** montado das frases, com espaço entre frases e linha em branco entre parágrafos. Dividir esse
  texto de novo, sem ajustes à mão, dá as mesmas frases.
- **Juntar** duas frases mantém o fim de parágrafo da segunda. **Apagar** a última do parágrafo passa o fim de
  parágrafo para a anterior.
- **Tags:** minúsculas, sem `#`, espaço vira hífen, acento fica; só letras, números e hífen; até 30 caracteres, 10 por
  texto, sem repetir. Tag que não está em nenhum texto é apagada ao salvar.
- **Limites:** título de 1 a 120 caracteres; texto de até 20 mil por variante; até 500 frases por variante; notas de
  até 20 mil; de 1 a 4 variantes, com nome de até 40, obrigatório e sem repetir quando há mais de uma.
- **Fonte:** vazia ou URL `http(s)`; sem protocolo, completa com `https://`.
- **Idiomas:** lista e regra da 1.1 (texto e tradução diferentes). Texto novo começa com os padrões de Ajustes.

### Tela

- **Rotas:** `/textos`, `/textos/novo`, `/textos/$textId/editar`. Depois do primeiro Salvar, a URL passa para a de
  edição sem recarregar a tela. `/textos/$textId` fica livre para o detalhe (1.6).
- **Formulário:** TanStack Form + Zod; o mesmo esquema no cliente e no servidor.
- **Salvar:** exige título. Variante sem frases pode ser salva. Texto colado ou alterado que ainda não foi dividido
  impede salvar, com "Divida o texto em frases antes de salvar", e a tela vai para a variante em questão.
- **Estados:** "Nada salvo ainda", "Mudanças não salvas", "Salvando…", "Salvo", "Não foi possível salvar". Durante o
  envio o botão fica desabilitado; o que eu digitar nesse tempo continua na tela como "Mudanças não salvas".
- **Falha de rede:** nada some da tela; clico em Salvar de novo.
- **Outra aba salvou:** aviso com "Carregar a versão salva" (descarta o que está na tela) e "Salvar a minha"
  (substitui a versão da outra aba).
- **Sair com mudanças:** navegar pelo app abre "Sair sem salvar?"; fechar ou recarregar usa o aviso do navegador.
- **Passos:** a barra de passos só aparece quando houver o passo 2 (1.2c). No celular, o cadastro esconde a navegação
  de baixo, como no protótipo.
- **Lista:** mais recente primeiro; cartão com número, título, fase, tags e número de frases da primeira variante.
  Clicar abre a edição. Primeiro uso, carregando e erro como no protótipo.
- **Texto que não existe ou é de outro usuário:** "Texto não encontrado", com link para Textos.

### Ambiente

- Seed com 3 textos fictícios em fases diferentes, ainda sem áudio (entra na 1.3). Nenhum pacote novo no
  `package.json`; os componentes do shadcn que faltarem vêm pelo CLI.

## Critérios

### Fase A: regras, banco e servidor

- **C-01** A divisão segue as regras: casos de Mr., iniciais, a.m. antes de minúscula e de maiúscula, 3.50, aspas com
  `she asked`, `?!`, reticências, "No. 5", lista numerada, quebra de linha, texto vazio e só espaços (unitário).
- **C-02** O texto de exemplo do protótipo dá 16 frases; montar o texto completo e dividir de novo dá as mesmas frases
  e parágrafos (unitário).
- **C-03** Juntar, dividir, editar e apagar seguem as regras de ID e de parágrafo (unitário).
- **C-04** `#Vida Diária` vira `vida-diária`; repetidas, vazias e a 11ª não entram (unitário).
- **C-05** Salvar e ler devolve o mesmo documento, na mesma ordem. Salvar de novo mantém os IDs das frases mantidas e
  corrigidas, cria as novas e apaga as que saíram (banco).
- **C-06** O servidor recusa, sem gravar nada, cada limite estourado, idioma inválido ou igual, fonte
  `javascript:`, zero ou 5 variantes e nomes repetidos. Erro no meio da gravação desfaz tudo (banco).
- **C-07** Duas criações simultâneas recebem números diferentes; enviar a mesma criação duas vezes gera um texto
  (banco, com conexões de verdade).
- **C-08** Versão antiga é recusada e não altera nada; dois salvamentos simultâneos da mesma versão: um grava, o outro
  é recusado; versão antiga com conteúdo igual ao gravado responde como salvo (banco).
- **C-09** Um usuário não lista, lê nem altera texto ou tag de outro, nem usando IDs de variante ou frase alheios; sem
  sessão, toda função responde 401 (banco).
- **C-10** Tag sem texto some ao salvar; tag usada em outro texto fica (banco).

### Fase B: cadastro

- **C-11** Colar, dividir, juntar, cortar no ponto escolhido, editar e apagar funcionam com mouse e teclado, e o foco
  não se perde depois de cada ação (DOM).
- **C-12** "Editar texto completo" avisa que os ajustes se perdem; "Cancelar" volta às frases como estavam (DOM).
- **C-13** Tag entra pelo botão e por Enter; clicar numa já usada adiciona; Enter na tag não salva o texto (DOM).
- **C-14** Criar variante vazia e por cópia, renomear e apagar, com mínimo de 1 e máximo de 4; mudar uma não altera a
  outra (DOM).
- **C-15** Sem título ou com texto não dividido, não envia nada, mostra a mensagem e leva o foco ao campo (DOM).
- **C-16** Falha mantém tudo e Salvar de novo grava; mudança feita durante o envio não se perde nem aparece como salva;
  clique duplo em Salvar gera um envio (DOM).
- **C-17** Duas abas: a segunda a salvar vê o aviso; cada um dos dois botões faz o que diz (e2e).
- **C-18** Sair com mudanças pergunta e "Continuar editando" mantém tudo; sem mudanças, sai direto (e2e).

### Fase C: lista e fechamento

- **C-19** Cadastrar, salvar, recarregar e voltar à lista mostra o texto com número e frases certos, sem erro de CSP no
  console. Texto novo traz os idiomas de Ajustes (e2e sobre o build).
- **C-20** Lista com primeiro uso, erro com "Tentar de novo" e ordem; texto inexistente mostra "Texto não encontrado"
  (DOM e e2e).
- **C-21** Axe sem violações no cadastro e na lista, claro e escuro; sem rolagem horizontal em 390 px.
- **C-22** Capturas em 1280/390, claro/escuro, conferem com os protótipos.
- **C-23** `pnpm gate:all` e `pnpm e2e` verdes; gate dentro de 60 s.

## Limites aceitos

- Se o navegador travar ou fechar à força, perde-se o que não foi salvo.
- "7 a.m. Monday" corta em "a.m."; junto à mão.
- "Salvar a minha" substitui o texto inteiro, sem mesclar com o da outra aba.
- Se a resposta de um Salvar se perder depois de gravar e eu mudar algo antes de salvar de novo, aparece o aviso de
  outra aba, embora a gravação tenha sido minha. Nada se perde; "Salvar a minha" resolve.
- Sessão expirada ao salvar aparece como "Não foi possível salvar". O que digitei fica na tela; entro de novo em outra
  aba e salvo.
- Letra maiúscula sozinha antes do ponto conta como inicial, menos "I": "Plan B. Then" não corta; divido à mão.
- `textarea`, `dialog`, `alert-dialog` e `checkbox` de `shared/ui` foram escritos sobre o Base UI, no padrão do shadcn,
  porque a saída do CLI alterava o `package.json`.
- O axe do e2e roda sem a regra de contraste: nos tokens do protótipo, texto claro sobre `primary` (botões "Novo texto" e
  "Salvar") e "Áudio" em `text-primary` medem 3,87:1, e a fase "Novo" mede 4,21:1 no claro e 3,82:1 no escuro, abaixo dos
  4,5:1 da regra de design. Mudar token é decisão do dono; ao ligar `contrast: true` em `e2e/support/axe.ts` o teste
  passa a cobrar.
