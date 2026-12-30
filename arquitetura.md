# Arquitetura

Decisões técnicas do Texto em Áudio. Produto em `ideia.md`, telas em `design/`.
O código é escrito por agentes: o que pode ser verificado por script vira gate.

## 1. Repositório, estrutura e gates de qualidade

### Forma

- Um app só (TanStack Start), sem monorepo. Um worker futuro em Python (WhisperX) fica em `worker/`, com Dockerfile próprio.
- Node 24, pnpm, TypeScript 7, Biome 2 (lint e formatação), Vitest. Versões exatas no `package.json`.
- Código, pastas e banco em inglês; interface, URLs, documentos e commits em português.
- Interface só em português, sem i18n.

### Pastas

```
src/
  routes/               a rota só monta a tela; `_authed` garante a sessão
  features/<domínio>/   componentes, `queries.ts` (chaves e opções do Query),
                        `*.server.ts` (server functions), `schemas.ts` (Zod)
  domain/               regras puras (frases, escutas, ofensiva, FSRS)
  server/               db (schema Drizzle), storage, auth, eventos
  shared/ui/            só shadcn, gerado pelo CLI; ajuste nosso é permitido com o motivo registrado (§7)
  shared/components/    peças nossas usadas por mais de uma feature (casca do modo foco, falha e
                        "Tentar de novo", teclado das telas de foco, fase, trilha de frases)
  shared/audio/         motor único do player (tela de estudo e mini-player)
  shared/lib/           utilitários sem tela; chaves do Query de entidade que duas features leem
```

### Fronteiras (verificadas pelo Biome)

- `domain` não importa React, Drizzle, TanStack nem outras pastas do app.
- Só `*.server.ts` importa `server/`.
- Uma feature não importa outra; o que duas usam vai para `shared`. Rota não importa rota.
- A segunda cópia de uma peça (componente, hook, regra) vira peça compartilhada na mesma entrega, não uma terceira cópia.
- Sem `index.ts` reexportando.

### Gates

- `pnpm gate`: Biome, typecheck e testes afetados, em paralelo, com orçamento de 120 s. Teste lento é defeito.
  Mudança em `package.json`, lockfile, configs ou `src/server/db/**` roda a suíte inteira.
- `pnpm gate:all`: suíte inteira e `pnpm build`.
- Pre-commit (`.githooks`) roda gitleaks e `pnpm gate`; o GitHub Actions roda `gate:all`, e2e, gitleaks e `pnpm audit`.
- TypeScript estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- Biome com `--error-on-warnings`, a11y ligada, `noConsole`, `noAwaitInLoops` e as fronteiras de import
  (`noRestrictedImports` por pasta).
- Na 0.5: migrações em dia (`drizzle-kit check`) e script que exige o middleware `authed` e Zod em toda
  server function (seção 6).
- Regra nova (componentes, tokens, chaves de consulta, tamanho…) só entra quando uma lição se repete
  (seção 7), com a prova de que pega o caso.
- Comentário só para explicar o porquê não óbvio.

### Testes

- Unitário (`*.test.ts`): `domain`.
- DOM (`*.dom.test.tsx`, happy-dom): componentes e telas, com axe nas telas principais.
- Banco (`*.db.test.ts`): Postgres real, cada teste numa transação desfeita no fim.
- E2E (Playwright) fora do gate rápido: a suíte inteira roda no CI, em oito máquinas (sete com duas filas isoladas e uma, de fila única, para os testes que medem fluidez e precisão); na entrega, só os
  arquivos afetados.

### Fora (inspirado no task-door, não se aplica aqui)

i18n, RLS/multi-tenant, prova de plano de consulta, camadas por módulo de API.

## 2. Modelo de dados

### Convenções

- Nomes de tabelas, colunas e enums em inglês, `snake_case` no banco (Drizzle mapeia para `camelCase` no código).
- IDs UUID v7, gerados no app.
- Toda tabela de dados tem `user_id`; toda consulta filtra pelo dono da sessão.
- Datas em `timestamptz`, com `created_at` e `updated_at` nas tabelas de cadastro.
- Tempos de áudio em milissegundos inteiros (`start_ms`, `end_ms`, `duration_ms`).
- Idiomas em códigos BCP 47 (`en`, `pt-BR`, `es`), de uma lista fixa no código.
- Números de progresso (escutas, tempo, ofensiva) são calculados a partir dos eventos.
  Exceção: `text.phase`, gravada na mesma transação do evento `phase_change`.
