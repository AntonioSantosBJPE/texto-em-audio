# 1.8: Dominar e mudança de fase

Porte: grande (o backlog dizia médio) · Cumpre: arquitetura.md §2 (`phase_change`, `text.phase` na mesma transação, apagar só
sem eventos), §3 (Reprodução, Escuta), §4 (Estado; uma chave por entidade), §5 (Gravação) e ideia.md §3 (Dominar; Contagem e
mudança de fase) e §6 (Histórico) · Protótipos: `design/telas/desvendar-dominar.html` e `design/telas/detalhe-texto.html`,
blocos "Entrega 1.8"

Situação: protótipos e recomendações D1 a D19 aprovados pelo dono em 15/12/2026 ("pode seguir"), com a autorização da D12 na
`arquitetura.md` §2.

## Objetivo

Ouvir o texto sem ler, repetindo N vezes ou por X minutos, com cada vez completa contando escuta como no Praticar. A fase do
texto passa a mudar a mão no Detalhe, com uma autoavaliação guardada no histórico; o Detalhe mostra a fase, a ação do modo
da fase, o histórico e as escutas divididas por fase. Mudança de fase, como escuta, trava o "Apagar".

**Por que grande:** entra uma tela nova (Dominar), o Detalhe muda (cartão de fase, painel de mudança, histórico, contador
dividido), entra a tabela `phase_change` com migração, e a regra de apagar passa a olhar dois tipos de evento.

## Fora

- "Minimizar e navegar" do Dominar e ouvir navegando (1.10). Sessão, tempo de estudo e meta (1.9).
- Mudar de fase fora do Detalhe (D9). Fila no aparelho para mudança de fase (D18).
- O mini-player depois do Praticar continua como está (limite aceito na 1.7); o Dominar se comporta igual.

## Dúvidas e recomendações (decididas pelo dono em 15/12/2026: todas as recomendações)

| # | Dúvida | Decisão |
|---|---|---|
| D1 | Porte | Grande, em duas fases. Fase 1: mudança de fase (regra, tabela, servidor, painel, histórico, contador dividido, ação principal pela fase, apagar). Fase 2: Dominar |
| D2 | Escuta no Dominar | A mesma regra do Praticar: 80% do áudio coberto naquela vez (D2 e D3 da 1.7), gravada com a fase do texto no momento (D4 da 1.7), `source = 'study'`, pela mesma fila do aparelho (D6 da 1.7) |
| D3 | "Uma vez" do N | Cada vez que o áudio chega ao fim, some escuta ou não. Ao completar N: para, volta ao começo, "Pronto: N de N vezes" e "Ouvir mais N vezes" |
| D4 | Fim por X minutos | Quando o tempo acaba, a vez atual termina e para ("tempo acabou · termina esta vez") |
| D5 | Limites | N de 1 a 20, padrão 5. X de 5 a 60 min, de 5 em 5, padrão 15. Modo e valor na URL (search params com Zod). Mudar o valor vale na hora; trocar de modo zera a contagem |
| D6 | Controles | Tocar/pausar, voltar e avançar 5 s, velocidade com as cinco opções do Praticar (mesmo botão e lista; entra com a de Ajustes; não grava em Ajustes). Teclado: espaço, `←` `→` (5 s), `-` `+` |
| D7 | Sair tocando | Para o áudio, como o Praticar (D9 da 1.7). Com a tela escondida continua tocando e contando |
| D8 | Marcação | Dominar só exige áudio; marcação parcial ou nenhuma não importa. Sem áudio: aviso e "Enviar áudio" |
| D9 | Onde muda a fase | Só no Detalhe, link "Mudar de fase" do cartão de fase. A lateral do Dominar (computador) diz onde fica |
| D10 | Voltar de fase | Pode. O painel abre com a próxima fase marcada e deixa escolher qualquer outra (menos a atual); voltar também pede a avaliação e é um `phase_change` novo (§5). Escutas não mudam |
| D11 | Sair de "Novo" | "Começar a desvendar" grava `new → unraveling` sem avaliação e abre o Desvendar. No histórico: "Desvendar iniciado". Trava o "Apagar" |
| D12 | Avaliação vazia | `self_assessment` vazio só em `new → unraveling` (arquitetura §2 atualizada com autorização) |
| D13 | Autoavaliação | 60, 80 e 95% ("Ainda tropeço em várias frases", "Entendo quase tudo", "Soa natural"), nenhuma marcada; o botão fica desligado com o motivo até escolher. Pergunta pela fase de origem: "lendo" (Desvendar), "lendo e ouvindo" (Praticar), "só ouvindo" (Dominar, Concluído) |
| D14 | Ação principal | Novo "Começar a desvendar"; Desvendar "Continuar desvendando"; Praticar "Continuar praticando"; Dominar "Continuar dominando"; Concluído "Ouvir no Dominar". Os outros dois modos logo abaixo; sem áudio, Praticar e Dominar desligados com o motivo ("Para praticar ou dominar, envie o áudio.") |
| D15 | Seletor de modos | Desvendar · Praticar · Dominar nas três telas de estudo, independente da fase; mantém a variante |
| D16 | Contador dividido | Por fase gravada na escuta, não por modo. Só fases com escuta, só quando há mais de uma ("Desvendar: 3 · Praticar: 20 · Dominar: 41") |
| D17 | Histórico | No Detalhe, fim da coluna, mais novo primeiro: cada mudança com a avaliação e a data ("Voltou para Praticar · entendimento 60%" quando volta; "Desvendar iniciado" sem avaliação), "Cadastrado" por último |
| D18 | Rede e duas abas | Mudança de fase vai direto ao servidor, sem fila. Falha: painel aberto, escolha mantida, "Não foi possível mudar a fase. Confira a conexão." e "Tentar de novo" (mesmo ID, reenviar não duplica). Outra aba mudou antes: "A fase mudou em outra aba", painel fecha e o Detalhe mostra a fase atual |
| D19 | "Apagar" | Motivo novo para escuta ou mudança de fase: "Tem histórico de estudo. Dá para arquivar." O servidor recusa na mesma transação que confere os eventos |

