# 1.6: Detalhe do texto e Desvendar

Porte: grande · Cumpre: arquitetura.md §1 (Fronteiras), §3 (Reprodução), §4 (Estado, SSR), §6 (Navegador)
e ideia.md §3 (Desvendar) · Protótipos: `design/telas/detalhe-texto.html` e `design/telas/desvendar-dominar.html`, blocos "Entrega 1.6"

Situação: aprovada pelo dono em 11/12/2026 (protótipos, spec, plano e as recomendações D1 a D12).

## Objetivo

Ter uma página por texto, com o que existe dele e o que falta, e a primeira tela de estudo: passar pelas frases uma a uma, ouvindo,
revelando a tradução e lendo a nota.

**Por que grande:** duas telas novas, o primeiro modo foco (que Praticar e Dominar vão usar), uma dependência nova e mudança no caminho
da lista, do mini-player e do fim do cadastro. Não há tabela nem migração.

## Fora

- Praticar, escutas, velocidade, repetir a frase em laço e seletor de modos (1.7). Dominar, mudar de fase, histórico e
  autoavaliação (1.8). Tempo de estudo, sessão e meta (1.9). Cards e marcar palavras (Fase 2).
- Tradução completa na tela de estudo: nenhum protótipo mostra. Decidir na 1.7.
- Ouvir o texto inteiro a partir do Detalhe: continua no passo 3 até a 1.7.

## Dúvidas e recomendações

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | O que o protótipo mostra e não existe | **Esconder.** Botão desligado sem data vira ruído. Cada peça entra na entrega que a cria. A trilha das quatro fases fica, porque é o estado do texto, não um botão. O protótipo guarda a tela completa em "Como fica depois" |
| D2 | Abrir o Desvendar muda a fase? | **Não, fica para a 1.8.** A `ideia.md` §3 diz que a mudança é manual, e a `arquitetura.md` §2 só grava fase junto do evento `phase_change`, que não existe. Até lá todo texto seu continua "Novo" |
| D3 | Texto incompleto | O Detalhe sempre abre e diz o que falta **na variante aberta**, com o atalho para completar. Sem frases: a ação principal vira "Adicionar frases". Sem áudio ou sem marcação: dá para desvendar lendo |
| D4 | Frase sem tradução ou sem tempo | Sem tradução: não há o que revelar, aparece "Esta frase ainda não tem tradução". Sem tempo: "Ouvir" desligado com o motivo. Nenhuma frase é pulada |
| D5 | Variante na URL | `?variante=<id>`, omitido na primeira. O id não muda ao salvar; o número da posição mudaria ao apagar uma variante e abriria a errada. O mesmo parâmetro passa a valer na **edição**, para "Marcar frases" abrir a variante certa. Isso fecha o limite da 1.5 |
| D6 | Cartão da lista e mini-player | **Os dois abrem o Detalhe**, o mini-player já na variante que toca. Editar fica no botão do Detalhe e no menu "⋯", que não muda |
| D7 | "Concluir" no cadastro | Passa a abrir o **Detalhe** do texto, não a lista: depois de cadastrar, o próximo passo é estudar |
| D8 | Markdown | **`react-markdown` 10.1.0**, sozinho: MIT, de março de 2025, síncrono no servidor, mostra HTML como texto e barra links `javascript:`. Sem `remark-gfm`: tabela, riscado e endereço solto (sem `[texto](url)`) não são formatados |
| D9 | `ssr: 'data-only'` | **Contradição.** A `arquitetura.md` §4 pede `data-only` nas telas de estudo, para proteger o que só existe no navegador. O motor já é inerte no servidor desde a 1.4, e a 1.5 tirou a marcação da regra por isso. No Desvendar, `data-only` só trocaria o texto por uma tela de carregando ao abrir. Recomendo **SSR normal** nas duas telas e corrigir a regra |
| D10 | Áudio de outro texto ao entrar no Desvendar | **Pausa ao entrar**, guardando o ponto. No modo foco não há mini-player, e o som ficaria sem botão de pausa. Ao sair, o mini-player volta |
| D11 | Voltar outro dia | Abre na **primeira frase**. A posição vive só na URL (recarregar e Voltar mantêm), como manda a `arquitetura.md` §4. Para pular, há a lista de frases, que no celular abre pelo contador (**peça nova no protótipo**). Lembrar a última frase pediria um lugar novo para guardar |
| D12 | "8/20 vistas" do protótipo | Vira **posição** ("3 / 8"). Não há onde guardar frase vista, e a conta zeraria a cada abertura |

