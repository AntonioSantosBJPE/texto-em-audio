import { Client } from 'pg';
import { ACHIEVEMENT_KEYS } from '../../src/domain/achievements';
import { E2E_DB_NAME, E2E_USER, testDatabaseUrl, withDatabase } from './env';

// Devolve os ajustes da conta do e2e ao estado de conta nova, para um teste não mexer nos outros.
export async function resetSettings() {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    await client.query(`delete from daily_goal_change where user_id = ${owner}`);
    await client.query(`delete from user_settings where user_id = ${owner}`);
  } finally {
    await client.end();
  }
}

// Os 16 carimbos já vistos: para o teste que estuda ou semeia histórico e depois usa a Hoje, onde a janela do carimbo
// novo cobriria a tela. Sem o `seen_at`, a janela abriria; sem a linha, a conferência gravaria e abriria também.
export async function markAllStampsSeen() {
  await withClient((client, owner) =>
    client.query(
      `insert into achievement (id, user_id, key, earned_on, seen_at)
       select gen_random_uuid(), ${owner}, key, current_date, now() from unnest($1::text[]) as key
       on conflict (user_id, key) do update set seen_at = now()`,
      [ACHIEVEMENT_KEYS],
    ),
  );
}

// Apaga os textos e as tags da conta do e2e (variantes, frases e ligações saem em cascata).
export async function resetTexts() {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    // Numa transação que segura as gravações da conta: uma escuta que o app envie no meio violaria a FK ao apagar o texto.
    // Primeiro a mesma trava do `lockUser` do servidor, na mesma ordem dele (trava, depois linha do usuário), para não haver
    // impasse com um Salvar em curso; a linha travada segura o que não usa a trava (todo insert com FK para o usuário).
    await client.query('begin');
    await client.query(
      `select pg_advisory_xact_lock(hashtextextended('text-save:' || id, 0)) from "user" where email = $1`,
      [E2E_USER.email],
    );
    await client.query('select 1 from "user" where email = $1 for update', [E2E_USER.email]);
    // Texto com escuta não se apaga (FK); o e2e começa limpo, escutas incluídas.
    await client.query(`delete from listen where user_id = ${owner}`);
    await client.query(`delete from phase_change where user_id = ${owner}`);
    await client.query(`delete from study_session where user_id = ${owner}`);
    // Texto com resposta de card também não se apaga (FK).
    await client.query(`delete from card_review where user_id = ${owner}`);
    await client.query(`delete from text where user_id = ${owner}`);
    await client.query(`delete from tag where user_id = ${owner}`);
    // Carimbo não se perde pelo app; no e2e a conta volta a nova.
    await client.query(`delete from achievement where user_id = ${owner}`);
    // O histórico segura a palavra (FK sem cascata): ele sai primeiro.
    await client.query(`delete from word_status_change where user_id = ${owner}`);
    await client.query(`delete from word where user_id = ${owner}`);
    await client.query('commit');
  } finally {
    // Falhou antes do `commit`: fechar a conexão desfaz a transação.
    await client.end();
  }
}

export async function countTexts(): Promise<number> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    const result = await client.query(`select count(*)::int as total from text where user_id = ${owner}`);
    return result.rows[0].total;
  } finally {
    await client.end();
  }
}

async function withClient<T>(run: (client: Client, owner: string) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    return await run(client, `(select id from "user" where email = '${E2E_USER.email}')`);
  } finally {
    await client.end();
  }
}

// A fase só muda pelo estudo (1.4 em diante); o e2e a ajusta direto no banco.
export async function setPhase(title: string, phase: string) {
  await withClient((client, owner) =>
    client.query(`update text set phase = $1 where title = $2 and user_id = ${owner}`, [phase, title]),
  );
}

