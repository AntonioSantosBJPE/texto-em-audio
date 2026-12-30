# Lições

Lição que se repete em duas entregas vira regra (`.claude/rules/`) ou script (gate), com o ok do
dono e a prova de que pega o caso (arquitetura §1 e §7). Mais recente primeiro.

## Formato

### AAAA-MM-DD · <entrega> · <título curto>

- **Aconteceu:** <fato, sem culpa>
- **Mudar:** <o que fazer diferente; se repetir, regra ou script>

### 2026-12-30 · 4.11 · "Nada aparece" conferido antes de o momento passar

- **Aconteceu:** dois e2e afirmavam ausência logo de cara e passavam com o app quebrado, bastando a rede ou o banco atrasar.
- **Mudar:** antes de afirmar ausência, esperar um sinal de que o momento passou; sem sinal, tempo fixo com o porquê no comentário.

### 2026-12-30 · 4.11 · Clique antes de a tela inteira responder se perdia, e o CI pagava em rodadas vermelhas

- **Aconteceu:** a espera de hidratação dos e2e aceitava o primeiro elemento pronto; a casca responde antes do pedaço da tela, e o clique
  nesse intervalo se perdia. Cada rodada vermelha mostrava um teste diferente, e corrigir um por vez não acabava.
- **Mudar:** com falhas raras em testes variados, procurar a causa comum: rodar a suíte com atraso aleatório curto (20 a 120 ms) na rede
  mostrou em minutos o que o CI levava dias para sortear. Uma das falhas era defeito do app (passo do texto novo logo após o primeiro Salvar).

### 2026-12-30 · 4.11 · Contador ligado antes do login contou o envio de outra tela

- **Aconteceu:** ao mudar a ordem dos arquivos, `ajustes` abriu uma fila e o teste que espera um envio contou dois: o outro era
  a conferência dos carimbos, que a Hoje faz depois do login. A corrida era antiga; a ordem só a mostrou. É a lição da 1.2 de novo.
- **Mudar:** interceptar e contar só depois de a tela do teste abrir. Virou linha em `.claude/rules/testing.md`.

### 2026-12-30 · 4.11 · Teste de nível mais baixo com o mesmo nome provava menos

- **Aconteceu:** três substitutos no DOM cobriam menos que o e2e que ia sair. Num deles as teclas chegavam todas no mesmo instante,
  e um atraso que não recomeça passava.
- **Mudar:** antes de retirar um teste, quebrar o comportamento e ver o substituto falhar; nome igual não é prova.

### 2026-12-30 · 4.3 · Condição "redundante" protegia uma corrida rara

- **Aconteceu:** uma comparação passou pela mutação sem derrubar teste, e o orquestrador pediu "prove ou tire". Tirada, tempos do áudio
  antigo podiam ser salvos no novo, com a troca feita em outra aba. A reverificação pegou antes do merge.
- **Mudar:** mutação que não derruba teste indica teste que falta. Só se tira a proteção depois de escrever o cenário de duas abas e
  de releitura pendente que ela cobriria.

### 2026-12-30 · 4.3 · Regra calibrada num só tipo de áudio piorou nos outros

- **Aconteceu:** ajustada só com capítulo lido, a regra atingiu as metas e caiu de 81% para 16% no diálogo, uso comum do app.
- **Mudar:** o conjunto de ajuste tem todos os tipos de uso desde o começo, e a prova traz resultado por tipo, não só o total.

### 2026-12-30 · 4.3 · Porta das filas de e2e tomada pela suíte de testes

- **Aconteceu:** `e2e:lanes` junto com `gate:all` caiu com "Port 45182 is already in use": a faixa 45181 em diante está dentro das portas que o
  Linux dá às conexões de saída, e uma conexão ao Postgres pegou a da fila.
- **Mudar:** não rodar os dois ao mesmo tempo; na 4.11, levar as filas para fora da faixa (abaixo de 32768).

### 2026-12-29 · 4.8 · Seletor de e2e por estrutura casou com a tela anterior

- **Aconteceu:** dar `lang` à frase do card fez o seletor "primeiro parágrafo com `lang`" do Desvendar aceitar o card que ainda estava na tela. O teste
  recarregava antes da troca e caiu só no CI; os arquivos rodados na máquina não incluíam o que falhou.
