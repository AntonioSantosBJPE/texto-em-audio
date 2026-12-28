# Design — Texto em Áudio

## Etapa 1 — Direção e princípios

### Sensação
- **Calmo e focado** (caderno de estudos, não painel de controle),
  com **toques de gamificação** em metas e conquistas.
- Conceito: **papel quente e tinta**. O texto é o protagonista;
  a interface recua durante leitura e escuta.

### Princípios
1. **O texto em primeiro lugar:** fonte de leitura generosa, controles discretos.
2. **Uma ação principal por tela:** cor de ação (caqui) só para ela.
3. **Progresso visível, nunca barulhento:** celebração só em marcos.
4. **Sem tabelas:** cartões e listas que funcionam no celular e no desktop.
5. **Cor com significado:** fases do texto e status de palavras.

### Plataforma
- **Mobile-first** nas telas de estudo e escuta (Praticar, Dominar, playlist).
- Cadastro e Desvendar pensados para desktop, funcionando no celular.
- **Tema claro e escuro** desde o início (escuro quente, nunca preto puro).
- **Atalhos de teclado** no player (espaço, ←/→, R): opcionais no MVP.

### Ferramentas
- Protótipos em **HTML** (sem plataforma de design), com Tailwind + shadcn/ui
  como alvo de implementação.

## Etapa 2 — Design system v0.1
Referência visual: `design-system.html`.

### Tokens
- Nomes compatíveis com **shadcn/ui** (`--background`, `--card`, `--foreground`,
  `--muted`, `--muted-foreground`, `--border`, `--primary`, `--ring`, `--destructive`).
- Tokens próprios: `--highlight` / `--highlight-soft` (marca-texto) e
  `--phase-novo`, `--phase-desvendar`, `--phase-praticar`,
  `--phase-dominar`, `--phase-concluido`.
- Ação: **caqui** (`#BE4312` claro / `#F0804F` escuro).
- Fases: cinza (novo), azul-tinta (desvendar), ocre (praticar),
  petróleo/verde (dominar), vinho/rosa (concluído).
- **Acessibilidade (daltonismo):** as cores das fases foram ajustadas para
  continuarem distinguíveis em protanopia, deuteranopia e tritanopia
  (diferença mínima ΔE ≥ 22 entre qualquer par) e com contraste ≥ 4,5:1
  sobre os cartões.
- **Texto sobre fundo tingido** (etiqueta de fase, botão de corte): 70% da cor +
  30% de `--foreground`, porque a cor pura fica abaixo de 4,5:1. Ponto, barras e
  gráficos usam a cor pura. Assim os tons das fases não mudam e o ΔE se mantém.

  | Fase | Claro | Escuro |
  |---|---|---|
  | Novo | `#736B5D` | `#8A8579` |
  | Desvendar | `#2A3FAF` | `#7B95E3` |
  | Praticar | `#A3640B` | `#EBB23C` |
  | Dominar | `#087B91` | `#39D68C` |
  | Concluído | `#5E1B30` | `#E6C0CE` |

  Nos gráficos, além da cor, usar rótulos/números e legenda.

### Tipografia
- **Literata:** textos de estudo, títulos editoriais (leitura 20px / 1.8) e os
  números de destaque (os grandes de Hoje, Cards, Progresso e afins).
- **Instrument Sans:** interface.
- **JetBrains Mono:** tempos (inclusive o relógio grande do Dominar e da
  marcação), contadores e rótulos.
- **Título das telas do menu** (Hoje, Textos, Ouvir, Ajustes e, depois, Cards,
  Palavras e Progresso): Literata 40px no desktop e 32px no celular (`t-page`).

### Componentes-assinatura
- **Player com marca-texto:** a frase atual é preenchida conforme o áudio avança;
  **trilha de frases** com segmentos proporcionais à duração de cada frase.
- **Cartão de frase (Desvendar):** frase grande, ouvir, tradução borrada
  até revelar, nota, adicionar aos cards.
- **Lista de textos em cartões:** número, título, fase, tags,
  mini-barras de fase e escutas.
- **Onda de estudo:** últimos 30 dias como barras, com linha da meta.
- **Ofensiva** como número + semana; **conquistas como carimbos**.
- **Status de palavras** (fase 2): nova (azul sublinhado),
  aprendendo (marca-texto), conhecida (sem marca), ignorada (cinza).
- Base: botões (primário, contorno, fantasma, perigo), controle segmentado,
  tags, atalhos de teclado e campos.

## Etapa 3 — Mapa de telas (MVP)

