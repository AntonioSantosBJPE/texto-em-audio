# Texto em Áudio — Ideia

## 1. Visão e ciclo central

### Contexto
- **Usuário:** inicialmente só eu. O app fica online numa VPS, então precisa de login
  (acesso pelo computador e pelo celular).
- **Método:** estudo de textos com áudio (Método Mairo Vergara):
  Desvendar → Praticar → Dominar, complementado por SRS de frases (sentence mining)
  e reescuta dos áudios já estudados.
- **Fonte inicial:** os 80 textos com áudio do mairovergara.com.
  No futuro: outras fontes e textos próprios.
- **Cadastro manual:** eu forneço texto, áudio, frases e traduções
  (sem importação automática no MVP).
- **Dispositivos:** computador e celular, sempre online (sem PWA/offline no MVP).

### Dores que o app precisa resolver
1. Não consigo ver minha evolução.
2. Não sei quantas palavras já estudei.
3. Não consigo ouvir em sequência os textos que já estudei.
4. No Anki não consigo focar os cards de um texto específico ou de uma seleção
   de textos (embaralhados).

### Ciclo central
Cadastrar texto → **Desvendar** (linha a linha, com tradução)
→ **Praticar** (ler + ouvir) → **Dominar** (só ouvir, ≥ 80% de entendimento)
→ **Concluído** → **Revisar** (cards de frases + playlist dos áudios estudados)

Cada texto tem um status de fase:
`novo → desvendando → praticando → dominando → concluído`

## 2. Cadastro e estrutura do texto

### Áudio e frases
- Cada texto tem **um áudio principal**. As frases são trechos desse áudio,
  definidos por **tempo de início e fim** (não cortamos o arquivo).
- Fluxo de cadastro:
  1. Colar o texto → o app sugere a divisão em frases (editável).
  2. Enviar o áudio principal.
  3. **Marcação (tap-to-mark):** o áudio toca e eu aperto espaço no fim de cada frase.
  4. Ajuste fino dos tempos e salvar.
- O modelo de dados permite que uma frase aponte para **um arquivo próprio**
  (ex.: áudios por frase do Mairo Vergara), mas isso **não entra no MVP**.
- Futuro: alinhamento automático dos tempos (ex.: WhisperX).

### Versões do texto
- Um texto pode ter **variantes** (ex.: "sem contrações" e "com contrações").
- Cada variante tem seu próprio áudio, frases e traduções;
  o progresso é contado no texto como um todo.

### Conteúdo por frase
- Frase original, tradução e **nota opcional** (explicação de estrutura/uso).

### Conteúdo por texto
- Título, fonte (URL/origem).
- **Idioma do texto** e **idioma da tradução** configuráveis
  (ex.: inglês → português, espanhol → inglês).
- **Texto completo** no idioma original e **tradução completa**
  (além das traduções por frase).
- **Notas do texto** em Markdown (ex.: "foco do texto", "notas expandidas").

### Organização
- **Tags** em vez de grupos fixos: um texto pode ter várias
  (ex.: `mairo-vergara`, `iniciante`, `família`).
- Tags servem para filtrar textos, montar **sessões de cards** e
  **playlists de áudio** com uma seleção de textos.

## 3. Modos de estudo

### Desvendar (linha a linha)
- Uma frase por vez: frase original, botão de ouvir, tradução escondida
  (revela ao clicar) e nota.
- Ações por frase: **adicionar aos cards** e **marcar palavras** para o dicionário.

### Praticar (ler + ouvir)
- Texto completo na tela, com a **frase atual destacada** enquanto o áudio toca (karaokê).
- Controle de **velocidade** (ex.: 0.75x, 1x).
- **Clicar numa frase** pula o áudio para ela.
- **Loop de uma frase** para repetir trechos difíceis.
- Tradução **só da frase atual**, escondida até eu pedir.

### Dominar (só ouvir)
- Apenas o player, sem texto nem tradução.
- Opções de **repetir N vezes** ou **tocar por X minutos**.

### Playlist
- Toca áudios de **vários textos em sequência**.
- Montada a partir de **tags**, de uma **seleção manual** de textos ou de um
  filtro por fase (ex.: todos os textos `concluídos` → revisão).