- **Mudar:** ajudante de e2e aponta para um marcador da própria tela. Ao mudar um atributo usado por seletores, buscar quem o usa em `e2e/`. Segunda vez com
  a tela anterior ainda visível (ver 4.4): candidata a regra em `testing.md`, à espera do dono.

### 2026-12-29 · 4.8 · Regra "nenhum texto com 10%" valia para lista vazia

- **Aconteceu:** com tudo concluído, não havia texto por concluir, e o aviso "poucas palavras marcadas" aparecia ao lado de cartões com 100%.
- **Mudar:** regra escrita com "nenhum" ou "todos" diz na spec o que vale quando o conjunto é vazio.

### 2026-12-29 · 4.4 · Aberta direto, a tela com SSR não baixa o código do loader

- **Aconteceu:** a lista aberta direto pelo endereço era lida no servidor, e o navegador nunca baixava o pedaço do loader. Sem rede, a volta do texto
  mostrava erro em vez da lista guardada. Os testes entravam sempre por Cards, e só o verificador abriu direto.
- **Mudar:** volta ou uso sem rede se testa também a partir da abertura direta e do recarregar, não só do caminho pelo menu.

### 2026-12-29 · 4.4 · Clique no controle de mesmo nome da tela anterior

- **Aconteceu:** o e2e clicava no filtro `#viagem` antes de a lista abrir e acertava o mesmo filtro em Cards (1 falha em 40).
- **Mudar:** tela que repete controles da anterior: esperar o título dela antes do primeiro clique.

### 2026-12-29 · 4.4 · Mexer no `vite.config.ts` leva todo commit à suíte inteira

- **Aconteceu:** com o arquivo no diff da branch, cada commit rodou tudo em 56 s dos 60 s do gate, e vários foram barrados só por tempo com outra
  carga na máquina.
- **Mudar:** em entrega que mexe nele, nada pesado roda junto do commit, e os commits se juntam por lote.

### 2026-12-29 · 4.5 · Toque duplo num link que sai da tela

- **Aconteceu:** dois toques no link do card guardavam a sessão com a chave da entrada errada, e a volta abria uma sessão nova. O toque duplo
  era testado nas notas e no desfazer, não na navegação. No DOM, o teste passava sem a correção porque a sorte fixa repetia a chave do histórico.
- **Mudar:** ação que guarda estado e navega se testa com dois toques, sem atraso e com 200 ms, e a volta confere o estado.

### 2026-12-29 · 4.5 · Cópia de trabalho em pasta ignorada pelo Biome

- **Aconteceu:** a cópia em `~/.cache` fez o Biome perder as regras de React e o lint falhar sem mudança nenhuma.
- **Mudar:** cópia para lote paralelo ou verificação fica fora da pasta do projeto e fora de pastas com ponto.

### 2026-12-29 · 4.2 · Falha do gate completo sem a saída guardada

- **Aconteceu:** o `gate:all` falhou uma vez nos testes e a saída tinha sido cortada; passou nas três rodadas seguintes e o teste instável
  não foi identificado. Antes, o Biome falhou porque a cópia da verificação ficou em `.claude/worktrees`, com outro `biome.json`.
- **Mudar:** guardar a saída inteira do `gate:all` em arquivo e só então cortar; cópia de verificação fora da pasta do projeto.

### 2026-12-28 · 4.1 · Medir antes de desenhar a leitura

- **Aconteceu:** ler o baralho inteiro para contar os cards levaria cerca de 300 ms com 16.000 cards; a medida veio antes da tela, e a leitura
  enxuta coube sem retrabalho.
- **Mudar:** número novo em tela com teto de tempo começa pela medida com volume, no pior estado (tudo para hoje) e na primeira chamada.

### 2026-12-28 · 4.6 · Faixa medida só no caminho feliz

- **Aconteceu:** a faixa flutuante da triagem cabia na tela, mas crescia com o aviso de falha e cobria controles; o teste só media sem falha.
- **Mudar:** peça flutuante ou perto de rodapé fixo se mede também no maior estado (falha, texto longo), e no protótipo entra o quadro da falha.

### 2026-12-28 · 4.6 · Teste que usava a primeira frase não provava qual frase

- **Aconteceu:** a palavra tocada estava na primeira frase; trocar "a frase tocada" por "a primeira" deixava tudo verde.
- **Mudar:** teste de "o item certo" escolhe um que não seja o primeiro, nem o atual, nem o único.

