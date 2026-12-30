# 4.3: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00; guia da T02 à T04. A regra em `src/domain/sentence-timing.ts`
é da T01 e aqui só aparece o contrato. Desvio depois da aprovação se relata antes e volta para cá no mesmo commit.

## 1. Estado

| O quê | Onde | Dono |
|---|---|---|
| Frase sugerida e "Conferir" | campo opcional `timing: 'suggested' \| 'check' \| 'confirmed'` na frase do formulário | editor |
| Sugestão em andamento (um controlador por variante, pelo id) | `useRef`, com a fase em `useState` | `useTimingSuggestion` |
| Aviso do último cálculo (pronto, poucas pausas, descartado, sem download, ilegível), com o `audioFileId` | `useState` por variante | idem |
| Ajuste aberto ("Próxima para conferir") | `openKey` do `useFineActions`, como hoje | bloco |

- **Marca na frase, sem conjuntos à parte.** Segue o `suggested` do "Distribuir": anda com a frase, é por variante por construção,
  não vai ao servidor (`toInput` escolhe os campos) e some quando a versão salva é carregada (frases novas). Conjuntos por chave
  exigiriam limpeza em cada ação e não distinguiriam "juntar" (some) de "corrigir" (fica).
- Total sugerido, total a conferir, aviso com "Desfazer sugestão" e a próxima frase são **derivados** das frases. Sem cópia:
  o aviso existe enquanto há frase com `timing`, seja qual for o resultado do último cálculo (a falha aparece junto).
  `confirmed` (era `check` e a pessoa conferiu) é de onde sai o "Tudo conferido".
- O campo sai: sem os dois tempos (regra única aplicada em `updateVariants`: recomeçar, desfazer da marcação, qualquer futura),
  em `cutAt`, em `mergeAt`, em `withAudioReplaced` e no descarte de `applyServerIds`. Apagar leva junto. Sem isso, uma marca à
  mão depois de "Recomeçar" herdaria o campo e o "Desfazer sugestão" a apagaria.
- Salvar não tira as marcas. Recarregar tira. Duas sugestões seguidas somam, e um desfazer apaga as duas.
- O hook mora no `TextEditor`, acima dos passos (como `useAudioUploads`): trocar de passo ou de variante não interrompe.

## 2. Servidor e dados

Sem migração e sem server function nova. CSP sem mudança: `connect-src` já inclui o storage.

**URL do áudio:** método novo no motor, `freshAudio(variantId): Promise<PlayableAudio | null>` (a consulta forçada que ele já faz).
Pede a cada clique: a URL nasce com mais de 6 h de validade, então não há URL vencida para tratar. `features/texts` não pode
importar `features/player`, e o motor já recebe `getPlayableAudios` por fora.

**Áudio: sempre baixado**, mesmo logo depois do envio. Um só caminho, o mesmo depois de recarregar, sem guardar `File` no hook de
envio (o arquivo do disco pode ter mudado) e testável. Custo: baixar de novo um arquivo de até 50 MB.

**Armadilha do cache:** o `<audio>` sem `crossOrigin` pode ter deixado no cache HTTP a resposta sem cabeçalho CORS da mesma URL.
O download usa `cache: 'no-store'` (não lê nem grava o cache), `mode: 'cors'`, `credentials: 'omit'` e o `signal`. Não se pode
mudar a URL (quebra a assinatura) nem vale pôr `crossOrigin` no motor (mexe em toda a reprodução).

**CORS do Garage:** já libera GET para a origem do app (`provisionStorage`, usado pelo `storage:init`, pelo globalSetup do e2e,
pelas filas e pelo CI). Nada a mudar. Recusa do storage pode vir sem CORS e chegar como falha de rede: mesmo aviso.

**Memória:** o mesmo teto do envio (50 MB, decodificado a 8 kHz). As amostras vivem só numa função que devolve o volume (100
valores por segundo); o `AudioBuffer` e o `ArrayBuffer` ficam sem referência antes de `suggestTimings`.

## 3. Peças

**Reaproveitadas e estendidas**

- `audio-reader.ts`: sai `decodeAudio(blob): { durationMs, channels }` (com `AudioUnreadable`), usado por `readAudio` e pela
  sugestão. Sem cópia do `OfflineAudioContext`. `yieldToMain` e `AudioAborted` servem aos dois.
