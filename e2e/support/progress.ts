import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { login } from './auth';
import { animationsSettled } from './axe';
import { markAllStampsSeen, resetSettings, resetTexts } from './db';
import { E2E_DB_NAME, E2E_USER, testDatabaseUrl, withDatabase } from './env';
import { expect } from './fixtures';

// Apoio dos e2e do Progresso: histórico gravado direto no banco, com dias contados para trás a partir de hoje no fuso da
// conta. Nada daqui depende da hora em que o teste roda.

const ZONES = ['America/Noronha', 'America/Recife', 'America/Manaus', 'America/Rio_Branco'] as const;
export type Zone = (typeof ZONES)[number];

// O fuso da conta mais longe da meia-noite agora. Entre os quatro há três horas, então o escolhido está a pelo menos 1h30
// dela: o "hoje" do teste não vira no meio.
export function steadyTimezone(now = new Date()): Zone {
  const distance = (zone: Zone) => {
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);
    const [hour = 0, minute = 0] = clock.split(':').map(Number);
    return Math.min(hour * 60 + minute, 24 * 60 - (hour * 60 + minute));
  };
  return ZONES.reduce((best, zone) => (distance(zone) > distance(best) ? zone : best));
}

const dayIn = (zone: Zone, now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now);
const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// "quinta, 24 de dezembro de 2026", como o balão e a tabela escrevem o dia.
export const longDay = (day: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`))
    .replace('-feira', '');

export type SeedText = {
  title: string;
  phase?: 'new' | 'unraveling' | 'practicing' | 'mastering' | 'done';
  tags?: string[];
  archived?: boolean;
  // Só a linha do arquivo, com a duração: o bastante para as horas de áudio, sem subir nada ao armazenamento.
  audioMs?: number;
};
// Um card por item, cada um na própria frase. As respostas contam no acerto (nenhuma é a do card novo).
export type SeedCard = { text: string; scheduledDays: number; answers: { daysAgo: number; rating: 1 | 2 | 3 | 4 }[] };
// Sem `text`, é a sessão de revisão de cards. `daysAgo` 0 é hoje. A palavra é marcada uma vez, no dia dito; com `text`, ela
// aparece nele (é o que a põe na tag).
export type SeedHistory = {
  texts?: SeedText[];
  sessions?: { daysAgo: number; minutes: number; text?: string }[];
  listens?: { daysAgo: number; text: string; count?: number }[];
  words?: { term: string; status: 'learning' | 'known' | 'ignored'; daysAgo: number; text?: string }[];
  cards?: SeedCard[];
  goal?: number;
  goalChanges?: { daysAgo: number; from: number; to: number }[];
  // Por padrão os carimbos ficam já vistos, para a janela não cobrir a tela; `computed` deixa a conferência do app
  // ganhá-los pelo histórico, como numa conta de verdade.
  stamps?: 'computed';
};

export type Seeded = { timezone: Zone; today: string; day: (daysAgo: number) => string };

const SEED_AUDIO = 'progresso-semeado.mp3';

export async function resetHistory() {
  await resetTexts();
  await resetSettings();
  // O arquivo de áudio não sai em cascata com o texto.
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    await client.query('delete from audio_file where file_name = $1', [SEED_AUDIO]);
  } finally {
    await client.end();
  }
}

export async function seedHistory(history: SeedHistory, now = new Date()): Promise<Seeded> {
  const timezone = steadyTimezone(now);
  const today = dayIn(timezone, now);
  const day = (daysAgo: number) => shiftDay(today, -daysAgo);
  // Hoje: 1 s depois da meia-noite (já passou a qualquer hora). Outros dias: meio-dia.
  const clock = (daysAgo: number) => `${day(daysAgo)} ${daysAgo === 0 ? '00:00:01' : '12:00:00'}`;
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const { rows } = await client.query('select id from "user" where email = $1', [E2E_USER.email]);
    const userId = rows[0].id as string;
    await client.query('begin');
    await client.query(
      `insert into user_settings (user_id, timezone, daily_goal_minutes) values ($1, $2, $3)
       on conflict (user_id) do update set timezone = $2, daily_goal_minutes = $3`,
      [userId, timezone, history.goal ?? 20],
    );

    const texts = new Map<string, { id: string; variantId: string; sentenceId: string; phase: string }>();
    for (const [index, spec] of (history.texts ?? []).entries()) {
      const id = randomUUID();
      const variantId = randomUUID();
      const sentenceId = randomUUID();
      const phase = spec.phase ?? 'new';
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(
        `insert into text (id, user_id, number, title, language, translation_language, phase, archived_at, words_synced_at)
         values ($1, $2, $3, $4, 'en', 'pt-BR', $5, case when $6 then now() end, now())`,
        [id, userId, index + 1, spec.title, phase, spec.archived === true],
      );
      const audioId = spec.audioMs === undefined ? null : randomUUID();
      if (audioId !== null) {
        await client.query(
          `insert into audio_file (id, user_id, storage_key, file_name, mime_type, size_bytes, duration_ms, status, peaks)
           values ($1, $2, $3, $4, 'audio/mpeg', 1, $5, 'ready', '[]')`,
          [audioId, userId, `audio/${userId}/${audioId}.mp3`, SEED_AUDIO, spec.audioMs],
        );
      }
      await client.query('insert into text_variant (id, text_id, position, audio_file_id) values ($1, $2, 0, $3)', [
        variantId,
        id,
        audioId,
      ]);
      await client.query(`insert into sentence (id, variant_id, position, original) values ($1, $2, 0, 'One.')`, [
        sentenceId,
        variantId,
      ]);
      for (const [position, name] of (spec.tags ?? []).entries()) {
        // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
        await client.query(
          'insert into tag (id, user_id, name) values ($1, $2, $3) on conflict (user_id, name) do nothing',
          [randomUUID(), userId, name],
        );
        await client.query(
          `insert into text_tag (text_id, tag_id, position)
           select $1, id, $4 from tag where user_id = $2 and name = $3`,
          [id, userId, name, position],
        );
      }
      texts.set(spec.title, { id, variantId, sentenceId, phase });
    }
    const textNamed = (title: string) => {
      const found = texts.get(title);
      if (found === undefined) throw new Error(`Texto "${title}" não está no histórico semeado`);
      return found;
    };

    for (const session of history.sessions ?? []) {
      const text = session.text === undefined ? null : textNamed(session.text);
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(
        `insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds)
         select $1, $2, $3, $4, $5, s.start, s.start + make_interval(secs => $8), $8
         from (select $6::timestamp at time zone $7 as start) s`,
        [
          randomUUID(),
          userId,
          text?.id ?? null,
          text?.variantId ?? null,
          text === null ? 'cards' : 'practice',
          clock(session.daysAgo),
          timezone,
          session.minutes * 60,
        ],
      );
    }

    for (const listen of history.listens ?? []) {
      const text = textNamed(listen.text);
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(
        `insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at)
         select gen_random_uuid(), $1, $2, $3, $4, 'study', $5::timestamp at time zone $6 + make_interval(secs => g)
         from generate_series(1, $7) g`,
        [userId, text.id, text.variantId, text.phase, clock(listen.daysAgo), timezone, listen.count ?? 1],
      );
    }

    // A palavra e o evento juntos, como a gravação do app: a curva sai dos eventos e o número de hoje, da palavra.
    for (const spec of history.words ?? []) {
      const id = randomUUID();
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(`insert into word (id, user_id, language, term, status) values ($1, $2, 'en', $3, $4)`, [
        id,
        userId,
        spec.term,
        spec.status,
      ]);
      await client.query(
        `insert into word_status_change (id, user_id, word_id, kind, from_status, to_status, source, changed_at)
         values ($1, $2, $3, 'status', 'new', $4, 'words', $5::timestamp at time zone $6)`,
        [randomUUID(), userId, id, spec.status, clock(spec.daysAgo), timezone],
      );
      if (spec.text !== undefined) {
        const text = textNamed(spec.text);
        await client.query(
          'insert into word_occurrence (sentence_id, word_id, user_id, text_id, times) values ($1, $2, $3, $4, 1)',
          [text.sentenceId, id, userId, text.id],
        );
      }
    }

    for (const [index, spec] of (history.cards ?? []).entries()) {
      const text = textNamed(spec.text);
      const sentenceId = randomUUID();
      const cardId = randomUUID();
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(`insert into sentence (id, variant_id, position, original) values ($1, $2, $3, 'Two.')`, [
        sentenceId,
        text.variantId,
        index + 1,
      ]);
      await client.query(
        `insert into card (id, user_id, sentence_id, kind, reps, scheduled_days, due_at, last_review_at)
         values ($1, $2, $3, 'reading', $4, $5, now() + make_interval(days => $5), now())`,
        [cardId, userId, sentenceId, spec.answers.length + 1, spec.scheduledDays],
      );
      for (const [position, answer] of spec.answers.entries()) {
        // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
        await client.query(
          `insert into card_review (id, user_id, card_id, text_id, kind, rating, round, reviewed_at)
           values ($1, $2, $3, $4, 'reading', $5, $6, $7::timestamp at time zone $8)`,
          [randomUUID(), userId, cardId, text.id, answer.rating, position + 1, clock(answer.daysAgo), timezone],
        );
      }
    }

    for (const change of history.goalChanges ?? []) {
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
      await client.query(
        `insert into daily_goal_change (id, user_id, from_minutes, to_minutes, changed_at)
         values ($1, $2, $3, $4, $5::timestamp at time zone $6)`,
        [randomUUID(), userId, change.from, change.to, clock(change.daysAgo), timezone],
      );
    }
    await client.query('commit');
  } finally {
    // Falhou antes do `commit`: fechar a conexão desfaz a transação.
    await client.end();
  }
  if (history.stamps !== 'computed') await markAllStampsSeen();
  return { timezone, today, day };
}

// O histórico dos três arquivos. Cada período e cada tag dá um total diferente:
// Geral 35min (7d), 1h05 (30d), 1h45 (90d), 2h35 (Tudo); #curso 35min (7d e 30d) e 1h15 (90d e Tudo); #viagem 30min (30d).
// Escutas no Geral: 2 (7d), 3 (30d), 6 (90d e Tudo). Meta: 15 min até 11 dias atrás, 20 min de 10 dias atrás em diante.
const standardHistory = (audio = false): SeedHistory => ({
  texts: [
    { title: 'Prog Alfa', phase: 'done', tags: ['curso'], ...(audio && { audioMs: 252_000 }) },
    { title: 'Prog Beta', phase: 'practicing', tags: ['curso'], ...(audio && { audioMs: 1_500_000 }) },
    { title: 'Prog Gama', tags: ['viagem'], ...(audio && { audioMs: 180_000 }) },
  ],
  sessions: [
    { daysAgo: 0, minutes: 10, text: 'Prog Alfa' },
    { daysAgo: 3, minutes: 25, text: 'Prog Beta' },
    { daysAgo: 20, minutes: 30, text: 'Prog Gama' },
    { daysAgo: 60, minutes: 40, text: 'Prog Alfa' },
    { daysAgo: 200, minutes: 50 },
  ],
  listens: [
    { daysAgo: 0, text: 'Prog Alfa', count: 2 },
    { daysAgo: 20, text: 'Prog Gama' },
    { daysAgo: 60, text: 'Prog Beta', count: 3 },
  ],
  goal: 20,
  goalChanges: [{ daysAgo: 10, from: 15, to: 20 }],
});

export const seedStandardHistory = () => seedHistory(standardHistory());

// O mesmo, com o que os três blocos de baixo mostram. Conhecidas: 3 no Geral (1 há 30 dias) e 2 em #curso; `delta` está
// aprendendo e `echo`, ignorada. Cards: Geral 50% de acerto e 1 / 2 maduros; #curso 100% e 1 / 1.
export const seedBlocksHistory = () =>
  seedHistory({
    ...standardHistory(true),
    words: [
      { term: 'alpha', status: 'known', daysAgo: 40, text: 'Prog Alfa' },
      { term: 'bravo', status: 'known', daysAgo: 5, text: 'Prog Alfa' },
      { term: 'charlie', status: 'known', daysAgo: 0, text: 'Prog Gama' },
      { term: 'delta', status: 'learning', daysAgo: 3, text: 'Prog Beta' },
      { term: 'echo', status: 'ignored', daysAgo: 2, text: 'Prog Gama' },
    ],
    cards: [
      { text: 'Prog Alfa', scheduledDays: 30, answers: [{ daysAgo: 1, rating: 3 }] },
      { text: 'Prog Gama', scheduledDays: 3, answers: [{ daysAgo: 1, rating: 1 }] },
    ],
  });

export const block = (page: Page, name: 'Palavras conhecidas' | 'Cards' | 'Textos mais ouvidos') =>
  page.getByRole('region', { name, exact: true });
// Os três blocos chegam num pedaço à parte: medir antes disso mediria o lugar guardado.
export async function blocksLoaded(page: Page) {
  await expect(block(page, 'Textos mais ouvidos')).toBeVisible();
  await expect(page.getByRole('status', { name: /^Carregando palavras/ })).toHaveCount(0);
}
export const lastKnownPoint = (page: Page) =>
  page.getByRole('table', { name: 'Palavras conhecidas' }).getByRole('row').last();

export const progressTitle = (page: Page) => page.getByRole('heading', { name: 'Progresso', level: 1 });
export const numbers = (page: Page) => page.getByRole('list', { name: 'Números' });
// Um dos números do topo, pelo começo do rótulo ("Horas de áudio" também diz "das escutas").
export const tile = (page: Page, label: string) =>
  numbers(page)
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`^${label}`) });
export const periodButton = (page: Page, name: '7d' | '30d' | '90d' | 'Tudo') =>
  page.getByRole('group', { name: 'Período' }).getByRole('button', { name, exact: true });
export const groupingButton = (page: Page, name: 'dia' | 'semana') =>
  page.getByRole('group', { name: 'Agrupar por' }).getByRole('button', { name, exact: true });
export const tagChip = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Tag', exact: true }).getByRole('button', { name, exact: true });

export async function expectStudyTime(page: Page, value: string) {
  await expect(tile(page, 'Tempo de estudo').getByText(value, { exact: true })).toBeVisible();
}

// Pela casca, como a pessoa chega no computador: a leitura vai pela rede, não pelo HTML do servidor.
export async function openProgress(page: Page) {
  await login(page);
  await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Progresso' }).click();
  await expect(numbers(page)).toBeVisible();
}

// A tela parada: fontes carregadas e nada em transição, para medir posição sem pegar o assentamento.
export async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await animationsSettled(page);
}
