# 1.11: Hoje (tela inicial)

Porte: médio · Cumpre: design/README.md §Telas 2 (Hoje), ideia.md §Meta diária, arquitetura.md §4 (estado na URL e no
servidor), §5 (tempo de estudo por sessões) · Protótipo: `design/telas/hoje-praticar.html` (Hoje, celular)

Situação: recomendações D1 a D12 aprovadas pelo dono em 17/12/2026 ("sim"). Protótipo (D2) aguarda o ok.

## Objetivo

A tela inicial deixa de ser um título vazio e mostra o dia de estudo: minutos de hoje contra a meta de Ajustes, o texto
para continuar (o estudado mais recentemente, em destaque, com o botão do modo da fase) e os outros em andamento, e um
atalho que toca a playlist de revisão. Tudo lê o que as entregas 1.7 a 1.10 já gravam; nada novo é medido.

## Fora

- Ofensiva, onda dos últimos dias e conquistas no card da meta: Fase 3 (3.2, `design/telas/gamificacao.html`).
- Ícone de Ajustes no topo da Hoje: só quando a barra do celular ganhar Cards e Palavras (Fase 2).
- "Revisão de hoje" dos cards: Fase 2 (2.1).

## Dúvidas e recomendações (decididas pelo dono em 17/12/2026: todas as recomendações)

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | Porte | Médio, uma fase, sem migração: uma leitura no servidor que junta minutos de hoje, meta, textos em andamento e a contagem da revisão |
| D2 | Protótipo | Hoje só tem o celular. Antes do código, desenhar o computador (1280) e os estados: sem nenhum texto, textos sem estudo, meta batida, sem concluídos, carregando e falha. Volta para o seu ok |
| D3 | Minutos de hoje | Soma das sessões de estudo do dia (todos os modos, inclusive playlist), com o dia no fuso de Ajustes (1.9). Mostra "14 / 20 min" e "faltam 6 min"; batida a meta, "Meta do dia batida" e a barra cheia. Arredonda para baixo, em minutos |
| D4 | Atualizar os minutos | Lê ao abrir a tela e ao voltar o foco. Com a playlist tocando na Hoje, relê depois de cada batida de 30 s, para o número andar. Sem somar no aparelho o que ainda não foi enviado (uma fonte só: o servidor) |
| D5 | Qual texto continuar | O mais recente pela ordenação "Estudados recentemente" da 1.7 (última escuta ou sessão), não arquivado e não concluído. O botão abre o modo da fase atual (Desvendar, Praticar ou Dominar). Linha do card: número, fase e escutas; embaixo, duração do áudio e número de frases, como no protótipo |
| D6 | Nenhum estudado ainda | Destaque vira "Começar" com o texto não arquivado mais recente na fase Desvendar. Sem nenhum texto: "Cadastre seu primeiro texto" com o botão Novo texto |
| D7 | Outros em andamento | Até 4, na mesma ordem, não concluídos e com algum estudo, sem repetir o destaque. Cada linha: número, título, fase e escutas (o "8/14" do protótipo sai: o app não guarda frases desvendadas). A linha abre o Detalhe; o círculo abre o modo da fase. Sem outros: a seção não aparece |
| D8 | Revisar ouvindo | Card "Concluídos · n textos · n min · embaralhado", com as regras da playlist da 1.10 (mesma regra pura, fase Concluído, embaralhado). Tocar começa a fila ali mesmo, sem sair da Hoje; o mini-player aparece. O resto do card abre Ouvir com o critério na URL. Sem concluídos com áudio: o card não aparece |
| D9 | Data no topo | "Quarta · 9 de dezembro", no fuso de Ajustes |
| D10 | Carregando e falha | O esqueleto e a falha com "Tentar de novo" do componente único da 1.7b. Falha de rede não apaga o que já estava na tela |
| D11 | Rota | Continua em `/`; nada na URL (não há filtro nem estado de tela) |
| D12 | Meta | Lida de Ajustes (1.1). Sem link para mudar a meta na Hoje |

## Decisões

- Server function com `authed` e Zod, resultado em `{ status }` (1.7b); uma chave no Query para a Hoje.
- A contagem e a duração da revisão vêm da regra pura da playlist (`src/domain/playlist.ts`), sem copiar a regra.
- A ordem "Estudados recentemente" é a mesma da lista de Textos, sem uma segunda consulta parecida.

## Design técnico (médio e grande)

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos (registrados na verificação)

## Critérios

A preencher depois do ok nas dúvidas.