Decidido pelo orquestrador (sem efeito de produto além do protótipo): no modo X minutos, o tempo corre só enquanto o áudio toca;
pausar congela o que resta.

## Decisões

### Mudança de fase

- Regra pura em `src/domain`: transições válidas (qualquer fase para qualquer outra, menos para a mesma e menos voltar a
  `new`), avaliação obrigatória salvo em `new → unraveling`, pergunta pela fase de origem, ação principal pela fase.
- `phase_change` como na §2, com ID e horário do aparelho (§5), `ON CONFLICT DO NOTHING`, horário além de 5 min no futuro
  recusado, `received_at` do servidor. `text.phase` gravada na mesma transação. O cliente manda a fase que vê (`from_phase`);
  se o texto já está noutra, o servidor não grava e devolve o conflito com a fase atual (D18).
- Server function com `authed` e Zod, resultado em `{ status }` (1.7b, R5): gravado, conflito, não encontrado/outra conta.
- Arquivado: o Detalhe de texto arquivado mostra a fase e o histórico; mudar de fase segue permitido (não há regra contra).

### Detalhe

- Cartão de fase (D14), link "Mudar de fase" (não no Novo), painel no celular e diálogo no computador (D10, D13, D18),
  histórico (D17), contador dividido (D16). Tudo vem na leitura do texto que o Detalhe já faz (nenhuma segunda consulta) e,
  depois de mudar, a raiz `['text', id]` é invalidada (1.7b, R4).

### Dominar (`/textos/$textId/dominar?variante=&repetir=` ou `&minutos=`)

- Modo foco como Desvendar e Praticar, com `FocusFrame`/`FocusHeading`, `useFocusKeys`, `LoadFailure`/`RetryButton` e o
  esqueleto da 1.7b. Topo: voltar, número, variante, título, contador de escutas e o seletor de modos.
- Anel com o tempo da vez, barras das vezes (N) ou o tempo que resta (X), controles (D6), caixa "Repetir" (D5); no
  computador, lateral com "Repetir", "Neste texto" (escutas, fase, divisão) e o aviso da D9.
- Sessão do motor aberta com `openSession(id, { rate, pauseWhenHidden: false, restorePrior: true })`, as mesmas opções do
  Praticar. A medição da vez e a entrega da escuta são as do Praticar, compartilhadas, não copiadas.
- Media Session: título, tocar/pausar e ±5 s (o que a 1.4 já faz).

### Lista de Textos

- Fase e barras já leem `text.phase`; nada novo além do motivo do "Apagar" (D19).

### Dados

- Migração só acrescenta: tabela `phase_change` (FK para `text`, como `listen`). Seed: um texto com histórico de fases e
  escutas em mais de uma fase.

## Design técnico

Em [design.md](design.md), escrito na T00 e revisado antes da T01 (revisão do orquestrador no fim do arquivo).

## Critérios

### Fase 1: mudança de fase e Detalhe

- **C-01** Regra de fase: transições válidas e inválidas, avaliação obrigatória salvo `new → unraveling`, pergunta e ação
  principal por fase (unitário, com mutação).