- Playlist rápida **"Há mais tempo sem ouvir"**: os concluídos, dos nunca ouvidos aos ouvidos mais recentemente.
- Opções: ordem fixa ou **embaralhada**, repetir a playlist.
- Cada áudio que chega ao fim na playlist conta como escuta daquele texto.

### Contagem e mudança de fase
- **+1 escuta** sempre que o áudio completo chega ao final.
  Contador por texto e por fase (ex.: "Praticar: 23 · Dominar: 41").
- A mudança de fase é **manual**. Ao mudar, registro uma **autoavaliação**
  de entendimento (ex.: 60% / 80% / 95%) que fica no histórico.

## 4. Cards (repetição espaçada)

### Algoritmo
- **FSRS** (biblioteca `ts-fsrs`), o mesmo do Anki atual.
- Botões de resposta: **De novo / Difícil / Bom / Fácil**.

### Tipos de card (por frase)
- **Escuta:** toca o áudio da frase → tento entender → revela frase + tradução.
- **Leitura:** mostra a frase → revela a tradução.
- Futuro: **Produção** (tradução → frase) e **Lacuna/cloze**.

### Criação
- Na fase **Desvendar**, adiciono frases aos cards uma a uma.
- Botão **"adicionar todas as frases do texto"**.
- Cada card guarda a referência para a frase e o texto de origem.

### Sessões
- **Revisão normal:** cards vencidos, de todos os textos ou filtrados
  por **tags** / **textos selecionados**. Atualiza o agendamento do FSRS.
- **Estudo livre:** cards de um texto ou de uma seleção, **embaralhados**,
  mesmo que não estejam vencidos. **Não altera o agendamento**;
  conta apenas no histórico.

### Limites
- Máximo de **cards novos por dia** e de **revisões por dia**
  (padrão: 20 novos), **configuráveis** pelo usuário.

### Fora do escopo
- Sem importação do Anki; começo do zero.

## 5. Dicionário de palavras

### Entrada das palavras
- **Automática:** ao salvar um texto, o app extrai as palavras únicas.
- Palavras já existentes no dicionário são **vinculadas** ao texto sem perguntar.
- Palavras **inéditas** vão para uma **triagem de vocabulário**, com ações rápidas:
  **Conhecida**, **Aprender**, **Ignorar**, **Agrupar com…** (ex.: "is" → "be").
- Ao marcar **Aprender** (na triagem ou na leitura), o app **oferece** adicionar a frase aos cards; nunca adiciona sozinho.
- O que não for triado fica como `nova` e pode ser ajustado depois.
- Regras de extração: minúsculas, sem pontuação; números ignorados;
  contrações (ex.: "I'm") contam como palavra própria no MVP.

### Status
`nova → aprendendo → conhecida`, além de `ignorar` (nomes próprios, etc.).

### Na leitura
- Palavras **coloridas pelo status** no texto.
- Clique na palavra: ver significado, mudar status, agrupar, anotar.

### Dados por palavra
- Termo, idioma, status.
- **Significado** curto e **anotação** livre.
- **Frases onde aparece** (com link para o texto), preenchidas automaticamente.
- **Frequência:** em quantos textos/frases aparece.
- Datas: primeira vez vista e cada mudança de status (para gráficos de evolução).
- **Links para dicionários externos** (ex.: Cambridge, Oxford), abrindo em nova aba.
- Futuro: pronúncia/IPA.

### Formas da palavra
- No MVP cada forma conta separado ("am", "is", "are").
- **Agrupamento manual** une formas sob uma palavra base (ex.: "be").

### Métricas
- Total de palavras **conhecidas / aprendendo / novas**.
- **% de palavras conhecidas por texto**.

### Cards
- **Sem cards de palavras.** As frases da palavra podem virar cards (ver Ponto 4).

## 6. Histórico, progresso e gamificação

### Histórico (eventos registrados)
- **Sessões de estudo:** texto, fase/modo, início, duração, escutas.
- **Revisões de card:** card, resposta, data (também alimenta o FSRS).
- **Mudanças de fase do texto**, com a autoavaliação de entendimento.
- **Mudanças de status de palavra.**
- Os números de progresso são **calculados a partir desses eventos**
  (sem contadores soltos que podem ficar inconsistentes).