### 2026-12-28 · pendências · E2E que passa ou falha conforme a hora do dia

- **Aconteceu:** o e2e da ofensiva em risco simula 19:59 no fuso semeado, que muda com a hora real. Em parte do dia isso caía perto do
  vencimento do endereço do áudio (00:00 UTC); o app tentava renová-lo sem rede e a `main` ficou vermelha sem mudança no código.
- **Mudar:** com relógio simulado, conferir o que mais vence por hora; quem corta a rede de propósito permite o erro de rede no console.

### 2026-12-28 · pendências · Clique logo depois da rolagem perde a posição guardada

- **Aconteceu:** o roteador só guarda a rolagem depois do evento `scroll`. O e2e rolava e clicava em 5 ms: verde na máquina, vermelho no CI.
- **Mudar:** e2e que rola e navega espera o evento `scroll`; e2e novo de tempo ou rolagem roda com `--repeat-each=30` antes do push.

### 2026-12-28 · pendências · Faixa invisível do aviso flutuante bloqueava cliques

- **Aconteceu:** a região `role="status"` ocupou a largura toda e capturou o ponteiro. O clique do Playwright passava mesmo com o defeito.
- **Mudar:** em peça que flutua, o e2e clica por coordenada no que está ao lado dela.

### 2026-12-28 · 3.2 · Verificador aplicou a migração no banco de desenvolvimento

- **Aconteceu:** `pnpm db:migrate` usa o `DATABASE_URL` do `.env`, que é o banco de desenvolvimento do dono. A migração só criava uma tabela e
  nada se perdeu, mas entrou antes do merge.
- **Mudar:** o despacho de quem verifica dá o banco próprio e proíbe `db:migrate` sem o endereço dele na mesma linha.

### 2026-12-28 · 3.2 · Corte em `min-[px]` perdeu para o `md:`

- **Aconteceu:** `min-[1100px]:` ficou antes de `md:` no CSS gerado, e o card da meta quebrou no computador. O teste DOM não mede disposição.
- **Mudar:** corte próprio em rem (`min-[68.75rem]:`), como os do Tailwind, e e2e que mede a posição na tela real.

### 2026-12-24 · 2.2 · Medida boa com texto pequeno escondeu a lentidão

- **Aconteceu:** o e2e de cores usava frases curtas. Com 500 frases de 12 palavras, o pulo de frase ficou quase três vezes mais
  lento que na `main`, e só o verificador viu.
- **Mudar:** medir com o tamanho máximo previsto e frases de tamanho real, contra a `main`, já no lote que cria a peça.

### 2026-12-24 · 2.2 · Frentes em paralelo só se provam juntas

- **Aconteceu:** cada pasta media o próprio pacote e testava a própria tela. Juntas, os tamanhos mudaram, um import sumiu num
  merge sem conflito e um teste do quadro da palavra caiu por causa de um link criado na outra frente.
- **Mudar:** juntar as frentes cedo e rodar `gate:all`, tamanho e e2e na junção, não só em cada pasta.

### 2026-12-24 · 2.2 · Duas rodadas de e2e ao mesmo tempo derrubam uma à outra

- **Aconteceu:** `e2e:lanes` usa bancos e portas fixos. Duas pastas rodando juntas deram 10 e 14 falhas falsas, e a repetição
  custou mais que a espera.
- **Mudar:** um Playwright por vez na máquina, conferido com `pgrep -af playwright` antes de começar.

### 2026-12-24 · 2.2 · Envio pendurado escondia a releitura

- **Aconteceu:** no teste, a gravação nunca respondia, então a releitura que vem depois dela não rodava e o defeito não aparecia.
- **Mudar:** em fila otimista, testar também o envio que termina, com a releitura chegando depois.

### 2026-12-24 · 2.2 · Conformidade comparou com a seção errada do protótipo

- **Aconteceu:** o arquivo do protótipo tem seções de entregas antigas, e dois achados "altos" eram falsos.
- **Mudar:** o despacho diz o `id` da seção da entrega.

### 2026-12-16 · 1.10 · Componente do Base UI com `style` inline quebrou no SSR e só o e2e viu

- **Aconteceu:** o `Checkbox` do Base UI escreve `style` inline no HTML do servidor e a CSP (`style-src 'self'`) o bloqueia. O
  DOM de teste não aplica CSP, então gate e testes DOM passaram; só o e2e acusou. Trocado por `<input type="checkbox">` nativo.
