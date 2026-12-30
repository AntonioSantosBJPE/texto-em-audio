# Backlog

Cada item é uma entrega e segue o fluxo da seção 7 de `arquitetura.md`
(spec em `specs/<id>/` quando o porte é médio ou grande).
Estados: ⬜ a fazer · 🟡 em andamento · ✅ feito.

## Fase 0: fundação (sem tela de produto)

| id | Item | Porte | Depende | Estado |
|---|---|---|---|---|
| 0.1 | Projeto base: TanStack Start, TS estrito, Biome, Vitest em 3 camadas, pnpm (`minimumReleaseAge`, `allowBuilds`), versões fixas, pastas da seção 1 | médio | – | ✅ |
| 0.2 | Gate: `pnpm gate` e `gate:all` (com build), fronteiras no Biome, pre-commit com gitleaks | médio | 0.1 | ✅ |
| 0.3 | Processo dos agentes: `CLAUDE.md`, `.claude/rules/`, agentes (implementador, verificador), skills de entrega e de conformance, modelos de spec e tasks, `specs/LESSONS.md` | médio | 0.2 | ✅ |
| 0.4 | Infra local: `docker compose` (Postgres dev e teste, Garage), `storage:init`, env com Zod, Drizzle com migração inicial, `useTestDb` | médio | 0.1 | ✅ |
| 0.5 | Gate, parte 2: `drizzle-kit check` no gate; script do middleware `authed` e Zod em toda server function (com prova) | médio | 0.3, 0.4 | ✅ |
| 0.6 | Design system no código: tokens claro/escuro, fontes, shadcn (Base UI) ajustado, tema por cookie, shell (menu lateral recolhível, nav do celular) | grande | 0.3 | ✅ |
| 0.7 | Auth: Better Auth, `user:create` e `user:reset-password`, tela de login, middleware `authed`, layout autenticado, cabeçalhos de segurança | médio | 0.5, 0.6 | ✅ |
| 0.8 | E2E: Playwright, seed com áudios gerados, script de capturas (1280/390, claro/escuro) | médio | 0.7 | ✅ |
| 0.9 | CI: repositório público no GitHub, Actions em cada PR (`gate:all`, e2e, gitleaks, `pnpm audit`) | pequeno | 0.8 | ✅ |

## Fase 1: MVP (estudar um texto de ponta a ponta)

| id | Item | Porte | Depende | Estado |
|---|---|---|---|---|
| 1.1 | Ajustes (salvam sozinhos); serve de modelo para as próximas features | médio | 0.9 | ✅ |
| 1.2 | Cadastro, passo 1: texto, idiomas, variantes, tags, notas, divisão em frases; lista simples de Textos | grande | 1.1 | ✅ |
| 1.2b | Lista de Textos: busca, filtros, ordenação, "incompleto", arquivar e apagar | médio | 1.2 | ✅ |
| 1.2c | Cadastro, passo 2: traduções e notas por frase, tradução completa, "distribuir nas frases vazias" | médio | 1.2 | ✅ |
| 1.3 | Upload de áudio: `StorageAdapter`, URL assinada, confirmação, forma de onda, órfãos; "incompleto · falta áudio" na lista; apagar texto remove o áudio; passo 3 na barra do cadastro | médio | 1.2 | ✅ |
| 1.4 | Motor do player e mini-player: `HTMLAudioElement` único, laço rAF, fila, Media Session | grande | 1.3 | ✅ |
| 1.5 | Marcação: tap-to-mark, desconto do toque, ajuste fino; ajuste do desconto do toque em Ajustes; "incompleto · falta marcação" na lista | grande | 1.4 | ✅ |
| 1.5b | E2E mais rápido (em 11/12/2026 eram 191 testes em fila única, 9,6 min): medir onde o tempo vai, quatro grupos em paralelo no CI, cada um com o próprio banco, menos espera de áudio em tempo real e, por entrega, só os arquivos afetados (a suíte inteira fica no CI). Meta: até 4 min no CI, sem saturar o computador do dono | médio | 1.5 | ✅ |
| 1.6 | Detalhe do texto (com as notas em Markdown formatadas) e Desvendar | grande | 1.5, 1.2c | ✅ |
| 1.7 | Praticar: karaokê, clique na frase, loop, velocidade; contagem de escuta (regra dos 80%); velocidade padrão em Ajustes; escutas e ordenação "Estudados recentemente" na lista de Textos; texto com escuta não pode mais ser apagado, só arquivado | grande | 1.6, 1.2b | ✅ |
| 1.7b | Refatoração antes do Dominar: API de sessão do motor de áudio com opções explícitas (sem `keepPlayingHidden`), casca do modo foco e teclado das telas de foco em `shared`, falha/"Tentar de novo" e esqueleto num componente só, uma chave por texto no Query, resultado do servidor num formato só (`{ status }`, sem `throw` de regra de negócio). Sem mudança visível | médio | 1.7 | ✅ |
| 1.8 | Dominar: repetir N vezes ou por X minutos; mudança de fase com autoavaliação (também impede apagar o texto) | grande | 1.7b | ✅ |
| 1.9 | Tempo de estudo: rastreio pelo relógio, batida de 30 s, último envio com `keepalive`; fuso em Ajustes (fusos do Brasil); sessão de estudo também impede apagar o texto | médio | 1.7 | ✅ |
| 1.10 | Ouvir/playlist: por tags, seleção ou fase; embaralhar e repetir | médio | 1.9 | ✅ |
| 1.11 | Hoje (tela inicial) | médio | 1.10 | ✅ |
| 1.11b | Correções antes do deploy: login, limites de entrada, quedas do banco e do storage, player, editor, fase da escuta e sessão na troca de tela | médio | 1.11 | ✅ |
| 1.11c | Acabamento antes do deploy: menos JavaScript por tela, animações, foco do teclado, mini-player com título longo, limpeza | médio | 1.11b | ✅ |
| 1.11d | Desempenho na entrega de features: medir onde o tempo vai (contexto, código, testes, espera, retrabalho, CI), propor processo, paralelismo, testes e meta de tempo por porte; o dono aprova antes de mudar o fluxo | médio | 1.11b | ✅ |
| 1.11e | Esqueleto enquanto o editor de texto carrega; ajustes aprovados nas regras (mutação manual, `shared/ui`) | pequeno | 1.11c | ✅ |
| 1.12 | Deploy: Dockerfile, `/health`, logs com pino, GHCR, Garage e app no Coolify, webhook no merge para `main` | médio | 1.11c + 1.11d + 1.11e + domínio | ⬜ |