export async function countArchived(): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select count(*)::int as total from text where user_id = ${owner} and archived_at is not null`,
    );
    return result.rows[0].total;
  });
}

// A marcação pela tela vem de outros testes; aqui o teste parte de tempos já gravados, na ordem das frases da variante.
export async function setTimings(title: string, timings: ([number, number] | null)[]) {
  await withClient(async (client, owner) => {
    const rows = await client.query(
      `select s.id from sentence s join text_variant v on v.id = s.variant_id join text t on t.id = v.text_id
       where t.title = $1 and t.user_id = ${owner} order by s.position`,
      [title],
    );
    for (const [index, row] of rows.rows.entries()) {
      const [start, end] = timings[index] ?? [null, null];
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query('update sentence set start_ms = $1, end_ms = $2 where id = $3', [start, end, row.id]);
    }
  });
}

// Os tempos gravados das frases, na ordem delas.
export async function readTimings(title: string): Promise<[number | null, number | null][]> {
  return withClient(async (client, owner) => {
    const rows = await client.query(
      `select s.start_ms, s.end_ms from sentence s join text_variant v on v.id = s.variant_id join text t on t.id = v.text_id
       where t.title = $1 and t.user_id = ${owner} order by s.position`,
      [title],
    );
    return rows.rows.map((row) => [row.start_ms, row.end_ms]);
  });
}

// Os tempos gravados por variante (pelo nome dela), cada uma na ordem das frases.
export async function readVariantTimings(title: string): Promise<Record<string, [number | null, number | null][]>> {
  return withClient(async (client, owner) => {
    const rows = await client.query(
      `select v.label, s.start_ms, s.end_ms from sentence s join text_variant v on v.id = s.variant_id join text t on t.id = v.text_id
       where t.title = $1 and t.user_id = ${owner} order by v.position, s.position`,
      [title],
    );
    const byLabel: Record<string, [number | null, number | null][]> = {};
    for (const row of rows.rows) {
      const list = byLabel[row.label] ?? [];
      list.push([row.start_ms, row.end_ms]);
      byLabel[row.label] = list;
    }
    return byLabel;
  });
}

// As escutas gravadas do texto (a passada do Praticar chega aqui pela fila do aparelho).
export async function countListens(title: string): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select count(*)::int as total from listen l join text t on t.id = l.text_id
       where t.title = $1 and t.user_id = ${owner}`,
      [title],
    );
    return result.rows[0].total;
  });
}

// A fase gravada em cada escuta do texto (a fase do texto no momento da gravação).
export async function listenPhases(title: string): Promise<string[]> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select l.phase from listen l join text t on t.id = l.text_id where t.title = $1 and t.user_id = ${owner} order by l.listened_at`,
      [title],
    );
    return result.rows.map((row) => row.phase as string);
  });
}

// Escutas já gravadas (a mais recente há `minutesAgo` min, as outras de minuto em minuto antes dela), na primeira variante do
// texto, com a fase dele. O Praticar de verdade grava pela fila; aqui o teste quer só o número no Detalhe e na lista.
export async function addListens(title: string, count: number, minutesAgo = 5) {
  await withClient(async (client, owner) => {
    await client.query(
      `insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at)
       select gen_random_uuid(), t.user_id, t.id,
         (select id from text_variant where text_id = t.id order by position limit 1),
         t.phase, 'study', now() - make_interval(mins => $3 + g)
       from text t, generate_series(0, $2 - 1) g
       where t.title = $1 and t.user_id = ${owner}`,
      [title, count, minutesAgo],
    );
  });
}

// Sessões de estudo já gravadas no texto (o estudo de verdade grava pela fila); aqui o teste quer só o "Apagar" travado.
export async function addStudySession(title: string, activeSeconds = 60, mode = 'unravel') {
  await withClient(async (client, owner) => {
    await client.query(
      `insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds)
       select gen_random_uuid(), t.user_id, t.id,
         (select id from text_variant where text_id = t.id order by position limit 1),
         $3, now() - make_interval(secs => $2 + 60), now() - interval '60 seconds', $2
       from text t where t.title = $1 and t.user_id = ${owner}`,
      [title, activeSeconds, mode],
    );
  });
}

// As sessões de estudo gravadas da conta do e2e, da mais antiga para a mais nova.
export async function readStudySessions(): Promise<
  { id: string; mode: string; activeSeconds: number; startedAt: Date; endedAt: Date; title: string }[]
> {
  return withClient(async (client, owner) => {
    const rows = await client.query(
      `select s.id, s.mode, s.active_seconds, s.started_at, s.ended_at, t.title
       from study_session s join text t on t.id = s.text_id
       where s.user_id = ${owner} order by s.started_at`,
    );
    return rows.rows.map((row) => ({
      id: row.id,
      mode: row.mode,
      activeSeconds: row.active_seconds,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      title: row.title,
    }));
  });
}

export async function countPhaseChanges(title: string): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select count(*)::int as total from phase_change p join text t on t.id = p.text_id
       where t.title = $1 and t.user_id = ${owner}`,
      [title],
    );
    return result.rows[0].total;
  });
}