- **Mudar:** antes de usar um componente do Base UI/shadcn em tela com SSR, ver se ele emite `style` inline; se emitir, usar o
  elemento nativo ou outra peça.
  Segunda ocorrência: virou regra em `.claude/rules/frontend.md` e no gate com o ok do dono (2026-12-16). Prova: o script
  `scripts/check-inline-style.ts` reprova os três `style=` de `detail-states.tsx` e `detail-parts.tsx` de antes da correção da 1.6
  (`git show 688dbaa^`), e `no-inline-style.dom.test.tsx` cai com o `Checkbox` cru na tabela (o `<input>` escondido sai com
  `style="clip-path:inset(50%);…"`). O `Select` cru também escreve `style`, mas as telas só o montam no navegador (`SelectFallback`),
  por isso o e2e nunca o acusou; o teste confere o uso real (`LanguageSelect`, `TimezoneSelect`).

## Lições

### 2026-12-23 · 2.1c · Espera do e2e que casa com o texto de antes

- **Aconteceu:** `toContainText('3 frases')` passava com "0 de 3 frases", antes de os cards existirem. O teste lia o banco
  vazio e só falhou na quarta rodada do CI.
- **Mudar:** a espera de preparo usa um texto que só existe depois da ação; provar atrasando o pedido com `page.route`.

### 2026-12-23 · 2.1c · Dados de teste "perfeitos" escondem a regra

- **Aconteceu:** a tela estava certa, mas tirar o filtro de card não pronto, ou trocar a contagem de hoje pela de todos,
  não derrubava teste: todo card montado estava pronto e os dois valores eram iguais.
- **Mudar:** cada filtro tem no teste um caso que ele exclui, e contagens diferentes têm valores diferentes.

### 2026-12-23 · 2.1c · Teste que simula a própria espera não prova a ordem

- **Aconteceu:** o limite mudado em Ajustes não valia ao tocar logo em Cards. O teste simulava `waitForLeavingSaves` e provava só
  que a rota a chamava; a gravação ainda nem estava registrada. O verificador achou navegando sem esperar.
- **Mudar:** critério "vale na hora" entre duas telas tem um teste com as peças reais das duas e a gravação atrasada.

### 2026-12-23 · 2.1c · "Ouvir trecho" vermelho: o relógio do áudio vale 0 antes de o arquivo chegar

- **Aconteceu:** o teste lia `currentTime` logo depois do `play()`, antes do MP3. O app nunca tocou do zero.
- **Mudar:** teste de áudio mede o que soou (`played`), com o arquivo atrasado de propósito.

### 2026-12-23 · 2.1c · Peça compartilhada que muda de pedaço derruba o app inteiro

- **Aconteceu:** com o quinto uso, `shared/ui/dialog` passou sozinho para o pedaço `common` e formou um ciclo com `popups`; o
  app não abria em nenhuma tela. Biome, tipos, unidade, DOM e build ficaram verdes; só o e2e mostrou.
- **Mudar:** quem usa numa tela nova uma peça de `shared/ui` que está num pedaço nomeado do `vite.config.ts` roda ao menos um e2e
  sobre o build antes do commit.

### 2026-12-23 · 2.1d · Pedaços pequenos demais pesavam na primeira carga

- **Aconteceu:** `/_authed/` estava a 0,1 KB do teto. O peso não era código novo: o pedaço comum levava o diálogo e a
  navegação em lista do Base UI, sem uso na Hoje, e a casca vinha em vários arquivos pequenos.
- **Mudar:** antes de adiar código do app, medir a primeira carga módulo a módulo e rever o agrupamento em `vite.config.ts`.

### 2026-12-23 · 2.1b · Sequência de respostas sem rede só foi testada com duas

- **Aconteceu:** o design dizia que a corrente que perde para outro aparelho sai inteira, mas os testes usavam duas
  respostas. Com três, a última ficava presa na fila e o card não gravava mais nada naquele aparelho.
- **Mudar:** fila com dependência entre itens se testa com três ou mais, com o começo recusado, e com uma ação nova depois.

### 2026-12-23 · 2.1a · O Node do seed não aceita tudo o que o typecheck aceita