## Fase 2: revisão (detalhar quando o MVP estiver perto do fim)

| id | Item | Estado |
|---|---|---|
| 2.1a | Criar cards (Escuta e Leitura): por frase no Desvendar, todas no Detalhe; efeito do cadastro sobre os cards | ✅ |
| 2.1b | Revisão de cards com FSRS: tela Cards, sessão em modo foco, histórico e tempo de estudo | ✅ |
| 2.1d | Espaço no pacote das telas logadas (`/_authed/` em 244,9 de 245 KB), antes da 2.1c; regras de cópia do projeto e de e2e dos cards | ✅ |
| 2.1c | Cards: estudo livre, escopo por tag e texto, limites e tipos em Ajustes, previsão e números | ✅ |
| 2.1e | Cards: barra "hoje" conta uma por frase; botão desligado e aviso de Ajustes mais visíveis | ✅ |
| 2.1f | Foco do teclado em "Tentar de novo" e folga de tamanho nas telas logadas | ✅ |
| 2.2 | Dicionário: extração, triagem de vocabulário, cores na leitura | ✅ |

## Fase 3: evolução (detalhar depois)

| id | Item | Estado |
|---|---|---|
| 3.1 | Progresso geral e por tag, mapa de calor, gráficos | ✅ |
| 3.2 | Meta diária, ofensiva e conquistas | ✅ |

## Fase 4: estudo mais fluido

Aprovado pelo dono em 28/12/2026, a partir da análise do app em uso. **A ordem da tabela não é prioridade**: o dono
escolhe por onde começar. Tela nova ou mudada passa antes pelo protótipo.

| id | Item | Porte | Depende | Estado |
|---|---|---|---|---|
| 4.1 | Hoje com os cards do dia ("N cards para revisar", com botão) e com o texto recém-cadastrado em "Continuar" ou "Começar" | médio | – | ✅ |
| 4.2 | Desvendar continua na última frase vista (guardada no servidor, por variante) e, no fim, oferece Praticar com a mudança de fase ali mesmo | médio | – | ✅ |
| 4.3 | Marcação sugerida pelas pausas do áudio: o navegador propõe os tempos e o usuário confere e ajusta (PoC positiva: `specs/4.3/poc.md`) | grande | – | ✅ |
| 4.4 | Frases difíceis: lista das frases que mais erro nos cards, com ouvir, abrir no texto e treinar só elas | médio | – | ✅ |
| 4.5 | Revisão de cards: desfazer a última resposta e abrir a frase no texto de origem | médio | – | ✅ |
| 4.6 | Praticar: mostrar a tradução só da frase atual | pequeno | – | ✅ |
| 4.7 | Ao marcar uma palavra como "Aprender", oferecer "Adicionar esta frase aos cards" | pequeno | – | ✅ |
| 4.8 | Próximo texto pelo vocabulário: porcentagem de palavras conhecidas no cartão e ordem "mais fáceis primeiro" (PoC positiva: `specs/4.8/poc.md`) | médio | – | ✅ |
| 4.9 | Ouvir: playlist rápida "Há mais tempo sem ouvir", com os textos concluídos | pequeno | – | ✅ |
| 4.10 | Backup do banco e dos áudios, com restauração testada | pequeno | 1.12 | ⬜ |
| 4.11 | CI mais rápido, logo depois da 4.3: analisar o histórico de rodadas e os testes (quais se repetem, quais não provam nada, quais podem descer do e2e para DOM ou unitário) e reorganizar o fluxo ou propor outra estratégia de CI. Partida: 44 rodadas verdes recentes, mediana de 7,6 min e máximo de 10,5 min. Inclui tirar as portas das filas de e2e da faixa do sistema (lição da 4.3) | médio | 4.3 | ✅ |

