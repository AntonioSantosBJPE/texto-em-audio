# 1.3: Upload de áudio

Porte: médio · Cumpre: arquitetura.md §2 (`audio_file`, `audio_file_id`), §3 (Storage, Upload), §4 (Cadastro em etapas),
§6 (Storage), §8 (seed, Garage no CI) · Protótipos: `design/telas/cadastro.html` (Passo 3, estados e barra com 3 passos)
e `design/telas/textos-login-ajustes.html` ("falta áudio", menu "⋯", apagar)

## Objetivo

Enviar o áudio de cada variante pelo passo 3 do cadastro, direto do navegador ao storage, e ver na lista o que está sem
áudio.

## Fora

- Ouvir o áudio e a URL de leitura (1.4). Marcar as frases (1.5); até lá o passo se chama "Áudio".
- Tirar o áudio sem pôr outro no lugar. Áudio por frase. Conversão no servidor.

## Decisões

### Dados

- **Tabela `audio_file`** como na arquitetura, mais `file_name` (até 255 caracteres), que a tela mostra.
  `text_variant` ganha `audio_file_id`, opcional.
- **O áudio fica fora do documento:** é gravado quando o envio termina, sem passar pelo Salvar e sem mudar a `revision`.
  Assim, um envio não gera conflito com o texto aberto em outra aba, e o Salvar não mexe no áudio.
- A tela lê os áudios do texto numa consulta própria.

### Envio

1. O navegador confere a extensão (`.mp3`, `.m4a`) e o tamanho (até 50 MB, 50 × 1024 × 1024 bytes), decodifica o arquivo
   e calcula duração e onda (1.000 pontos inteiros de 0 a 100). Arquivo que não decodifica não é enviado.
2. O servidor confere o dono da variante, cria o registro pendente e devolve a URL de envio, válida por 15 min, com tamanho
   e tipo assinados.
3. O navegador envia direto ao storage, com progresso e cancelamento.
4. Na confirmação, o servidor confere tamanho e tipo no storage e, numa transação só, marca `ready`, liga à variante e
   solta o áudio antigo. Se não bater, apaga o arquivo e responde com erro.

- O tipo vem da extensão (`audio/mpeg` ou `audio/mp4`), porque o navegador varia no que informa para M4A.
- Confirmar duas vezes dá o mesmo resultado. "Tentar de novo" não pede o arquivo outra vez; se só a confirmação falhou,
  repete só a confirmação.
- **Trocar:** o áudio antigo vale até o novo ser confirmado. Trocar em duas abas: fica o último confirmado.
- **Variante ou texto apagado durante o envio:** a confirmação responde que não existe mais, e o arquivo é apagado.

### Arquivos sem dono

- Trocar áudio, apagar variante (ao salvar) e apagar texto removem o arquivo do storage depois do commit. Falha do storage
  não impede a ação: o registro sem variante fica e é limpo depois.
- Começar um envio limpa, só do mesmo usuário, os pendentes há mais de 24 h e os prontos sem variante. Erro na limpeza não
  impede o envio. O registro só sai depois que o arquivo saiu.

### Tela

- **Rota:** `/textos/$textId/editar?passo=3`. O menu "⋯" ganha "Áudio", também nos arquivados.
- **Passo 2** ganha "Próximo: áudio", com a mesma regra do passo 1: salva e só avança se gravou.
- **"Concluir"** salva o que faltar e volta à lista; fica desligado durante um envio. Dá para concluir sem áudio.
- **Variante nova ainda não salva** mostra o aviso do protótipo; depois do Salvar, aceita o áudio na hora.
- Variante sem frases aceita áudio. Cópia de variante não leva o áudio.
- **O envio continua** ao trocar de passo ou de variante, e cada variante envia o seu. Sair do texto pergunta; fechar a aba
  usa o aviso do navegador.
- Arrastar funciona na área vazia e no cartão do áudio. Mais de um arquivo: usa o primeiro. Soltar fora da área não abre o
  arquivo no navegador.
- **Lista:** um só motivo por cartão, o primeiro que falta: "faltam frases", depois "falta áudio".

### Infra