### Tempo de estudo
- Medido **automaticamente**: conta enquanto há áudio tocando ou sessão ativa.
- **Pausa sozinho** após alguns minutos sem interação.

### Tela de progresso geral
- **Mapa de calor** dos dias estudados.
- **Tempo de estudo** por dia/semana.
- **Textos por fase** (novo, desvendando, praticando, dominando, concluído).
- **Curva de palavras conhecidas** ao longo do tempo.
- **Total de escutas** e **horas de áudio** ouvidas.
- **Cards:** revisados por dia, taxa de acerto, cards maduros.

### Progresso por tag
- Os mesmos indicadores filtrados por tag
  (ex.: `mairo-vergara`: 12/80 concluídos, 68% das palavras conhecidas).

### Gamificação (MVP)
- **Meta diária** em minutos, configurável.
- **Ofensiva (streak):** dias seguidos batendo a meta.
- **Conquistas** por marcos (ex.: primeiro texto concluído, 10 textos concluídos,
  1000 palavras conhecidas, 7/30/100 dias de ofensiva, 100 horas de áudio).
- Futuro: XP e níveis.

## 7. Infra, stack e deploy

### VPS
- Ubuntu, 8 GB RAM, 4 vCPU, 100 GB de disco, com **Coolify**.
- Proxy reverso e HTTPS automático pelo Coolify (Traefik).
- Subdomínios: um para o app e um para o storage S3 (definir domínio depois).

### Stack
- **TanStack Start** + TanStack Query + TanStack Form.
- **Drizzle ORM** + **PostgreSQL**.
- **Better Auth**.
- **Tailwind CSS** + **shadcn/ui**.
- **ts-fsrs** para os cards.

### Serviços (contêineres no Coolify)
- **app:** TanStack Start (Node).
- **postgres:** banco gerenciado pelo Coolify, com volume persistente.
- **storage:** serviço **S3-compatível** self-hosted (Garage, ou SeaweedFS).
  Evitar MinIO (edição comunitária descontinuada).

### Storage de áudio
- Upload e reprodução via **URLs assinadas** (presigned): o navegador fala
  direto com o S3; o app só gera os links após checar a sessão.
- O S3 já suporta **HTTP Range** (avançar/voltar o áudio).
- Código acessa o storage por uma interface `StorageAdapter`
  (permite trocar para S3/R2 externo sem reescrever).
- Configurar **CORS** no bucket para o domínio do app.
- Desenvolvimento local: o mesmo serviço S3 via `docker compose`.

### Autenticação
- **E-mail + senha** com Better Auth.
- **Cadastro público desativado** desde o início; a conta é criada por comando no servidor.
- **Sessão longa** (ex.: 30 dias) para uso no celular.
- Sem 2FA no MVP.
- Limite de tamanho de upload por arquivo.

### Deploy
- **GitHub Actions** gera a imagem Docker e publica no GHCR.
- Ao final, dispara o **webhook do Coolify**, que puxa a imagem e reinicia o app.
- Migrações do Drizzle rodam no start do contêiner.

### Backup
- **Fora do MVP.** Depois: backup do Postgres (Coolify → S3 externo)
  e cópia dos arquivos do storage.

## 8. Escopo do MVP e fases

### MVP — estudar um texto de ponta a ponta
- Login e configurações básicas (idiomas, meta diária, tema).
- Cadastro de texto: variantes, frases, traduções, notas, tags.
- Upload do áudio principal + marcação de tempos (tap-to-mark).
- Modos **Desvendar**, **Praticar** e **Dominar**,
  com contagem de escutas e mudança manual de fase.
- **Playlist** por tags, seleção manual ou fase.
- Registro de sessões e tempo de estudo.

### Fase 2 — revisão
- **Cards** (Escuta e Leitura) com FSRS: revisão normal e estudo livre, com limites diários.
- **Dicionário:** extração automática, triagem de vocabulário, cores na leitura.

### Fase 3 — evolução
- Tela de progresso (geral e por tag), mapa de calor e gráficos.
- Meta diária, ofensiva e conquistas.

### Futuro
- Backup do banco e do storage.
- Alinhamento automático de tempos (WhisperX).
- Áudio próprio por frase.
- Cards de produção e cloze.
- XP e níveis.
- Pronúncia/IPA.
- Tradução bidirecional.