- Texto com histórico é arquivado (`archived_at`); apagar de verdade só vale para texto sem eventos.
- Busca de textos no Postgres: título e frase têm uma coluna gerada, sem acento nem maiúscula (`title_search`,
  `original_search`), com índice de trigramas (`pg_trgm`, extensão criada na migração). A busca devolve só os IDs;
  fase, tags e ordem filtram no navegador.

### Tabelas do MVP

- Better Auth: `user`, `session`, `account`, `verification`.
- `user_settings`: `user_id`, `default_text_language`, `default_translation_language`,
  `daily_goal_minutes`, `new_cards_per_day`, `reviews_per_day`, `default_playback_rate`,
  `new_card_order` (novos misturados ou no fim), `listening_cards` e `reading_cards` (tipos ligados; ao menos um),
  `mark_offset_ms` (padrão 150), `timezone` (padrão `America/Recife`).
  As colunas entram na entrega que as usa: idiomas e meta na 1.1, `mark_offset_ms` na 1.5,
  `default_playback_rate` na 1.7, `timezone` na 1.9, limites, ordem e tipos de cards na 2.1.
- `text`: `id`, `user_id`, `number` (sequencial por usuário, dado na criação, não muda),
  `revision` (sobe a cada salvamento; o servidor recusa salvar sobre uma versão mais nova), `title`, `source_url`, `language`, `translation_language`,
  `phase` (`new` | `unraveling` | `practicing` | `mastering` | `done`), `notes` (markdown), `archived_at`.
- `tag`: `id`, `user_id`, `name`. `text_tag`: `text_id`, `tag_id`.
- `text_variant`: `id`, `text_id`, `label`, `position`, `audio_file_id`, `full_translation`.
- `audio_file`: `id`, `user_id`, `storage_key`, `file_name`, `mime_type`, `size_bytes`, `duration_ms`,
  `status` (`pending` | `ready`), `peaks` (cerca de 1.000 pontos da onda).
- `sentence`: `id`, `variant_id`, `position`, `original`, `translation`, `note`,
  `start_ms`, `end_ms`, `ends_paragraph`, `audio_file_id` (opcional, futuro: áudio por frase).
  O texto completo original é montado a partir das frases; a tradução completa fica em `text_variant`.
- `unravel_position` (4.2): `variant_id` (chave), `user_id`, `sentence_id` (vazio depois do fim ou com a frase apagada),
  `seen_at` (hora do aparelho). Uma linha por variante, com a última frase vista no Desvendar: vale a mais recente.
  Não é evento e não impede apagar o texto.

### Eventos (uma tabela por tipo)

- `study_session`: `id`, `user_id`, `text_id`, `variant_id`, `mode`, `started_at`, `ended_at`, `active_seconds`, `received_at`.
  `text_id` só fica vazio no modo `cards` (2.1b), porque a revisão mistura textos.
- `listen`: `id`, `user_id`, `text_id`, `variant_id`, `phase`, `source` (`study` | `playlist`), `listened_at`, `received_at`.
- `phase_change`: `id`, `user_id`, `text_id`, `from_phase`, `to_phase`, `self_assessment` (60 | 80 | 95; vazio só
  na passagem de `new` para `unraveling`, que não tem o que avaliar), `changed_at`, `received_at`.
- `daily_goal_change`: `id`, `user_id`, `from_minutes`, `to_minutes`, `changed_at`. Cada dia é julgado pela meta
  que valia no fim dele; mudar a meta não altera dias passados. ID e horário do servidor, na mesma transação de
  `user_settings`.

### Playlist

- Não é salva no MVP: é montada na hora (tags, seleção ou fase) e o critério fica na URL.
- Só a fila em reprodução é guardada, para o mini-player sobreviver a um recarregamento.

### Fases seguintes (esboço, criadas quando chegarem)

- Fase 2: `card` (frase, tipo `listening` | `reading`, estado FSRS), `card_review` (com `undone_at` e o estado do card antes da
  resposta, que o desfazer restaura; 4.5),
  `word` (termo, idioma, status, `base_word_id` para agrupar), `word_occurrence`, `word_status_change`.
- Fase 3 (criada na 3.2): `achievement`: `id`, `user_id`, `key`, `earned_on` (dia em que o marco foi alcançado, não o da gravação),
  `seen_at` (vazio até a janela do carimbo novo aparecer), `created_at`; único por `user_id` e `key`. Carimbo gravado não se perde.

## 3. Áudio

### Storage

- **Garage** (S3-compatível, leve), no Coolify e no `docker compose` de desenvolvimento,
  acessado só pelo `StorageAdapter`.
- Formatos: **MP3 e M4A (AAC)**, até **50 MB** por arquivo, sem conversão no servidor.
- Chave imutável `audio/<user_id>/<uuid>.<ext>`; trocar o áudio gera arquivo novo.