// O mesmo arquivo de áudio nas variantes de outros textos: o teste quer vários textos tocáveis sem enviar um arquivo para cada.
export async function shareAudio(fromTitle: string, toTitles: string[]) {
  await withClient(async (client, owner) => {
    await client.query(
      `update text_variant set audio_file_id = (
         select v.audio_file_id from text_variant v join text t on t.id = v.text_id
         where t.title = $1 and t.user_id = ${owner} and v.position = 0)
       where position = 0 and text_id in (select id from text where title = any($2) and user_id = ${owner})`,
      [fromTitle, toTitles],
    );
  });
}

// As escutas gravadas da conta, da mais antiga para a mais nova, com a origem (`study` ou `playlist`) e o texto.
export async function readListens(): Promise<{ title: string; source: string; phase: string }[]> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select t.title, l.source, l.phase from listen l join text t on t.id = l.text_id
       where l.user_id = ${owner} order by l.listened_at`,
    );
    return result.rows.map((row) => ({ title: row.title, source: row.source, phase: row.phase }));
  });
}

// A meta do dia da conta (a linha de ajustes nasce aqui; `resetSettings` a desfaz).
export async function setDailyGoal(minutes: number) {
  await withClient((client, owner) =>
    client.query(
      `insert into user_settings (user_id, daily_goal_minutes) values (${owner}, $1)
       on conflict (user_id) do update set daily_goal_minutes = excluded.daily_goal_minutes`,
      [minutes],
    ),
  );
}

// Sessão de estudo que começa 1 s depois do início do dia no fuso da conta (o de Ajustes, Recife sem a linha): conta no dia de
// hoje a qualquer hora em que o teste rode, e o "agora menos um minuto" não oscila perto da meia-noite. `daysAgo` recua dias.
export async function addStudySessionToday(title: string, activeSeconds: number, mode = 'unravel', daysAgo = 0) {
  await withClient(async (client, owner) => {
    await client.query(
      `insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds)
       select gen_random_uuid(), t.user_id, t.id,
         (select id from text_variant where text_id = t.id order by position limit 1),
         $3, d.start - make_interval(days => $4) + interval '1 second',
         d.start - make_interval(days => $4) + interval '1 second' + make_interval(secs => $2), $2
       from text t,
         lateral (select (date_trunc('day', now() at time zone z.tz) at time zone z.tz) as start
                  from (select coalesce((select timezone from user_settings where user_id = ${owner}), 'America/Recife') as tz) z) d
       where t.title = $1 and t.user_id = ${owner}`,
      [title, activeSeconds, mode, daysAgo],
    );
  });
}

// A sessão vence no servidor sem a tela saber: as linhas somem do banco.
export async function expireSessions() {
  await withClient((client, owner) => client.query(`delete from session where user_id = ${owner}`));
}

// Um Salvar de outra aba: a revisão sobe e o título muda.
export async function saveElsewhere(title: string, next: string) {
  await withClient((client, owner) =>
    client.query(`update text set revision = revision + 1, title = $1 where title = $2 and user_id = ${owner}`, [
      next,
      title,
    ]),
  );
}

// Deixa só os cards de um tipo, para o teste saber o que a sessão mostra.
export async function keepCards(kind: 'listening' | 'reading') {
  await withClient(async (client, owner) => {
    await client.query(`delete from card where user_id = ${owner} and kind <> $1`, [kind]);
  });
}

// `free`: só as respostas do estudo livre (sem rodada).
export async function countCardReviews({ free = false } = {}): Promise<number> {
  return withClient(async (client, owner) => {
    const only = free ? ' and round is null' : '';
    const result = await client.query(`select count(*)::int as total from card_review where user_id = ${owner}${only}`);
    return result.rows[0].total;
  });
}

// As respostas que valem: o desfazer marca a linha, não a apaga (spec 4.5).
export async function countCountedReviews(): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select count(*)::int as total from card_review_counted where user_id = ${owner}`,
    );
    return result.rows[0].total;
  });
}

// Os cards da conta com todas as colunas, para provar que nada neles mudou.
export async function readCardRows(): Promise<unknown[]> {
  return withClient(async (client, owner) => {
    const result = await client.query(`select * from card where user_id = ${owner} order by id`);
    return result.rows;
  });
}