### Navegação
- Celular: barra inferior · Desktop: barra lateral **recolhível** por um botão
  discreto no topo direito do menu (só ícones quando recolhida; estado lembrado).
- Itens: **Hoje** · **Textos** · **Ouvir** (playlist) · **Ajustes**.
  Cards (fase 2) e Progresso (fase 3) entram depois.
- Tela inicial: **Hoje**.
- **Mini-player persistente** acima da barra inferior enquanto houver áudio
  tocando (playlist ou Dominar); a navegação não interrompe o áudio. No computador, fica no pé do
  menu lateral; com o menu recolhido, só tocar e pausar. No cadastro do celular, acima do Salvar.
- Telas de estudo (Desvendar, Praticar, Dominar) **escondem a navegação** (foco);
  troca de modo pelo seletor no topo.

### Telas
1. **Login**
2. **Hoje:** minutos vs. meta, "continuar" (texto mais recente em destaque
   + outros em andamento), atalho para playlist de revisão.
3. **Textos:** lista em cartões, busca, filtros por fase e tag, novo texto.
4. **Detalhe do texto:** fases, ação principal da fase atual,
   atalhos para os outros modos, variantes, números, frases, notas, histórico.
   Na 1.6: fase, Desvendar, variantes, frases, áudio e notas; o resto entra com a entrega que o cria.
5. **Novo/editar texto:** assistente em passos
   (1. texto e frases → 2. traduções e notas → 3. áudio, que vira "áudio e marcação" na 1.5),
   podendo salvar no meio e continuar depois.
6. **Marcação de tempos:** tap-to-mark + ajuste fino.
7. **Desvendar** · 8. **Praticar** · 9. **Dominar**
10. **Ouvir (playlist):** montar a fila e tocar.
11. **Ajustes:** idiomas padrão, meta diária, tema, sair.

### Regras
- A fase é o **status** do texto; os 3 modos ficam sempre acessíveis.
- Mudar de fase abre uma **gaveta de autoavaliação** (60% / 80% / 95%).
- Cadastro: divisão automática só na pontuação final e na quebra de linha;
  vírgula e dois-pontos, à mão. Salva pelo botão **Salvar**.
  **"Distribuir nas frases vazias"** alinha a tradução completa com as frases (por parágrafo ou, se o total bater,
  na ordem), preenche só as vazias, marca cada uma como "sugerida" e pode ser desfeito antes de salvar.
- Marcação: começa em 0.75×; a última frase fecha sozinha no fim do áudio;
  ajustar o fim de uma frase move o início da seguinte.
- Detalhe: o cartão da lista e o mini-player abrem o Detalhe; a edição abre pelo botão Editar e pelo menu "⋯".
  Modo que ainda não existe não aparece, nem desligado. O que falta no cadastro aparece na variante aberta, com o
  atalho para completar; sem áudio ou sem marcação ainda dá para desvendar.
- Desvendar: a tradução começa escondida em cada frase; espaço ouve, ← → trocam de frase, T mostra a tradução.
  No celular, o contador abre a lista de frases.
- Playlist: a fila começa **embaralhada** por padrão; cada áudio concluído
  conta +1 escuta no respectivo texto.
- Ajustes salvam automaticamente (sem botão Salvar): o aviso de salvo some em 3 s;
  o de falha fica, com "Tentar de novo".
- Textos: filtros e busca ficam na URL; os números das fases são sempre totais. Arquivar e apagar avisam no rodapé da
  tela: sucesso some em 3 s, falha fica com "Tentar de novo".

### Telas desenhadas (rascunho v0.1)
- `telas/hoje-praticar.html` — Hoje e Praticar.
- `telas/detalhe-texto.html` — Detalhe do texto (1.6, estados e como fica depois) e autoavaliação.
- `telas/textos-login-ajustes.html` — Textos, Login e Ajustes.
- `telas/cadastro.html` — Novo texto: passos 1 e 2 e envio do áudio do passo 3.
- `telas/marcacao.html` — Passo 3: ouvir, marcar e ajustar os tempos.
- `telas/desvendar-dominar.html` — Desvendar (1.6, estados e como fica depois) e Dominar.
- `telas/ouvir.html` — Montar a fila, tocando e mini-player.

## Etapa 4 — Telas da Fase 2 (Cards e Dicionário)

### Navegação (a partir da Fase 2)
- Celular: barra inferior com **Hoje · Textos · Cards · Palavras · Ouvir**;
  **Ajustes** passa a abrir por um ícone no topo da tela Hoje.
- Desktop: barra lateral com os mesmos itens + **Ajustes no rodapé**.