- **Aconteceu:** um `parameter property` numa classe de erro passou pelo gate e derrubou os seis grupos de e2e no CI: o
  seed roda TypeScript direto no Node, que só apaga tipos.
- **Mudar:** em `src/server` e `src/domain`, nada de `parameter property`, `enum` ou `namespace`. Se repetir, o
  `erasableSyntaxOnly` do TypeScript pega isso no gate.

### 2026-12-23 · 2.1a · `node_modules` ligado por symlink quebrou a pasta de trabalho

- **Aconteceu:** para medir o pacote de um commit antigo, uma cópia do repositório usou o `node_modules` da branch por
  symlink; o build de lá reinstalou por cima e a branch ficou sem as ferramentas quando a cópia saiu.
- **Mudar:** worktree temporário faz a própria instalação (`pnpm install --frozen-lockfile`).
  Segunda ocorrência (a primeira foi na 1.11b): virou regra no `CLAUDE.md` com o ok do dono (2026-12-23).
  Aconteceu de novo na 2.1d, já com a regra escrita, ao medir o `zod/mini` numa cópia; a branch foi reinstalada e testada de novo.

### 2026-12-23 · 1.11c · Ler o DOM ao montar adotou o valor que o navegador restaurou

- **Aconteceu:** para salvar o digitado antes da hidratação, o editor passou a ler os campos do DOM. No "voltar", o navegador repõe neles
  o valor antigo, que virou mudança falsa e sobrescreveu a edição de outra aba. Gate, e2e e CI estavam verdes; só a verificação achou.
- **Mudar:** quem lê valor do DOM prova também o "voltar" sem bfcache com o dado mudado em outra aba. Campo que já nasce com dado do servidor
  leva `autocomplete="off"`.

### 2026-12-22 · 1.11b · Tirar uma espera do `beforeLoad` mudou quem falha primeiro

- **Aconteceu:** a conferência da sessão, por ser a primeira a falhar, protegia sem querer outros casos: com a rede fora, evitava
  que o roteador recarregasse a página ao não achar o código da tela. Sem a espera, três defeitos novos passaram pelo gate e
  pelos e2e da entrega; só o percurso do verificador os mostrou.
- **Mudar:** ao remover uma espera ou guarda, listar na spec o que mais dependia dela (rede fora, servidor fora, sessão vencida
  com tela suja, tela ainda não visitada) e provar cada caso.

### 2026-12-22 · 1.11b · Cópia do repositório quebrou o `node_modules` do projeto

- **Aconteceu:** um agente copiou o repositório com o `node_modules` para medir o build; o pnpm da cópia refez os links do
  projeto original apontando para `/tmp`, e tudo parou quando a cópia sumiu.
- **Mudar:** cópia do repositório sem `node_modules`, com instalação própria. Conserto: `pnpm install --frozen-lockfile`.


### 2026-12-17 · 1.11 · Falha "de rede" provada só com rota abortada escondeu o esqueleto eterno

- **Aconteceu:** os e2e de falha da Hoje abortavam a chamada (`page.route`); com a rede realmente fora (`navigator.onLine`
  falso) o TanStack Query pausava a consulta: o loader ficava no esqueleto para sempre e a faixa de falha nunca aparecia.
  O verificador achou; corrigido com `networkMode: 'always'` nas consultas e e2e com `context.setOffline(true)`.
- **Mudar:** falha de rede se prova com a rede toda fora (`setOffline`), além da rota abortada. Segunda ocorrência (ver 1.2,
  "testar também a rede toda fora"): virou regra em `.claude/rules/testing.md` e no lint com o ok do dono (2026-12-17).
  Prova: `git show 8e9cb3d:e2e/hoje-falha.e2e.ts > <tmp>/hoje-falha.e2e.ts && node scripts/check-offline-e2e.ts <tmp>/hoje-falha.e2e.ts`
  reprova (exit 1, "falta um teste com a rede toda fora"); `node scripts/check-offline-e2e.ts e2e/hoje-falha.e2e.ts`
  aprova (exit 0).

### 2026-12-16 · 1.9 · O design dobrou duas frases da arquitetura e só uma foi ao dono

- **Aconteceu:** o design técnico levou ao dono a troca do `sendBeacon` pelo `keepalive`, mas o `ended_at` que também sobe na
  sessão aberta passou calado; só a conformance viu que contrariava a exceção da §5. Do outro lado, a lição da 1.8 pegou: o
  implementador abriu cada captura e disse o que ela mostrava.