## Decisões

### Detalhe (`/textos/$textId`)

- Número, idiomas, fonte (abre em outra aba), título, tags, variantes, fase, ação principal, frases, duração, notas e "Editar". Texto
  arquivado abre e diz "arquivado".
- **Ação principal:** "Começar a desvendar" no texto novo, "Desvendar" nas outras fases, "Adicionar frases" na variante sem frases.
- **O que falta:** só o primeiro passo, na ordem da lista (frases, áudio, marcação). A aba de outra variante incompleta diz o que
  falta nela. Uma variante só: sem abas.
- **Frases:** original, tradução, ponto de "tem nota" e tempo. Tocar numa frase ouve só ela, com o trecho da 1.5. Outra frase troca na
  hora. Sem tempo, não é botão. Trocar de variante não toca nada.
- **Notas:** fechadas mostram o começo; abrem no lugar. Títulos, negrito, itálico, listas, citação, código e links. Uma quebra de
  linha simples é mantida. Imagem vira link. Link abre em outra aba, sem passar a origem. Sem notas, o bloco não aparece.
- **"Textos"** no topo volta à lista com os filtros quando se veio dela; senão, abre a lista sem filtros.

### Desvendar (`/textos/$textId/desvendar?variante=&frase=`)

- Sem menu, sem barra inferior e sem mini-player. "Voltar" leva ao Detalhe, na mesma variante.
- **`frase`** é o número, omitido na primeira. Inválido abre a primeira; além do fim, a última. Variante que não existe abre a
  primeira variante, na primeira frase.
- Trocar de frase **substitui** a entrada no histórico (Voltar sai da tela, não refaz as frases) e não busca nada no servidor.
- **Trocar de frase** para o áudio, esconde a tradução e não toca sozinho.
- **Ouvir** toca do início da frase e para no fim; apertar de novo recomeça. Vale o último pedido: áudio que chega atrasado, de uma
  frase ou de uma tela já deixada, não toca.
- **Tradução escondida** fica borrada, fora da leitura de tela e da seleção. Revela pelo botão, por `T` ou clicando nela.
- **Teclado:** espaço ouve onde quer que esteja o foco e Enter aciona o botão focado, como na 1.5. `←` e `→` trocam de frase. Não valem
  com diálogo aberto nem com Ctrl, Alt ou Meta.
- **Depois da última:** aviso de fim, "Voltar ao texto" e "Ver de novo". A fase não muda.
- Falha ao tocar não impede trocar de frase nem ver a tradução.

### Dados e código

- Feature nova `study`, com uma leitura própria que já traz texto, variantes, frases e duração. Nenhuma parte da tela espera uma segunda
  consulta. O que já existe e as duas features usam (fase, barras) vai para `shared`.
- Ao abrir, a tela busca a versão atual: o que foi salvo na edição aparece.
- Texto de outra conta, apagado ou inexistente: "Texto não encontrado", sem diferenciar.
- `frase` e `variante` validados com Zod; valor estranho nunca derruba a tela.
- Seed: notas em Markdown em "The Corner Bakery".

## Critérios

### Regras e servidor

- **C-01** O que falta por variante, variante da URL e frase da URL (ausente, inválida, zero, além do fim, variante apagada, sem frases)
  (unitário, com mutação).
- **C-02** A leitura devolve frases na ordem, duração, fase e notas, inclusive de texto arquivado (banco).
- **C-03** Texto de outro usuário, apagado e id inválido dão "não encontrado", sem dado nenhum (banco, com mutação do filtro).

### Detalhe

- **C-04** Cada estado do protótipo: fases, sem frases, sem áudio, marcação parcial, uma e quatro variantes, arquivado (DOM).
- **C-05** Markdown: cada elemento aceito; HTML cru, `javascript:`, imagem e título não viram elemento perigoso nem quebram a ordem dos
  títulos da página (DOM). CSP sem violação (e2e).