// Segundos de estudo gravados pela revisão (modo `cards`, sem texto).
export async function cardStudySeconds(): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select coalesce(sum(active_seconds), 0)::int as total from study_session
       where user_id = ${owner} and mode = 'cards' and text_id is null`,
    );
    return result.rows[0].total;
  });
}

// Limite de novos por dia da conta do e2e, sem passar pela tela de Ajustes.
export async function setNewCardsPerDay(limit: number) {
  await withClient(async (client, owner) => {
    await client.query(
      `insert into user_settings (user_id, new_cards_per_day) values (${owner}, $1)
       on conflict (user_id) do update set new_cards_per_day = $1`,
      [limit],
    );
  });
}

// Os cards da conta como já estudados e vencidos, para entrarem como revisão (não como novos).
export async function makeCardsDue() {
  await withClient(async (client, owner) => {
    await client.query(
      `update card set reps = 1, state = 2, stability = 3, difficulty = 5, scheduled_days = 3,
       last_review_at = now() - interval '4 days', due_at = now() - interval '1 hour' where user_id = ${owner}`,
    );
  });
}

// Todas as palavras da conta num status só: o teste quer o cartão de um texto já triado, sem repetir a triagem.
export function setWordStatuses(status: 'new' | 'known' | 'ignored') {
  return withClient(async (client, owner) => {
    await client.query(`update word set status = $1 where user_id = ${owner}`, [status]);
  });
}

// Intervalo conhecido em todos os cards: um deles maduro (21 dias ou mais), o resto não.
export function matureOneCard() {
  return withClient(async (client, owner) => {
    await client.query(`update card set scheduled_days = 1 where user_id = ${owner}`);
    await client.query(
      `update card set scheduled_days = 30 where id = (select id from card where user_id = ${owner} order by id limit 1)`,
    );
  });
}

// Segura a leitura das palavras no banco até soltar: atrasa a consulta também a do servidor, que o `page.route` não alcança.
export async function lockWords(): Promise<() => Promise<void>> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  await client.query('begin');
  await client.query('lock table word in access exclusive mode');
  return async () => {
    await client.query('rollback');
    await client.end();
  };
}

// As mudanças de fase do texto, na ordem em que o servidor as recebeu: de, para e avaliação.
export async function readPhaseChanges(title: string): Promise<[string, string, number | null][]> {
  return withClient(async (client, owner) => {
    const { rows } = await client.query(
      `select p.from_phase, p.to_phase, p.self_assessment from phase_change p join text t on t.id = p.text_id
       where t.title = $1 and t.user_id = ${owner} order by p.received_at`,
      [title],
    );
    return rows.map((row) => [row.from_phase, row.to_phase, row.self_assessment]);
  });
}

// Uma resposta normal da revisão há `daysAgo` dias, no card do tipo dado da frase `sentence` (a primeira é 0). É o que a
// regra das frases difíceis lê (spec 4.4): o card em si não muda. A rodada cresce com o tempo, como a da revisão.
export type PastReview = {
  title: string;
  sentence: number;
  kind: 'listening' | 'reading';
  rating: 1 | 3;
  daysAgo: number;
};

export async function addPastReviews(reviews: PastReview[]) {
  await withClient(async (client, owner) => {
    for (const { title, sentence, kind, rating, daysAgo } of reviews) {
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      const result = await client.query(
        `insert into card_review (id, user_id, card_id, text_id, kind, rating, round, reviewed_at)
         select gen_random_uuid(), c.user_id, c.id, t.id, c.kind, $4::int, 100 - $5::int,
           now() - make_interval(days => $5::int)
         from card c join sentence s on s.id = c.sentence_id join text_variant v on v.id = s.variant_id
           join text t on t.id = v.text_id
         where t.title = $1 and s.position = $2 and c.kind = $3 and c.user_id = ${owner}`,
        [title, sentence, kind, rating, daysAgo],
      );
      if (result.rowCount !== 1) throw new Error(`sem card ${kind} na frase ${sentence} de "${title}"`);
    }
  });
}

// A triagem pela tela é de outros testes; aqui o teste parte de palavras já escolhidas.
export async function setWordStatus(terms: string[], status: 'new' | 'learning' | 'known' | 'ignored') {
  await withClient((client, owner) =>
    client.query(`update word set status = $1 where term = any($2) and user_id = ${owner}`, [status, terms]),
  );
}

export async function countKnownWords(): Promise<number> {
  return withClient(async (client, owner) => {
    const result = await client.query(
      `select count(*)::int as total from word where user_id = ${owner} and status = 'known'`,
    );
    return result.rows[0].total;
  });
}