- **Mudar:** o design cita, numa lista própria, cada frase da arquitetura que o desenho estende ou contraria, mesmo quando
  parece óbvio, e cada uma vai à seção 7.

### 2026-12-15 · 1.8 · Captura de prova que não mostrava o estado

- **Aconteceu:** três capturas do Dominar (sem áudio, falha, carregando) saíram com o player normal: o passo do script não
  chegava ao estado (não tocava, aplicava a lentidão depois de carregar, não recarregava). O implementador e o verificador
  não abriram as imagens; só a conformance viu. O axe do e2e também achou um `<main>` dentro do `<main>` da casca que os
  testes de DOM não pegavam.
- **Mudar:** quem gera a captura abre cada imagem e diz o que ela mostra. É a segunda entrega com captura que não prova o
  que diz (a 1.7 tirou do protótipo): candidata a regra, com o ok do dono, em `testing.md` ou no `pnpm captures` (conferir
  um texto esperado na página antes de salvar).

### 2026-12-15 · 1.7b · O design técnico achou defeitos que a leitura da tarefa não via

- **Aconteceu:** a T00 mostrou que salvar não invalidava a visão de estudo e apagar a deixava no cache (só o `staleTime: 0` do
  loader escondia), que a marcação ainda copiava a guarda do teclado e que o R5 cabia numa função só. O verificador não achou nada
  que bloqueasse. No lote de correções, um `git checkout HEAD -- .` apagou trabalho não commitado, refeito e conferido.
- **Mudar:** manter a T00 antes do código e o teste de lacuna antes de mexer. Nunca `git checkout` sobre a árvore com trabalho não
  commitado (já está nas tarefas da 1.7); se repetir, vira regra em `testing.md`.

### 2026-12-15 · 1.7 · Limite aceito ficou só no nome do teste

- **Aconteceu:** o mini-player com o áudio do Praticar ao sair foi aceito na fase 1 e ficou escrito só no nome de um e2e
  ("limite aceito"). No percurso, pareceu defeito e custou uma investigação. A conformance também achou uma captura do
  Detalhe tirada do protótipo, não do app.
- **Mudar:** limite aceito entra em "Limites conhecidos" da spec no mesmo commit do teste que o documenta; captura de prova
  sai do build do app. Se repetir, a conferência da fase cobra as duas coisas.

### 2026-12-15 · 1.7 · Desenho técnico decidido no meio da tarefa virou correção e cópia

- **Aconteceu:** cerca de um terço das ~45 correções da fase 1 do MVP eram de estado, corrida e ciclo de vida decididos
  pelo implementador durante a tarefa (na 1.7, o Praticar reaproveitou a sessão da marcação com uma flag de dois efeitos e
  apagou o ponto do áudio anterior). A leitura do código achou três cópias do teclado das telas de foco, ~8 variações de
  "Tentar de novo", duas chaves para o mesmo texto e as peças previstas em `shared/components` espalhadas pelas features.
- **Mudar:** com o ok do dono, "Design técnico" na spec (T00) nas entregas médias e grandes; a segunda cópia vira peça
  compartilhada; entrega 1.7b paga a dívida antes do Dominar.

### 2026-12-14 · 1.6 · A URL andou antes da tela, e os testes DOM não viam

- **Aconteceu:** a casca conferia a sessão no servidor a cada troca de frase. Com a rede lenta, a URL já dizia "frase 2" enquanto a
  tela mostrava a 1, e o áudio da frase antiga seguia tocando; sem rede, a tela de erro substituía a frase. Os testes DOM trocam URL e
  tela juntas, e o e2e de "não chama o servidor" conferia só o conteúdo das respostas, não as chamadas.
- **Mudar:** tela com estado na URL testa a troca com o `beforeLoad` atrasado e com a rede fora; "não chama o servidor" conta as
  chamadas.

### 2026-12-14 · 1.6 · E2E passou na máquina por causa de uma animação de saída

- **Aconteceu:** o teste "teclas não valem com a lista aberta" fechava a lista sem querer; na máquina, a animação de saída mantinha o
  diálogo no DOM e o teste passava; no CI, caiu. É a mesma família da lição da 1.2c (axe medido no meio de uma transição).