### Upload

1. O app cria `audio_file` com `status = pending` e devolve uma URL assinada de envio.
2. O navegador envia direto ao storage (com progresso), lê a duração e calcula
   a forma de onda (~1.000 pontos).
3. O navegador confirma; o servidor confere tamanho e tipo no storage, marca `ready` e liga o áudio à variante.

- Trocar o áudio, apagar a variante ou apagar o texto remove o arquivo depois do commit.
- Confirmar um áudio novo apaga os tempos das frases da variante, na mesma transação.
- Pendentes há mais de 24 h e prontos sem variante são apagados quando um novo upload começa.

### Reprodução

- URL assinada válida por 12 h, com o horário da assinatura arredondado para a janela
  (mesma URL na janela, para aproveitar o cache). Se expirar, o player renova e
  continua do mesmo ponto.
- **Motor único:** um `HTMLAudioElement` para o app inteiro, controlado por uma classe
  em `shared/audio`, fora da árvore do React. A tela de estudo e o mini-player só leem dele.
- Um laço `requestAnimationFrame` sincroniza o karaokê, o loop de frase e a parada em
  `end_ms` (o `timeupdate` é grosseiro demais).
- **Media Session:** título, tocar/pausar, ±5 s e, na playlist, próxima/anterior,
  na tela bloqueada e no fone.

### Escuta

- Conta quando o áudio termina **e** pelo menos 80% da duração foi de fato tocada
  naquela passada. Loop de frase não conta.
- Se a gravação da escuta falhar por rede, o app tenta de novo em segundo plano.

### Marcação (tap-to-mark)

- Cada marca desconta `mark_offset_ms` (padrão 150 ms, ajustável em Ajustes) para
  compensar o atraso do toque; o ajuste fino corrige o resto. O desconto é proporcional à
  velocidade, porque o atraso é em tempo real.
- A última frase fecha sozinha no fim do áudio.

## 4. Estado no cliente

Cada tipo de estado tem um lugar só.

| Estado | Onde |
|---|---|
| Dados do servidor | TanStack Query (`queries.ts` da feature) |
| Filtros, critério da playlist, posição no Desvendar, variante aberta, passo do cadastro | URL (search params validados com Zod) |
| Última frase vista no Desvendar (só vale quando se abre sem `frase` na URL; aberto a partir de um card ou da lista de frases difíceis, o Desvendar não grava a posição) | servidor; no aparelho, a fila do que falta enviar |
| Tema, menu recolhido e cores das palavras | cookie (lido no SSR) |
| Player e fila em reprodução | motor em `shared/audio`; fila no localStorage do aparelho |
| Coisas passageiras (tradução revelada, menu aberto) | `useState` |

### Dados do servidor

- O loader da rota faz `fetchQuery` com `staleTime: 0` nas telas que precisam da versão atual (Detalhe, estudo, edição)
  e `ensureQueryData` nas outras; o componente lê com `useSuspenseQuery`.
  Proibido buscar dado com `useEffect` + `useState`.
- Depois de salvar, o padrão é invalidar a consulta. Atualização otimista só no
  contador de escutas, nos ajustes e nas palavras (status, grupo e significado: a triagem e a leitura não esperam a rede).

### SSR

- Ligado no geral (Hoje, Textos, Ajustes).
- Telas com áudio também usam SSR: o motor é inerte no servidor.
- Exceção: Cards, a sessão de revisão e a de estudo livre carregam no navegador (`ssr: false`), com esqueleto na abertura direta. As respostas
  dadas sem rede ficam só no aparelho; o servidor não as conhece e mostraria uma contagem errada.

### Player

- Sem biblioteca de estado: o motor expõe `subscribe` e os componentes leem por
  hooks com `useSyncExternalStore`.
- A fila em reprodução é do aparelho (celular e computador têm filas próprias).

### Formulários

- TanStack Form + Zod; o mesmo esquema valida no cliente e na server function.
- Ajustes salvam sozinhos após ~500 ms sem mudança, com aviso discreto se falhar.

### Cadastro em etapas

- Cada etapa grava no servidor pelo botão Salvar; "Próximo" salva e avança.
  A etapa 1 cria o texto, as seguintes o editam. Exceção: o áudio é gravado quando o envio termina, fora do
  documento e sem mudar a `revision`.
- As etapas de texto e de tradução editam o mesmo documento aberto: trocar entre elas não salva nem pergunta.
  Sair do texto com mudanças não salvas pede confirmação.