- Motor: `playClip(variantId, startMs, endMs, { onReached? })`. O aviso fica no `Clip` e só é chamado pelo vigia
  (`onWatchReached`) e pelo fim do arquivo (`onEnded`), antes de encerrar o trecho. Pausa, falha, outro trecho e outro áudio não
  chamam. "Tentar de novo" mantém o trecho e o aviso.
- `useFineActions`: `listen` passa `onReached`, que troca `check` por `confirmed` se a frase ainda tem o mesmo texto e os mesmos tempos; `adjust`
  faz o mesmo na frase ajustada (a vizinha empurrada mantém a dela). Ambos com `silent` quando só a marca muda. Ganha `open(key)`.
  Vale no passo 3 e na tela de marcar. Ouvir o texto inteiro pelo player não tira a marca.
- `marking-list.tsx`: rótulo "Conferir" (texto, não só cor) a partir de `item.timing`.
- `marking-block.tsx`: botão "Sugerir tempos" (contorno, `focusableWhenDisabled`) e o aviso.

**Novas**

- `editor-model.ts`: `applySuggestion`, `undoSuggestion` (apaga os tempos de toda frase com `timing`), `confirmTiming`,
  `nextToCheck` (circular, como `nextUntranslated`).
- `suggest-run.ts` (sem React): URL, download, decodificação, `measureLoudness`, `suggestTimings`, com `signal`; erros em dois
  tipos (sem download, ilegível).
- `use-timing-suggestion.ts`: `start(variantKey)`, `cancelAll`, fase e aviso por variante.
- `suggestion-notice.tsx`: os quadros da seção 4.3 do protótipo, com "Marcar tocando" (poucas pausas, ilegível), "Tentar de
  novo" (download) e "Entendi" (descartado).
- **Andamento** ("Calculando… N%", como no protótipo): 0 a 90 pelos bytes recebidos sobre o `sizeBytes` do áudio (lendo
  `response.body`), 90 ao decodificar e 95 ao calcular. Sem número inventado nem mudança no contrato com a T01.

**Contrato com a T01:** `measureLoudness(channels, sampleRate, yieldControl)`; `suggestTimings({ loudness, durationMs, sentences:
{ text, startMs, endMs }[], yieldControl })` devolvendo `{ status: 'ok', timings }` (só as frases sem tempo, por `index`) ou
`{ status: 'too-few-pauses' }`. O `yieldControl` entra nos dois e **a rejeição dele se propaga**: é como se cancela. `doubtful`
vira `check`.

**Carregamento:** import estático, no pedaço tardio do editor, que o `/login` não baixa. Não há pedaço novo (um a mais cresce a
lista de pré-carga do `/login`) nem a falha "o código não baixou sem rede". O `check-bundle-size` do `gate:all` confirma.

## 4. Concorrência

- **Aplicar:** no começo guarda o `audioFileId` e, por frase, chave, texto, início e fim. No fim, a variante precisa existir, ter o
  mesmo áudio na tela e o mesmo `audioFileId` no formulário (o Salvar traz o áudio trocado em outra aba antes de a
  releitura dos áudios voltar), nenhum envio em andamento e a mesma sequência. Tradução e nota podem mudar. Senão, descarta e avisa.
  Confere e grava no mesmo instante síncrono, lendo o formulário (nunca o valor de um render antigo).
- **Áudio trocado em outra aba:** se o `audioFileId` de `freshAudio` não é o da tela (ou vem `null`), descarta, avisa e invalida a
  consulta de áudios. A guarda do Salvar (1.5) continua valendo para o que passar.
- **Clique duplo:** o controlador é registrado no `ref` antes do primeiro `await`; há um por variante.
- **Cancelar** (aborta e não avisa): sair da tela (desmontar), entrar no modo de marcar por botão ou histórico (quem vai marcar
  não quer o chão mudando), começar envio de áudio na variante e apagar a variante. Cada passo confere o `signal` depois do
  `await`; a consulta da URL e `decodeAudioData` não abortam, o resultado é ignorado. Só o dono atual do `ref` escreve.
- **Trocar de variante ou de passo:** segue, e aplica na variante que pediu.
- **Salvar durante o cálculo:** chaves e tempos não mudam, então aplica depois, como mudança não salva. **Conflito e "Carregar a
  versão salva":** chaves de frase novas, descarta e avisa; o id da variante não muda, e é por ele que o cálculo e o aviso andam.
- **Rede fora:** a consulta da URL ou o `fetch` rejeita; aviso com "Tentar de novo", que pede URL nova. Nada passa pelo Query,
  então nada fica pausado.