## Depois do MVP: praticidade

Adiado na 1.2 para começar simples. Sem ordem nem porte; cada item vira entrega quando o dono pedir.

**Cadastro**
- Salvamento automático, com reenvio sozinho quando a rede voltar.
- Dividir em frases enquanto digito.
- Editar o texto completo sem perder os ajustes feitos à mão nas frases (nem tradução, nota e tempos).
- Sugestões de divisão em vírgula, ponto e vírgula e dois-pontos, com "aceitar todas".
- Sugestão de tags ao digitar, sem diferenciar acento; renomear uma tag em todos os textos.
- Visualizar as notas formatadas enquanto escrevo.
- Mudar a ordem das variantes.
- Montar a tradução completa a partir das frases.

**Lista de Textos**
- Filtro "Incompletos".
- "Desfazer" ao arquivar.
- Atalho "/" para ir à busca.
- Números das fases acompanhando a busca e as tags.
- Mostrar no cartão a frase encontrada pela busca.
- Paginação, se a lista passar de algumas centenas de textos.

## Defeitos conhecidos

| Defeito | Estado |
|---|---|
| Ajustes diz que a "Velocidade padrão" vale só para o Praticar, mas a fila de Ouvir também começa nela | ✅ |
| Abrir "Editar" no Detalhe e voltar antes de o editor carregar: a rolagem volta um pouco acima (visto em 16 de 40 tentativas no e2e) | ⬜ |
| Abrir uma frase pelo card e recarregar antes de o endereço ganhar a frase (cerca de 0,1 s na máquina local): o texto abre na posição salva, sem "Voltar à revisão", e passa a gravar a posição. Vem da 4.5; saída provável: o link já levar a frase no endereço | ⬜ |

## Pendências decididas em 28/12/2026

Pontos que esperavam o dono e o que ficou decidido.

**A corrigir**

| Pendência | Estado |
|---|---|
| "Não foi possível tocar" empurra o texto do Praticar: o texto não pode se mover | ✅ |
| Armazenamento do navegador cheio perde respostas sem aviso: avisar para não fechar a aba | ✅ |
| Foco do teclado ao sair da triagem para o Detalhe | ✅ |
| Teto de JavaScript das telas logadas sobe para 300 KB (o login fica em 220) | ✅ |
| Ligar `erasableSyntaxOnly` no TypeScript | ✅ |
| `design/README.md`: os números de destaque usam Literata, como no protótipo e no app | ✅ |

**Mantido como está**
- Cores das palavras lentas em texto de 500 frases, e aviso das cores escondido em 320x568.
- Trocar o fuso muda o passado do Progresso.
- Lembrete da ofensiva às 20h só na Hoje; marco "Cem textos" no lugar de "Coleção completa".
- Textos novos e os três blocos de carregamento do Progresso.
- "Produção e lacuna chegam depois." continua fora do app.

**Limites aceitos no aviso de armazenamento cheio**
- Aparece depois de 2 s com algo só na memória da aba; o texto diz "está cheio" também quando o navegador bloqueia o armazenamento.
- Em Cards, com conteúdo longo, pode ficar abaixo da dobra; no Dominar, cobre o topo do anel.
- Desvendar, triagem, Detalhe e Hoje não têm o aviso.

**Para quando a área for mexida**
- Trocar o áudio muda as horas já ouvidas: gravar a duração em cada escuta.

## Pendências de fora

- ~~Repositório no GitHub~~: criado público em 09/12/2026 (sem conteúdo de terceiros nem dado pessoal).
- Domínio e subdomínios (app e storage): antes da 1.12.
- Servidor de produção (`start` hoje é `vite preview`): decidir na 1.12; favorito o preset Node do Nitro. Junto: validar o env na subida.
- Proxy (1.12): o rate limit do login confia no `X-Forwarded-For`; o Traefik precisa sobrescrever o cabeçalho (não acrescentar) e o `APP_URL` tem que ser a origem pública, que o CSRF compara.