- **Mudar:** afirmar o estado depois de cada ação (o diálogo segue aberto e focado), nunca contar com a duração de uma animação.
  Segunda ocorrência: virou regra em `.claude/rules/testing.md` com o ok do dono (2026-12-14).

### 2026-12-14 · 1.6 · `style` inline só reprovou no navegador

- **Aconteceu:** a trilha das fases, as abas e o esqueleto escreviam `style=` no HTML do servidor. Gate e testes DOM passaram; só o
  primeiro e2e com a CSP de verdade (`style-src 'self'`) acusou.
- **Mudar:** tela nova tem e2e com o console vigiado desde a primeira tarefa de tela, não só no fechamento.

### 2026-12-11 · 1.5b · Medir antes mudou o plano

- **Aconteceu:** a ideia era paralelo com banco e porta próprios na máquina. A medida mostrou que 85% do tempo era teste em fila e que o
  CI já isola cada máquina; o app não precisou mudar.
- **Mudar:** entrega de desempenho começa pela medida na spec, e a prova é a mesma medida no fim.

### 2026-12-11 · 1.5b · Provar no CI de verdade achou o que a leitura não viu

- **Aconteceu:** o PR descartável mostrou que um arquivo novo reprovava o gate e que o `apt` podia custar 3 minutos.
- **Mudar:** mudança no CI ou no gate se prova com um PR descartável que quebra de propósito.

### 2026-12-11 · 1.5 · A correção da verificação criou um bloqueio novo

- **Aconteceu:** para tirar um lampejo de poucos quadros, o passo 3 passou a ficar escondido até a consulta de áudios responder. Com a
  consulta falhando, a tela ficava vazia para sempre. Gate e e2e estavam verdes; só a reverificação do commit achou.
- **Mudar:** toda correção de verificação é reverificada. Tela que se esconde enquanto espera um dado tem teste com o dado falhando e
  com o dado demorando.

### 2026-12-11 · 1.5 · Mutação com `git checkout` apagou trabalho não commitado

- **Aconteceu:** o implementador desfez uma mutação com `git checkout -- <arquivo>` e perdeu as correções do mesmo arquivo.
- **Mudar:** commit antes de mutar, ou cópia do arquivo fora do repositório.

### 2026-12-11 · 1.5 · Mutação que sobrevive mostra o efeito que ninguém afirmou

- **Aconteceu:** desfazer tocando, sair só com o Salvar feito e o relógio no zero funcionavam, mas nenhum teste caía sem eles.
- **Mudar:** o teste afirma cada efeito que a spec descreve, não só o principal. Mesma família das lições da 1.3 e da 1.4.

### 2026-12-11 · 1.4 · Comportamento certo sem teste que o segurasse

- **Aconteceu:** a troca de conta em outra aba funcionava, mas o teste só simulava o dado guardado. O implementador relatou a falta
  de segundo usuário como desvio, e a mutação do verificador passou verde.
- **Mudar:** critério com dois usuários ou duas abas se prova com os dois de verdade (`e2e/support/second-user.ts`). Mesma família
  da lição da 1.3.

### 2026-12-11 · 1.4 · Gate vermelho sem explicação era teste lento, e reproduzir travou a máquina

- **Aconteceu:** o teste que roda o ffmpeg passava de 5 s com a CPU ocupada. Para reproduzir, o orquestrador ocupou todos os
  núcleos do computador do dono.
- **Mudar:** teste que chama processo externo declara o próprio limite. Para reproduzir lentidão, restringir o teste a poucos
  núcleos (`taskset`), nunca carregar a máquina.

### 2026-12-10 · 1.3 · Invalidação de consulta não era provada por teste nenhum

- **Aconteceu:** tirar a invalidação da lista ou da busca depois de confirmar o áudio não derrubava teste: o loader refaz a
  consulta ao navegar (`staleTime: 0`) e esconde a falta.
- **Mudar:** afirmar no teste DOM que a consulta ficou invalidada, com a chave certa, e confirmar por mutação.

### 2026-12-10 · 1.2c · Axe do e2e mediu o contraste no meio de uma transição

- **Aconteceu:** no CI, o botão "Salvar" (contorno no passo 1, principal no 2, com transição de 150 ms) foi medido com
  `#c35124`, contraste 4,37, em vez de `#BE4312` (4,95). Passou na máquina local, mais rápida.