- **C-06** Tocar numa frase ouve só ela. Com a primeira resposta pendente, tocar em outra faz só a segunda soar (DOM com mutação e e2e).
- **C-07** Variante na URL: trocar, recarregar, abrir o link direto e variante apagada (e2e).
- **C-08** Cartão, arquivados, mini-player (com a variante) e "Concluir" abrem o Detalhe; "Editar", "Enviar áudio" e "Marcar frases"
  abrem o passo e a variante certos, também na segunda variante (e2e).
- **C-09** "Textos" volta com os filtros; aberto por link direto, sem filtros (e2e).
- **C-10** Salvar na edição e voltar mostra o novo, com prova que falha sem a busca ao abrir (e2e ou DOM, com mutação).

### Desvendar

- **C-11** Passar por todas as frases, terminar e "Ver de novo"; a fase não muda no banco (e2e).
- **C-12** A URL guarda a frase: recarregar mantém, Voltar sai para o Detalhe, e trocar de frase não chama o servidor (e2e).
- **C-13** "Ouvir" para no fim da frase, com folga de 100 ms; trocar de frase ou sair tocando para o som (e2e).
- **C-14** Corridas com a URL do áudio pendente: trocar de frase e ouvir outra, só a última toca; sair da tela, nada toca (DOM ou e2e, com
  mutação).
- **C-15** Entrar com outro áudio tocando pausa e guarda o ponto; ao sair, o mini-player volta (e2e).
- **C-16** Espaço, setas, `T` e Enter com o foco em vários botões, diálogo aberto e teclas modificadoras; depois de clicar em "Próxima",
  espaço ouve (DOM e e2e).
- **C-17** Tradução escondida fora da árvore de acessibilidade; volta a se esconder ao trocar de frase (DOM).
- **C-18** Sem tradução, sem nota, sem tempo, sem áudio, sem frases e texto de uma frase só (DOM).
- **C-19** Menu, barra inferior e mini-player somem na tela e voltam ao sair, no computador e no celular (e2e).

### Falha, demora, abas e contas

- **C-20** Nas duas telas, o texto falhando e o texto demorando: aviso, "Tentar de novo" que funciona e nunca tela vazia (DOM e e2e).
- **C-21** Áudio falhando e demorando: aviso só depois de 0,3 s, o resto da tela continua, "Tentar de novo" toca a frase (e2e).
- **C-22** Duas abas de verdade: apagar a frase, a variante ou o texto em uma, com o Desvendar aberto na outra (e2e).
- **C-23** Dois usuários de verdade: o link de um texto aberto por outra conta dá "não encontrado" nas duas telas (e2e, com mutação).

### Fechamento

- **C-24** Foco não se perde ao trocar de frase (inclusive na primeira e na última), terminar, abrir e fechar a lista e trocar de
  variante. A frase nova é anunciada, e cada texto leva o seu idioma (e2e).
- **C-25** Axe sem violações, claro e escuro; toque de 44 px; sem rolagem horizontal em 390 px, com título, variante, frase e nota longos.
  Capturas conferem com o protótipo. Com 200 frases, trocar de frase continua fluido (medido, sem carga artificial).
- **C-26** Gate dentro de 60 s, `gate:all` verde, CI do PR verde e console sem erros no percurso sobre o build.

## Limites conhecidos

- Se uma frase é dividida ou apagada em outra aba, o número na URL passa a apontar para a vizinha.
- O recarregar no painel de fim volta à última frase.
- Trocar de frase (ou qualquer troca só de busca na mesma tela) não confere a sessão de novo: uma sessão que vença com a tela aberta só
  é notada na próxima rota ou server function (a proteção dos dados é o middleware `authed`, arquitetura §6).
  Pelo mesmo motivo, se outra aba entra com outra conta, esta aba continua com o nome e o player da conta antiga até a próxima rota;
  os dados que chegam já são da conta do cookie.
- Como na 1.5, depois de ouvir a frase de outro texto, o áudio que tocava antes sai do mini-player.

## Mudanças na arquitetura (autorizadas em 11/12/2026, aplicadas)

1. §4, SSR: trocar "Telas que dependem do áudio (estudo, Ouvir) usam `ssr: 'data-only'`" por "Telas com áudio também usam SSR: o motor é
   inerte no servidor". A linha igual em `.claude/rules/frontend.md` muda junto.
2. §4, tabela de estado: acrescentar "variante aberta" à linha da URL.