### Cards
- **Início:** "Revisão de hoje" (novos separados das revisões, limite diário
  visível, escopo por tags/textos em chips, ação "Revisar") e "Estudo livre"
  (seleção de textos, embaralhado, aviso fixo "não altera o agendamento").
- **Sessão (modo foco):** card de Escuta toca o áudio ao aparecer; ao revelar,
  mostra frase, tradução e texto de origem. Botões De novo / Difícil / **Bom** /
  Fácil com o próximo intervalo; no estudo livre, só **Errei / Acertei**.
  Atalhos: espaço revela, 1–4 respondem, P toca de novo.
- **Fim da sessão:** acertos, tempo, distribuição das respostas e próxima
  revisão, sem confete.
- **Ajustes · Cards:** limites de novos/revisões por dia, novos misturados ou
  no fim, tipos de card (Escuta/Leitura) ligáveis.

### Palavras (dicionário)
- **Lista:** resumo com % conhecidas e barra por status; busca, filtros por
  status e tag, ordenação (frequência, recentes, A–Z); itens com status,
  "+N formas", significado e frequência.
- **Detalhe:** troca rápida de status (atalhos 1–4), significado e anotação
  com salvamento automático, frases onde aparece (ouvir, ir ao texto,
  + Cards), formas agrupadas, dicionários externos e histórico.
- Desktop: lista e detalhe lado a lado · Celular: telas separadas.

### Vocabulário no estudo
- **Triagem** como **passo 4 do cadastro** (e acessível pelo detalhe do texto):
  uma palavra por vez com a frase de contexto; ações Conhecida / Aprender /
  Ignorar / Agrupar; **sugestões automáticas** (nomes próprios → Ignorar,
  formas parecidas → Agrupar); "marcar restantes como conhecidas" e
  "deixar para depois".
- **Leitura colorida:** só palavras não conhecidas ganham cor; botão para
  ligar/desligar; clique abre popover (desktop) ou gaveta (celular).
- **Detalhe do texto:** bloco com % de palavras conhecidas
  (ignoradas não contam) e atalho para revisar a triagem.

### Telas desenhadas (rascunho v0.1)
- `telas/cards.html` — Início, sessão, fim e ajustes de Cards.
- `telas/palavras.html` — Lista e detalhe de palavras.
- `telas/triagem-leitura.html` — Triagem, leitura colorida e bloco de vocabulário.

## Etapa 5 — Telas da Fase 3 (Progresso e gamificação)

### Navegação (a partir da Fase 3)
- Desktop: item **Progresso** na barra lateral (antes de Ajustes, no rodapé).
- Celular: barra inferior continua com 5 abas; **Progresso**, **Ajustes** e
  **Conquistas** abrem por ícones no topo da tela Hoje (telas empilhadas com voltar).

### Progresso
- **Período** (7d / 30d / 90d / tudo) e **escopo** (geral ou por tag) valem para
  a tela inteira; com tag, faixa "12/80 concluídos".
- Números de topo: tempo de estudo, escutas, horas de áudio,
  palavras conhecidas, textos concluídos.
- Gráficos: **mapa de calor** (caqui cheio = meta batida) com dias estudados,
  dias com meta, ofensiva atual e maior ofensiva; **tempo de estudo** por dia
  ou semana com linha da meta (caqui = meta batida, cinza = abaixo);
  **textos por fase** (barra empilhada com números e legenda);
  **curva de palavras conhecidas**; **cards** (revisados, acerto, maduros);
  lista dos **textos mais ouvidos**.

### Gamificação
- **Hoje:** meta e ofensiva no mesmo card, com a onda dos últimos dias,
  a semana em 7 quadrados e o último carimbo.
- **Meta batida:** a barra de hoje ultrapassa a linha da meta, o número da
  ofensiva pulsa e uma faixa discreta desce do topo e some em 4 s.
- **Ofensiva em risco:** lembrete calmo à noite ("Ouvir 8 min" / "Hoje não");
  carimbos conquistados nunca se perdem.
- **Conquistas:** carimbos agrupados por categoria (Textos, Escuta, Palavras,
  Ofensiva, Cards), cor por categoria; bloqueados tracejados com progresso
  (ex.: 412/1000); detalhe em painel (desktop) ou gaveta (celular).
- **Carimbo novo:** animação de "carimbar" (~400 ms) sobre fundo levemente
  desfocado, botão "Continuar"; sem confete; respeita "reduzir movimento".

### Telas desenhadas (rascunho v0.1)
- `telas/progresso.html` — Progresso geral e por tag.
- `telas/gamificacao.html` — Hoje (Fase 3), meta batida, ofensiva em risco,
  conquistas e carimbo novo.