- **Mudar:** a medição do axe espera não haver animação ou transição em andamento (`animationsSettled`, em
  `e2e/support/axe.ts`, para todos os e2e de axe); o teste alonga a transição para provar. Sem espera fixa.

### 2026-12-10 · 1.2c · Tela montava com a localização pendente e remontava, descartando o digitado

- **Aconteceu:** o cadastro aberto pela lista montava com a localização nova e os matches antigos (como "novo") e
  remontava quando o loader respondia; o que foi digitado voltava ao original. O sintoma "Voltar não pergunta" foi
  relatado como comportamento antigo em vez de investigado; o verificador reproduziu e o implementador achou a causa.
- **Mudar:** ao testar a abertura de uma tela com formulário, atrasar a resposta do servidor (`page.route`) e digitar
  antes dela chegar. Sintoma estranho que se repete não é "comportamento antigo": reproduzir e explicar.

### 2026-12-10 · 1.2c · Foco perdido ao desligar o botão só aparece no navegador de verdade

- **Aconteceu:** "Distribuir" e "Salvar" desligam o botão e o Chromium joga o foco no body; o happy-dom não mostra, e os
  testes DOM e o axe passaram.
- **Mudar:** afirmar o foco no e2e (`toBeFocused`), por teclado, nos botões que se desligam depois de usados.

### 2026-12-10 · 1.2b · Teste de clique duplo e de trava passava sem a proteção

- **Aconteceu:** a resposta simulada chegava antes do segundo clique, e o teste de "apagar junto com salvar" usava o mesmo
  texto, que a trava de linha já protege. Os dois continuavam verdes sem o código que deviam provar.
- **Mudar:** em teste de corrida, deixar a primeira chamada pendente até a segunda acontecer, e confirmar por mutação
  (mesma causa da lição da 1.1 sobre "não perde a mudança"). Virou regra em `.claude/rules/testing.md`.

### 2026-12-10 · 1.2b · Erro de hidratação sumiu ao reescrever o teste

- **Aconteceu:** o implementador trocou a sequência do e2e e relatou o erro sem investigar. Só reproduzido a pedido; a
  causa era saltar no histórico antes de a página hidratar.
- **Mudar:** erro no console que aparece uma vez é reproduzido e explicado antes de mexer no teste. Repete a lição da 1.2.
  Virou regra em `.claude/rules/testing.md`.

### 2026-12-10 · 1.2 · E2E que falha "a partir da 2ª chamada" só passou na máquina local

- **Aconteceu:** no CI, a chamada da tela anterior entrou na contagem e quem falhou foi a da sessão. O teste caiu e
  mostrou um defeito real: sem rede, o app exibia o erro padrão do roteador, em inglês.
- **Mudar:** esperar a tela anterior carregar (título, não URL) antes de interceptar; testar também a rede toda fora.

### 2026-12-10 · 1.2 · Tela presa num texto velho ao voltar e avançar rápido

- **Aconteceu:** o editor fica montado para não perder o foco no primeiro Salvar, e por isso não lia a versão nova que
  o loader trazia. O implementador contornou a espera no teste em vez de relatar como defeito.
- **Mudar:** teste que precisa de espera extra para passar é sinal de defeito; reproduzir antes de contornar.

### 2026-12-10 · 1.2 · Contraste dos tokens só apareceu no axe do navegador

- **Aconteceu:** o happy-dom não mede contraste; no navegador, o texto do botão primário e o selo "Novo" ficam abaixo
  de 4,5:1, e a regra de contraste foi desligada no e2e.
- **Mudar:** texto sobre fundo tingido mede contra o fundo já misturado, não contra o cartão. Resolvido com o dono em
  2026-12-10 (`design/README.md`, Tokens); o axe do e2e cobra contraste em toda tela pronta.

### 2026-12-09 · 1.1 · E2E de "não perde a mudança" passava sem o código

- **Aconteceu:** sem o envio ao sair da tela, o timer da fila gravava depois e o teste continuava verde.
- **Mudar:** teste de corrida atrasa a rede de propósito (`page.route`) e afirma a ordem; confirmar por mutação.

### 2026-12-09 · 1.1 · Defeitos que só o uso no navegador mostrou

- **Aconteceu:** salvamento travado com duas abas e tema "Sistema" parado passaram pelo gate e pelo e2e.
- **Mudar:** em tela que salva sozinha, a spec traz um critério para duas abas com a tela desatualizada.