- Cada salvamento envia o documento inteiro, com uma só `revision`.
- Texto sem frases, sem áudio ou sem marcação aparece como "incompleto"; a falta de tradução não conta.

## 5. Registro de eventos

### Tempo de estudo

- Conta enquanto há **áudio tocando** ou houve **interação nos últimos 3 minutos**, em
  Desvendar, Praticar, Dominar, Ouvir/playlist e Cards (Fase 2).
  Cadastro e marcação não contam.
- Medido **pelo relógio**: o app guarda o horário de cada mudança de estado (tocou, pausou,
  interagiu, inativo) e soma os intervalos ativos, com teto de 3 min sem sinal.
  Nada de contar ticks: no celular os timers em segundo plano atrasam.

### Sessão

- Uma sessão por **(texto, modo) contínuo**. Trocar de texto ou de modo, ou ficar 30 min
  parado, abre outra. Na playlist, cada faixa é uma sessão do texto que está tocando (modo `playlist`).
  A revisão de cards é uma sessão só, sem texto (modo `cards`).
- **Batida a cada 30 s** com o **total** de segundos ativos; o servidor guarda o maior valor.
  Ao esconder ou fechar a aba, um último envio que sobrevive ao fechamento (`fetch` com `keepalive`,
  pela server function de sempre; o `sendBeacon` exigiria rota fora do `authed`). O que não chegar fica na fila do aparelho.
- O dia da sessão é o dia em que ela começou, no fuso do usuário.

### Gravação

- O cliente gera o ID (UUID v7) de toda sessão, escuta e mudança de fase; o servidor
  grava com `ON CONFLICT DO NOTHING`. Reenviar nunca duplica.
- O horário do evento vem do aparelho. O servidor rejeita horário mais de 5 min no futuro
  e guarda `received_at`.
- Eventos são **imutáveis**: só se acrescenta. Exceção: `active_seconds` e `ended_at` da sessão aberta,
  que só sobem.
  Exceção: a resposta de card pode ser marcada como desfeita (`undone_at`), uma vez e sem volta; ela fica no histórico e não entra em
  nenhuma conta (4.5).
  Voltar de fase é um novo `phase_change`.

## 6. Autenticação e segurança

### Conta e sessão

- Cadastro desligado desde o início (`disableSignUp`). A conta é criada com `pnpm user:create`,
  e a senha é trocada com `pnpm user:reset-password`, ambos no terminal do Coolify.
  Sem "esqueci a senha" na interface.
- Sessão de 30 dias, renovada uma vez por dia quando usada. Cookie `httpOnly`, `Secure`,
  `SameSite=Lax`; origem confiável só o domínio do app.
- Limite de tentativas de login do próprio Better Auth, em memória (uma instância).

### Server functions

- Toda `createServerFn` usa o middleware `authed`, que confere a sessão e injeta o `userId`.
  Exceções (login) ficam numa lista com o motivo. Verificado por script no gate.
- Toda server function que recebe dados valida com Zod. Verificado por script no gate.
- Toda consulta filtra pelo `userId` da sessão.

### Storage

- Bucket privado; só URLs assinadas, geradas depois de conferir o dono.
- A URL de envio assina tamanho e tipo; a confirmação confere de novo e apaga o arquivo
  se não bater.
- CORS só para o domínio do app.

### Navegador

- CSP: scripts só do app; áudio e envio só do domínio do storage.
- HSTS (Traefik), `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`.
- Notas em Markdown renderizadas sem HTML cru (`react-markdown` sem `rehype-raw`).

### Segredos e dependências

- Variáveis de ambiente validadas com Zod na subida; se faltar uma, o app não sobe.
  Só `.env.example` no repositório.
- gitleaks no pre-commit e no CI.
- pnpm com `minimumReleaseAge` de 7 dias, `allowBuilds` explícito e `pnpm audit` no CI.

## 7. Qualidade e processo dos agentes

### Instruções

- `CLAUDE.md` curto na raiz: onde está cada coisa, fluxo de entrega, inegociáveis.
- `.claude/rules/` com frontend, server, testes e design, carregadas só quando o agente
  mexe nos arquivos da área. `arquitetura.md` é o porquê; as regras são o como.

### Papéis e modelos

- **Orquestrador (Opus):** conversa com o dono, escreve spec e plano, despacha e confere.
  Não lê código nem arquivos grandes: lê specs, planos e relatórios.
- **Implementador (Sonnet):** código e testes, um commit por tarefa, gate verde em cada commit.
- **Verificador (Sonnet, contexto novo):** no fim de cada fase, sem ter escrito o código, quando a mudança mexe em sessão, dados,
  corrida, texto digitado, progresso ou servidor. Mudança visual, de limpeza, de documentação ou de ferramenta de teste fica com a conformance e o CI.
  Pergunta central: "este teste falharia se o comportamento estivesse errado?"