- **C-02** Gravar mudança: mesmo ID não duplica; `text.phase` e `phase_change` juntos (falha numa desfaz a outra); fase de
  origem diferente da atual devolve conflito com a fase atual e não grava; outra conta e texto inexistente não gravam; horário
  além de 5 min no futuro recusado; `received_at` do servidor (banco, com mutação do filtro de dono).
- **C-03** Apagar: recusado com escuta, com mudança de fase e com as duas; mudança gravada em outra aba enquanto o diálogo de
  apagar está aberto faz o servidor recusar; o motivo novo aparece no menu (banco e e2e).
- **C-04** Detalhe por fase: cada uma das cinco fases mostra a etiqueta, a trilha, a ação principal e os outros dois modos do
  protótipo; sem áudio, Praticar e Dominar desligados com o motivo (DOM e e2e).
- **C-05** Painel: abre com a próxima fase marcada; botão desligado até escolher a avaliação; pergunta pela fase de origem;
  voltar de fase; gravar fecha e atualiza etiqueta, trilha, ação e histórico sem recarregar (DOM e e2e, celular e computador).
- **C-06** "Começar a desvendar" grava `new → unraveling` sem avaliação, abre o Desvendar, o histórico mostra "Desvendar
  iniciado" e o "Apagar" trava (e2e e banco).
- **C-07** Falha e conflito: sem rede, painel aberto com a escolha, aviso e "Tentar de novo" que funciona e não duplica;
  outra aba mudou antes: aviso e fase atual (e2e com duas abas de verdade e com a rede fora).
- **C-08** Contador dividido: só fases com escuta, só com mais de uma; histórico em ordem com "Voltou para" e "Cadastrado"
  (banco e DOM).

### Fase 2: Dominar

- **C-09** Repetição (regra pura): N vezes conta cada chegada ao fim; para ao completar N; X minutos conta só o tempo tocando e
  termina a vez atual quando acaba; trocar de modo zera; limites 1–20 e 5–60 (unitário, com mutação).
- **C-10** Dominar de ponta a ponta: tocar até o fim conta escuta no banco e no topo, gravada com a fase do texto; pular para a
  frente chega ao fim sem escuta mas conta a vez; N = 2 para depois de duas vezes com "Pronto" e "Ouvir mais 2 vezes" (e2e com
  o áudio curto do seed).
- **C-11** Controles: ±5 s, velocidade entra com a de Ajustes e não grava em Ajustes; teclado (espaço, `←` `→`, `-` `+`) com o
  foco em vários botões, com a lista de velocidade aberta e com modificadoras (DOM e e2e).
- **C-12** Modo e valor na URL: recarregar mantém; valor inválido na URL cai no padrão (DOM e e2e).
- **C-13** Tela escondida: com o laço de animação parado, a vez continua medida e conta (e2e, como o C-09 da 1.7).
- **C-14** Entrar pausa outro áudio; sair tocando para o som; mini-player depois do Dominar igual ao do Praticar; seletor de
  modos troca entre os três na mesma variante (e2e).
- **C-15** Sem áudio, marcação parcial (toca), texto não encontrado e outra conta (DOM e e2e com dois usuários de verdade).
- **C-16** Falha e demora do texto e do áudio: aviso, "Tentar de novo" que funciona, nunca tela vazia (DOM e e2e).

### Fechamento

- **C-17** Foco e anúncios: escuta nova e "Pronto" anunciados; o foco volta ao link "Mudar de fase" ao fechar o painel; cada
  texto leva o seu idioma (e2e).
- **C-18** Axe sem violações, claro e escuro; toque de 44 px; sem rolagem horizontal em 390 px; capturas do build conferem com
  os protótipos.
- **C-19** Gate dentro de 60 s, `gate:all` verde, CI do PR verde e console sem erros no percurso sobre o build.

## Limites aceitos (registrados na verificação)

- Escuta que espera na fila do aparelho e chega depois de uma mudança de fase leva a fase nova (o servidor grava a fase do
  momento da gravação, D4 da 1.7). Janela de até 30 s depois de a rede voltar. Aceito na revisão da T00.
- Recomeçar a vez a partir do `ended` com a tela bloqueada não tem prova no Chromium sem janela (só a aba marcada escondida,
  C-13). Fica para o percurso no celular do dono no fim do MVP.
- O carregando do Dominar usa o esqueleto comum do Desvendar e do Praticar, sem a barra de topo e o seletor de modos que o
  protótipo mostra. Mudar o esqueleto é mexer nas três telas; fica para quando o dono quiser (achado da conformance na T09).