- **Não anunciar por cima do áudio:** há um só `role="status"`, sempre montado no bloco, com a frase escrita quando o cálculo
  termina (os totais que mudam ao ouvir ou ajustar não são anunciados). A região monta vazia e o texto entra 100 ms depois,
  para ser anunciado também a quem volta ao passo; falha e descarte com `role="alert"`. Fora do passo 3 o
  aviso espera a pessoa voltar. Marcas não entram em região viva.
- **Foco:** o botão fica focável durante o cálculo. Se ele sai da tela (tudo preenchido) e tinha o foco, vai para o aviso
  (`tabIndex -1`). "Desfazer sugestão" leva a "Sugerir tempos". "Próxima" abre o ajuste e foca o botão da linha.

## 5. Testes por critério

DOM com o domínio e o motor de verdade; falsas só as bordas (`fetch`, `OfflineAudioContext` devolvendo sinal de blocos, consulta
da URL).

- **C-05** `editor-model.test.ts` (cada saída do campo da seção 1, inclusive recomeçar e marcar à mão); `suggestion.dom.test.tsx`:
  buraco no meio e marcas à mão intactos, desfazer só o sugerido, também o ajustado.
- **C-06** mesmo arquivo, com o download pendente: editar frase, ajustar tempo, trocar áudio, entrar na marcação, desmontar,
  clicar duas vezes, trocar de variante (este aplica). Mutação: tirar a comparação e tirar a guarda do `ref`.
- **C-07** DOM: falha, recusa, ilegível, "Tentar de novo", e a opção `no-store`. E2E `marcacao-sugerida-falha.e2e.ts`: tocar antes,
  recarregar, rede toda fora; 403 e corpo ilegível por `page.route`; e sugerir com sucesso depois de o mesmo áudio ter tocado
  (mutação sem `no-store`, relatando se o Chromium reproduz a armadilha).
- **C-08** `player-clip.test.ts` (aviso no fim e no fim do arquivo; não na pausa, falha ou troca) e DOM (some ao ouvir e ajustar,
  foco da "Próxima", anúncio). E2E: o mesmo, com o trecho real.
- **C-04** E2E `marcacao-sugerida.e2e.ts` com `exemplo-1.mp3` (blocos 0–1,2 / 1,8–3,6 / 4,2–5,7 / 6,3–8,3 s) e quatro frases de
  letras proporcionais (12, 18, 15, 20): cada divisa no fim da pausa (perto de 1,8 / 4,2 / 6,3 s, com a antecipação que a T01
  definir), a até 0,1 s; salvar, recarregar e cartão sem "Incompleto". Para forçar "Conferir", frases de tamanho desproporcional.
- **C-09** axe claro e escuro com o aviso e as marcas, 44 px, 390 px, capturas; `gate:all`. Os dois e2e entram na linha
  "Marcação" da tabela de `testing.md`; mudar o motor pede também a linha do player.

## 6. Fora do desenho

- Ajustar uma frase sugerida pode mover o início de uma vizinha marcada à mão; o desfazer não a devolve.
- Frase sugerida que é juntada ou dividida sai também do "Desfazer sugestão" (juntada com uma manual, apagá-la tiraria tempo que
  a sugestão não criou).
- Candidato a limite: o anúncio de fim pode coincidir com um áudio que a pessoa pôs a tocar durante o cálculo (é `polite`).

**Frases da arquitetura estendidas:** §3 Reprodução ("para aproveitar o cache"): este download ignora o cache. §3 Upload (o
navegador lê o áudio): ele volta a baixar e decodificar, a pedido. §4 (dado do servidor pelo Query): o binário é baixado no
clique, fora do Query, e nada dele é guardado.

## 7. Revisão do orquestrador (30/12/2026)

Aprovado. A `main` andou 24 commits desde a base e nenhum arquivo citado aqui mudou. Acertos:

- **Nada a preencher:** se todo buraco é curto demais para o mínimo de 0,2 s por frase, `suggestTimings` devolve
  `too-few-pauses`, nunca `ok` com lista vazia. Se só alguns buracos couberem, preenche esses.
- **"Ouvir o trecho inteiro"** é chegar ao fim sem pular: se a pessoa avança a posição dentro do trecho, a marca fica.
- **Peso do `/login`:** `freshAudio` e `onReached` entram no motor, que pode estar no que o `/login` baixa (218,5 de 220 KB).
  Só o mínimo vai para o motor; download, cálculo e aviso ficam no pedaço do editor. Medir com `check-bundle-size` já na T02.

As interpretações da seção 6 estão aceitas.