- **Haiku:** `/conformance` sobre o diff, comparação de capturas com o protótipo,
  exploração e tarefas pequenas com instrução fechada.
- **Escalonamento para Opus só com autorização do dono:** quando o Sonnet devolve a mesma
  tarefa com o gate vermelho em duas rodadas, ou para com uma dúvida técnica que o plano
  não resolve.

### Fluxo por porte

| Porte | Sinal | O que acontece | Portão do dono |
|---|---|---|---|
| Pequeno | ≤ 3 arquivos, sem regra nova | código + gate | merge |
| Médio | uma tela ou uma regra | spec curta com critérios + tarefas | plano |
| Grande | várias telas ou tabelas | spec, plano por fases, verificação por fase | regras e plano |

- Tela muda primeiro no protótipo (`design/telas`) e volta para aprovação antes do código.
- Médio e grande com decisão de estado, concorrência ou contrato têm o design técnico em `specs/<entrega>/design.md` (onde mora o estado, peças reaproveitadas ou extraídas e a API delas,
  contrato das server functions, cenários de concorrência), escrito pelo implementador na T00 e revisado antes da T01;
  é o guia das tarefas. Decisão de arquitetura que aparecer ali vai ao dono.

### Git

- Uma branch por entrega e PR para `main`, em rascunho desde o primeiro lote; o CI roda `gate:all` e o e2e.
- Merge só com o "sim" do dono. Conventional Commits em português.

### Verificação

- Cada e2e roda uma vez por etapa: na máquina, os das áreas mexidas no fim do lote, em até quatro filas isoladas; a suíte inteira, no
  CI do PR. O verificador não repete o que passou no mesmo commit. Toda correção é reverificada, só no diff dela.
- O tempo por etapa fica no `tasks.md` de cada entrega; as metas por porte estão em observação (1.11d).
- No fechamento: capturas pelo Playwright (1280/390 px, claro/escuro) comparadas
  com o protótipo.
- Sem meta de cobertura em %. Mutação manual, feita pelo verificador nos pontos de maior risco da entrega e em `src/domain` quando ele muda.
- Peça de `shared/ui` pode ser ajustada quando os tokens, a CSP, a acessibilidade ou o SSR pedem; o motivo fica num comentário na linha
  mudada ou no commit, para não se perder quando o CLI gerar o arquivo de novo.
- Toda regra nova do gate vem com a prova de que pega o caso que a motivou.

### Decisões e lições

- `ideia.md` (produto) e `arquitetura.md` (técnica) são a fonte da verdade, editados só
  com autorização do dono. A spec de cada entrega aponta a seção que cumpre.
- `specs/LESSONS.md`: lição que se repete em duas entregas vira regra ou script, com o ok do dono.

## 8. Ambiente de desenvolvimento, CI e deploy

### Local

- `docker compose` com Postgres e Garage; o app roda na máquina com `pnpm dev`.
- Dois bancos: desenvolvimento (volume persistente) e teste (tmpfs, outra porta).
- `pnpm storage:init` cria bucket, chave e CORS no Garage.
- `pnpm db:seed`: 3 textos fictícios em fases diferentes, com áudios curtos gerados,
  guardados no repositório. Nenhum texto do Mairo (direitos autorais). O e2e usa o mesmo seed.
- Versões fixas: `.nvmrc` (Node 24), `engines` e `packageManager` no `package.json`,
  `--frozen-lockfile` no CI.

### Imagem

- Multi-stage sobre `node:24-slim`, com usuário sem privilégio.
- Na subida: migrações, depois o servidor.
- `/health` confere o banco; o Coolify usa para saber se o deploy subiu e avisa quando falha.

### CI (GitHub Actions)

- Em cada PR: `gate:all`, e2e em oito máquinas (Postgres e Garage em cada uma; banco, bucket e porta por fila), gitleaks, `pnpm audit`.
- No merge para `main`: as mesmas checagens, imagem no GHCR (tag do commit + `latest`)
  e webhook do Coolify.
- Repositório público no GitHub.

### Ambientes e rollback

- Só local e produção.
- Rollback: o Coolify sobe a imagem do commit anterior.
- Migrações só acrescentam; remover ou renomear coluna fica para uma entrega seguinte,
  quando nenhuma versão no ar depende dela.

### Logs

- JSON no stdout (pino), visto no Coolify.
- Nada de senha, token ou URL assinada nos logs (filtro no logger).
- Sem Sentry nem APM no MVP.