- `StorageAdapter` em `src/server/storage`: assinar envio, consultar e apagar. Pacote novo: `@aws-sdk/s3-request-presigner`,
  na versão do SDK já usado.
- O e2e passa a usar o Garage de verdade, com bucket e CORS próprios, na máquina e no CI. Os testes de banco usam um
  storage em memória.
- O seed envia os áudios fictícios e cobre três casos: completo, falta o áudio de uma variante e sem frases. Banco que já
  tem os textos do seed recebe os áudios que faltam.

## Critérios

### Regras e servidor

- **C-01** Extensão, tamanho (limite exato e um byte acima), nome longo, pontos da onda (silêncio, canais, arquivo mais
  curto que 1.000 amostras) e motivo do incompleto (unitário).
- **C-02** Com o Garage: o envio assinado grava; tamanho ou tipo diferente do assinado, URL vencida e leitura sem
  assinatura são recusados (e2e).
- **C-03** Confirmar grava, liga e solta o antigo. Tamanho ou tipo que não bate e arquivo ausente não gravam. Repetir dá o
  mesmo resultado (banco).
- **C-04** Um usuário não envia nem confirma na variante de outro. Sem sessão, 401. Duração, pontos, nome, tamanho e tipo
  fora do limite são recusados (banco).
- **C-05** Trocar, apagar variante e apagar texto removem o arquivo só depois do commit; com o storage fora, a ação vale e
  o envio seguinte limpa. Salvar o texto mantém o áudio (banco).
- **C-06** A limpeza apaga pendente de mais de 24 h e pronto sem variante, e mantém pendente recente, áudio em uso e os de
  outro usuário (banco).
- **C-07** Duas confirmações ao mesmo tempo na mesma variante, e confirmar junto com apagar o texto, não deixam registro
  ligado a arquivo apagado (banco).

### Tela

- **C-08** Enviar, recarregar e ver nome, duração, tamanho e onda; o cartão da lista deixa de mostrar "falta áudio" (e2e).
- **C-09** Cada estado do protótipo: lendo, enviando, conferindo, rede, formato, tamanho, ilegível e trocando (DOM).
- **C-10** Cancelar ou falhar ao trocar mantém o áudio antigo. Depois de cancelar, uma resposta atrasada não liga o áudio
  (DOM).
- **C-11** Envio em andamento com troca de passo, de variante e Salvar no meio termina na variante certa. Sair pergunta, e
  cancelar interrompe o envio (DOM e e2e com rede atrasada).
- **C-12** "Próximo: áudio" e "Concluir" com sucesso, falha e conflito. Variante nova aceita áudio depois do Salvar (DOM).
- **C-13** `?passo=3` abre direto e recarrega; texto novo não chega ao passo 3 antes do primeiro Salvar (e2e).
- **C-14** Tudo funciona por teclado, o foco não se perde, e o progresso é anunciado sem repetir a cada 1% (DOM e e2e).

### Fechamento

- **C-15** Com a CSP do build, MP3 e M4A são lidos e enviados no Chrome. Arquivo de 50 MB: tempo e memória medidos e
  registrados, com a tela respondendo.
- **C-16** Axe sem violações, claro e escuro. Sem rolagem horizontal em 390 px e área de toque de 44 px.
- **C-17** Capturas em 1280 e 390 px, claro e escuro, conferem com o protótipo, inclusive a barra nos passos 1 e 2.
- **C-18** `pnpm gate:all` e `pnpm e2e` verdes, com o gate dentro de 60 s, na máquina e no CI.

## Limites aceitos

- Duração e onda vêm do navegador, e o servidor só confere os limites: o dono do texto é o único que as usa.
- Ler o arquivo gasta memória conforme a duração: 50 min chegam a 2,4 GB no computador. Num celular, um áudio assim pode
  aparecer como "não foi possível ler" ou fechar a aba. Textos de poucos minutos não sofrem com isso.
- Sair do texto nos instantes de "Conferindo…" não desfaz a confirmação: o áudio pode ficar salvo.
- Quem tem a tela aberta enquanto o áudio é trocado em outra aba vê o antigo até a consulta ser refeita.
- Arquivo que sobrou fica no storage até o próximo envio do usuário.
