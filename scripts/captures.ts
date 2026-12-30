import { existsSync, mkdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Browser, chromium, type Page } from '@playwright/test';
import { Client } from 'pg';
import { startApp } from '../e2e/support/app';
import { E2E_DB_NAME, E2E_ORIGIN, E2E_USER, testDatabaseUrl, withDatabase } from '../e2e/support/env';
import { fail, out } from './user-cli';

// Uso: pnpm captures <rota|arquivo.html>... (um alvo pode levar `>Nome do botão` para abrir um menu, `@seletor` para recortar um elemento,
// e um arquivo pode levar `#âncora`). Numa rota, `{texto:Título}` vira o ID do texto do seed com esse título. Rotas do app saem logadas com a conta do seed (banco app_e2e).
const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;
const THEMES = ['claro', 'escuro'] as const;

type Target = {
  arg: string;
  route: boolean;
  location: string;
  selector: string | undefined;
  name: string;
  click?: string;
  // Passos depois de abrir a página, em ordem: `+Nome` clica no botão, `+/Nome` no link, `+?Nome` num botão que pode não existir (navegação sem recarregar, para o
  // player seguir tocando) e `+~sem-audio` impede o navegador de baixar o áudio (estado de falha). Outros: `+~lento` atrasa
  // as server functions em 6 s (carregando); `+~fim` leva a onda ao fim; `+~apagar-audio` tira o áudio das variantes no
  // banco; `+~esperar:1500` espera esse tempo (em ms); `+~recarregar` recarrega a página e espera 1,5 s (mostra o efeito dos dois anteriores); `+~guardado` e `+~fila` põem no aparelho a fila de 1 ou 3 variantes e recarregam (o player volta pausado).
  // Marcação (1.5): `+~marcadas:1,2,4` grava no banco os tempos dessas frases (a partir de 1; as outras ficam sem) e reabre a
  // página; `+~espaco:1500` aperta o espaço e espera esse tempo (em ms); `+~linha:2` abre o ajuste fino da 2ª frase da lista.
  // Marcação sugerida (4.3): `+~audio-ilegivel` e `+~audio-sem-pausas` trocam o arquivo que o navegador baixa (antes do
  // "Sugerir tempos").
  // Ajustes (1.9): `+~aparelho:America/Manaus` faz o navegador dizer que o fuso do aparelho é esse (mostra o atalho "Usar o do
  // aparelho"); `+~abrir:Fuso horário` abre o seletor (combobox) com esse nome.
  // Hoje (1.11): `+~hoje:normal|sem-textos|sem-estudo|meta-batida|meta-batida-sem-estudo|sem-concluidos` monta esse estado no banco
  // (desfeito ao fim da captura) e recarrega; `+~hoje-lento` e `+~hoje-falha` abrem a Hoje pelo link do menu com a leitura dela
  // presa ou derrubada (a sessão do `beforeLoad` passa); `+~hoje-atualizar-falha` derruba a releitura de uma Hoje já aberta.
  // Um passo de link ou botão que só existe em alguns tamanhos leva `?` na frente: `+?/Ajustes`, `+?Voltar`.
  steps?: string[];
};

const slug = (text: string) => text.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'inicio';

function parseTarget(rawArg: string): Target {
  const plus = rawArg.indexOf('+');
  if (plus !== -1) {
    const steps = rawArg.slice(plus + 1).split('+');
    const base = parseTarget(rawArg.slice(0, plus));
    return { ...base, arg: rawArg, steps, name: `${base.name}-${steps.map(slug).join('-')}` };
  }
  // `alvo>Nome do botão`: clica no botão antes de capturar (menus abertos).
  const gt = rawArg.indexOf('>');
  if (gt !== -1) {
    const base = parseTarget(rawArg.slice(0, gt));
    const click = rawArg.slice(gt + 1);
    return { ...base, arg: rawArg, click, name: `${base.name}-${slug(click)}` };
  }
  const arg = rawArg;
  const at = arg.indexOf('@');
  const location = at === -1 ? arg : arg.slice(0, at);
  const selector = at === -1 ? undefined : arg.slice(at + 1);
  if (location.startsWith('/')) return { arg, route: true, location, selector, name: slug(location) };
  const [file = '', anchor] = location.split('#');
  if (!existsSync(file)) fail(`Arquivo não encontrado: ${file}`);
  const base = basename(file).replace(/\.html$/, '');
  return {
    arg,
    route: false,
    location: pathToFileURL(resolve(file)).href + (anchor === undefined ? '' : `#${anchor}`),
    selector,
    name: slug(anchor === undefined ? base : `${base}-${anchor}`),
  };
}

// Troca `{texto:Título}` pelo ID do texto do seed (o ID nasce a cada banco recriado, então não dá para fixar na rota).
async function resolveTexts(targets: Target[]): Promise<Target[]> {
  if (!targets.some((target) => target.location.includes('{texto:'))) return targets;
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const resolved: Target[] = [];
    for (const target of targets) {
      let location = target.location;
      for (const match of target.location.matchAll(/\{texto:([^}]+)\}/g)) {
        const [placeholder = '', title = ''] = match;
        // biome-ignore lint/performance/noAwaitInLoops: poucas consultas, em sequência
        const found = await client.query('select id from text where title = $1 limit 1', [title]);
        if (found.rows[0] === undefined) throw new Error(`Texto do seed não encontrado: ${title}`);
        location = location.replace(placeholder, found.rows[0].id);
      }
      resolved.push({ ...target, location });
    }
    return resolved;
  } finally {
    await client.end();
  }
}

const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

// As variantes com áudio da conta do seed, na ordem em que o seed as criou.
async function seedPlayback(): Promise<{ userId: string; variantIds: string[] }> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const user = await client.query('select id from "user" where email = $1', [E2E_USER.email]);
    const variants = await client.query(
      `select v.id from text_variant v join text t on t.id = v.text_id
       where t.user_id = $1 and v.audio_file_id is not null order by t.created_at, v.position`,
      [user.rows[0].id],
    );
    return { userId: user.rows[0].id, variantIds: variants.rows.map((row) => row.id) };
  } finally {
    await client.end();
  }
}

// O que `~apagar-audio` tirou do banco, devolvido ao fim da captura para as seguintes terem áudio.
const restores: { id: string; audio_file_id: string }[] = [];

// Os tempos que `~marcadas` trocou, devolvidos ao fim da captura.
const timingRestores: { id: string; start_ms: number | null; end_ms: number | null }[] = [];

async function restoreTimings() {
  if (timingRestores.length === 0) return;
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    for (const row of timingRestores.splice(0)) {
      // biome-ignore lint/performance/noAwaitInLoops: poucas linhas, em sequência
      await client.query('update sentence set start_ms = $1, end_ms = $2 where id = $3', [
        row.start_ms,
        row.end_ms,
        row.id,
      ]);
    }
  } finally {
    await client.end();
  }
}

// Marca no banco as frases pedidas (1,2,4 = a primeira, a segunda e a quarta), cada uma com 1,2 s, e as outras sem tempo.
async function markSentences(textId: string, which: number[]) {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const rows = (
      await client.query(
        `select s.id, s.start_ms, s.end_ms from sentence s join text_variant v on v.id = s.variant_id
         where v.text_id = $1 and v.audio_file_id is not null order by v.position, s.position`,
        [textId],
      )
    ).rows;
    for (const [index, row] of rows.entries()) {
      timingRestores.push({ id: row.id, start_ms: row.start_ms, end_ms: row.end_ms });
      const on = which.includes(index + 1);
      // biome-ignore lint/performance/noAwaitInLoops: poucas linhas, em sequência
      await client.query('update sentence set start_ms = $1, end_ms = $2 where id = $3', [
        on ? index * 1200 : null,
        on ? (index + 1) * 1200 : null,
        row.id,
      ]);
    }
  } finally {
    await client.end();
  }
}

async function restoreAudio() {
  if (restores.length === 0) return;
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    for (const row of restores.splice(0)) {
      // biome-ignore lint/performance/noAwaitInLoops: poucas linhas, em sequência
      await client.query('update text_variant set audio_file_id = $1 where id = $2', [row.audio_file_id, row.id]);
    }
  } finally {
    await client.end();
  }
}

// Estados da Hoje (1.11): o seed não tem texto concluído nem meta batida, então o passo monta o estado no banco e guarda o
// que mexeu; `restoreToday` devolve tudo ao fim da captura.
type TodaySnapshot = {
  listen: unknown;
  studySession: unknown;
  phaseChange: unknown;
  achievement: unknown;
  texts: { id: string; phase: string; archived_at: string | null }[];
};
let todaySnapshot: TodaySnapshot | undefined;

async function withDb<T>(run: (client: Client, userId: string) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const user = await client.query('select id from "user" where email = $1', [E2E_USER.email]);
    return await run(client, user.rows[0].id);
  } finally {
    await client.end();
  }
}

async function restoreToday() {
  const saved = todaySnapshot;
  if (saved === undefined) return;
  todaySnapshot = undefined;
  await withDb(async (client, userId) => {
    for (const [table, rows] of [
      ['listen', saved.listen],
      ['study_session', saved.studySession],
      ['phase_change', saved.phaseChange],
      ['achievement', saved.achievement],
    ] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: quatro tabelas, em sequência
      await client.query(`delete from ${table} where user_id = $1`, [userId]);
      await client.query(`insert into ${table} select * from json_populate_recordset(null::${table}, $1::json)`, [
        JSON.stringify(rows),
      ]);
    }
    for (const text of saved.texts) {
      // biome-ignore lint/performance/noAwaitInLoops: poucas linhas, em sequência
      await client.query('update text set phase = $2, archived_at = $3 where id = $1', [
        text.id,
        text.phase,
        text.archived_at,
      ]);
    }
  });
}

type TodayPreset = { minutes: number; sessionOn: string; setup: (api: TodayApi) => Promise<void> };
type TodayApi = {
  phase: (title: string, phase: string, archived?: boolean) => Promise<void>;
  listen: (title: string, minutesAgo: number) => Promise<void>;
  clear: () => Promise<void>;
  archiveAll: () => Promise<void>;
  allNew: () => Promise<void>;
};

const TODAY_PRESETS: Record<string, TodayPreset> = {
  // Concluídos com áudio (a revisão), um em destaque e outros em andamento; 14 min.
  normal: {
    minutes: 14,
    sessionOn: 'The Lost Key',
    setup: async (api) => {
      await api.phase('The Lost Key', 'done');
      await api.phase('The Corner Bakery', 'done');
      await api.phase('The Night Market', 'unraveling');
      await api.phase('A Quiet Harbor', 'mastering', false);
      await api.listen('A Rainy Saturday', 3);
      await api.listen('The Night Market', 60);
      await api.listen('A Quiet Harbor', 90);
    },
  },
  'meta-batida': {
    minutes: 23,
    sessionOn: 'The Lost Key',
    setup: (api) => TODAY_PRESETS.normal?.setup(api) ?? Promise.resolve(),
  },
  'sem-textos': { minutes: 0, sessionOn: '', setup: (api) => api.archiveAll() },
  'sem-estudo': {
    minutes: 0,
    sessionOn: '',
    setup: async (api) => {
      await api.clear();
      await api.allNew();
    },
  },
  // Meta batida com textos sem estudo: os minutos ficam numa sessão do texto arquivado, que não disputa o destaque.
  'meta-batida-sem-estudo': {
    minutes: 23,
    sessionOn: 'A Quiet Harbor',
    setup: async (api) => {
      await api.clear();
      await api.allNew();
    },
  },
  // O seed como está (nenhum concluído), com a Rainy no destaque e 14 min numa sessão do arquivado.
  'sem-concluidos': {
    minutes: 14,
    sessionOn: 'A Quiet Harbor',
    setup: (api) => api.listen('A Rainy Saturday', 3),
  },
};

async function setupToday(name: string) {
  const preset = TODAY_PRESETS[name];
  if (preset === undefined) fail(`Estado da Hoje desconhecido: ${name}`);
  await withDb(async (client, userId) => {
    const all = async (table: string) =>
      (
        await client.query(`select coalesce(json_agg(t), '[]'::json) as rows from ${table} t where user_id = $1`, [
          userId,
        ])
      ).rows[0].rows;
    todaySnapshot = {
      listen: await all('listen'),
      studySession: await all('study_session'),
      phaseChange: await all('phase_change'),
      achievement: await all('achievement'),
      texts: (await client.query('select id, phase, archived_at from text where user_id = $1', [userId])).rows,
    };
    const api: TodayApi = {
      phase: async (title, phase, archived) => {
        await client.query(
          `update text set phase = $3, archived_at = case when $4::boolean is null then archived_at when $4 then now() else null end
           where user_id = $1 and title = $2`,
          [userId, title, phase, archived ?? null],
        );
      },
      listen: async (title, minutesAgo) => {
        await client.query(
          `insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at)
           select gen_random_uuid(), t.user_id, t.id, (select id from text_variant where text_id = t.id order by position limit 1),
             t.phase, 'study', now() - make_interval(mins => $3)
           from text t where t.user_id = $1 and t.title = $2`,
          [userId, title, minutesAgo],
        );
      },
      clear: async () => {
        await client.query('delete from listen where user_id = $1', [userId]);
        await client.query('delete from study_session where user_id = $1', [userId]);
        await client.query('delete from phase_change where user_id = $1', [userId]);
      },
      archiveAll: async () => {
        await client.query('update text set archived_at = now() where user_id = $1 and archived_at is null', [userId]);
      },
      allNew: async () => {
        await client.query("update text set phase = 'new' where user_id = $1", [userId]);
      },
    };
    await preset.setup(api);
    if (preset.minutes > 0) {
      // Começa 1 s depois do início do dia no fuso da conta: conta hoje a qualquer hora (como o apoio dos e2e).
      await client.query(
        `insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds)
         select gen_random_uuid(), t.user_id, t.id, (select id from text_variant where text_id = t.id order by position limit 1),
           'practice', d.start + interval '1 second', d.start + interval '1 second' + make_interval(secs => $3), $3
         from text t,
           lateral (select (date_trunc('day', now() at time zone z.tz) at time zone z.tz) as start
                    from (select coalesce((select timezone from user_settings where user_id = $1), 'America/Recife') as tz) z) d
         where t.user_id = $1 and t.title = $2`,
        [userId, preset.sessionOn, preset.minutes * 60 + 20],
      );
    }
  });
}

// Abre a Hoje pelo link do menu (o loader roda no navegador): a primeira chamada ao servidor é a da sessão e passa; a seguinte
// é a da Hoje, que `hold` segura ou derruba.
async function openTodayHeld(page: Page, hold: 'lento' | 'falha') {
  let calls = 0;
  await page.route(
    (url) => url.pathname.startsWith('/_serverFn/'),
    async (route) => {
      calls += 1;
      if (calls === 1) return route.continue().catch(() => undefined);
      if (hold === 'falha') return route.abort('failed').catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 20_000));
      await route.continue().catch(() => undefined);
    },
  );
  await page.getByRole('link', { name: 'Hoje', exact: true }).locator('visible=true').first().click();
  // O esqueleto só aparece depois de 1 s de espera da rota (`pendingMs`).
  await page.waitForTimeout(2500);
}

// WAV de tom contínuo: decodifica e não tem nenhuma pausa (o estado "poucas pausas" da marcação sugerida).
function steadyTone(seconds: number): Buffer {
  const rate = 8000;
  const samples = seconds * rate;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(8000 * Math.sin((i * 2 * Math.PI * 220) / rate)), 44 + i * 2);
  return wav;
}

async function runStep(page: Page, step: string, location: string) {
  if (step === '~lento') {
    await page.route(
      (url) => url.pathname.startsWith('/_serverFn/'),
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 6000));
        await route.continue().catch(() => undefined);
      },
    );
    return;
  }
  if (step.startsWith('~hoje:')) {
    await setupToday(step.slice('~hoje:'.length));
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    return;
  }
  if (step === '~hoje-lento' || step === '~hoje-falha') {
    await openTodayHeld(page, step === '~hoje-lento' ? 'lento' : 'falha');
    return;
  }
  if (step === '~hoje-atualizar-falha') {
    await page.route(
      (url) => url.pathname.startsWith('/_serverFn/'),
      (route) => route.abort('failed'),
    );
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await page.waitForTimeout(1200);
    return;
  }
  if (step === '~recarregar') {
    // Depois de `~apagar-audio` ou `~lento`: a tela refaz a busca com o banco ou o atraso já valendo.
    await page.reload({ waitUntil: 'commit' });
    await page.waitForTimeout(1500);
    return;
  }
  if (step.startsWith('~esperar:')) {
    // Depois de um clique com `~lento`: dá tempo de o esqueleto aparecer (o atraso é de 6 s).
    await page.waitForTimeout(Number(step.split(':')[1] ?? 1500));
    return;
  }
  if (step.startsWith('~aparelho:')) {
    const zone = step.slice('~aparelho:'.length);
    await page.evaluate((timeZone) => {
      const original = Intl.DateTimeFormat.prototype.resolvedOptions;
      Intl.DateTimeFormat.prototype.resolvedOptions = function (this: Intl.DateTimeFormat) {
        return { ...original.call(this), timeZone };
      };
    }, zone);
    return;
  }
  if (step.startsWith('~abrir:')) {
    await page.getByRole('combobox', { name: step.slice('~abrir:'.length), exact: true }).click();
    await page.getByRole('listbox').waitFor();
    await page.waitForTimeout(400);
    return;
  }
  if (step === '~fim') {
    await page.getByRole('slider', { name: 'Posição do áudio' }).focus();
    await page.keyboard.press('End');
    await page.waitForTimeout(1500);
    return;
  }
  if (step === '~dominar-fim') {
    // Dominar: toca depressa até o "Pronto". No modo X minutos o relógio da página salta o tempo todo; a vez em curso termina sozinha.
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await page.getByRole('button', { name: 'Tocar', exact: true }).click();
    if (page.url().includes('minutos=')) {
      await page.waitForTimeout(800);
      await page.clock.install({ time: new Date() });
      await page.clock.fastForward('01:00:00');
    }
    await page
      .getByRole('status')
      .filter({ hasText: /^Pronto/ })
      .waitFor({ timeout: 180_000 });
    await page.waitForTimeout(800);
    return;
  }
  if (step === '~apagar-audio') {
    // O cartão já buscou a URL (o toque a encontra pronta): o título do áudio é conhecido quando ele some.
    await page.waitForTimeout(1500);
    const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
    await client.connect();
    try {
      const rows = (await client.query('select id, audio_file_id from text_variant where audio_file_id is not null'))
        .rows;
      for (const row of rows) restores.push(row);
      await client.query('update text_variant set audio_file_id = null');
    } finally {
      await client.end();
    }
    return;
  }
  if (step === '~guardado' || step === '~fila') {
    const { userId, variantIds } = await seedPlayback();
    const saved = { userId, variantIds: variantIds.slice(0, step === '~fila' ? 3 : 1), index: 0, positionMs: 14_000 };
    await page.evaluate((value) => {
      sessionStorage.setItem('keep-player', '1');
      localStorage.setItem('tea.player.v1', JSON.stringify(value));
    }, saved);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    return;
  }
  if (step === '~sem-audio') {
    await page.route(
      (url) => url.origin !== E2E_ORIGIN && url.pathname.includes('/audio/'),
      (route) => route.abort(),
    );
    return;
  }
  if (step === '~audio-ilegivel' || step === '~audio-sem-pausas') {
    const body = step === '~audio-ilegivel' ? Buffer.from('isto não é um áudio') : steadyTone(8);
    await page.route(
      (url) => url.origin !== E2E_ORIGIN && url.pathname.includes('/audio/'),
      (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body }),
    );
    return;
  }
  if (step.startsWith('~marcadas:')) {
    const textId = /\/textos\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
    await markSentences(textId, step.slice('~marcadas:'.length).split(',').map(Number));
    await page.goto(location);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    return;
  }
  if (step.startsWith('~espaco')) {
    await page.locator('#mark-main').focus();
    await page.waitForTimeout(400);
    await page.keyboard.press('Space');
    await page.waitForTimeout(Number(step.split(':')[1] ?? 1500));
    return;
  }
  if (step.startsWith('~linha:')) {
    const row = page.locator('[data-row]').nth(Number(step.slice('~linha:'.length)) - 1);
    await row.getByRole('button').first().click();
    await page.waitForTimeout(600);
    return;
  }
  // `?Nome`: o botão só existe em alguns tamanhos (o menu recolhível, só no computador); onde falta, o passo é pulado.
  const optional = step.startsWith('?');
  const rest = optional ? step.slice(1) : step;
  const link = rest.startsWith('/');
  const name = link ? rest.slice(1) : rest;
  const target = page.getByRole(link ? 'link' : 'button', { name, exact: true }).first();
  if (optional && (await target.count()) === 0) return;
  await target.click();
  // Tempo do áudio carregar e do desenho assentar.
  await page.waitForTimeout(1200);
}

async function capture(browser: Browser, targets: Target[], outDir: string): Promise<string[]> {
  const files: string[] = [];
  for (const viewport of WIDTHS) {
    for (const theme of THEMES) {
      const colorScheme = theme === 'escuro' ? 'dark' : 'light';
      // biome-ignore lint/performance/noAwaitInLoops: um contexto por vez, para a saída sair em ordem previsível
      const context = await browser.newContext({ viewport, colorScheme, locale: 'pt-BR' });
      try {
        if (targets.some((target) => target.route)) {
          await context.addCookies([
            { name: 'theme', value: colorScheme, url: E2E_ORIGIN },
            { name: 'sidebar', value: 'expanded', url: E2E_ORIGIN },
          ]);
          const response = await context.request.post(`${E2E_ORIGIN}/api/auth/sign-in/email`, {
            headers: { origin: E2E_ORIGIN, 'x-forwarded-for': `10.10.0.${viewport.width % 250}` },
            data: { email: E2E_USER.email, password: E2E_USER.password },
          });
          if (!response.ok()) throw new Error(`Login da conta do seed falhou (${response.status()}).`);
        }
        // Cada captura começa sem o ponto que a anterior guardou no aparelho (o player volta pausado onde estava).
        await context.addInitScript(() => {
          if (sessionStorage.getItem('keep-player') === null) localStorage.removeItem('tea.player.v1');
        });
        for (const target of targets) {
          // biome-ignore lint/performance/noAwaitInLoops: capturas em sequência
          const page = await context.newPage();
          const problems: string[] = [];
          page.on('console', (message) => {
            if (message.type() === 'error') problems.push(message.text());
          });
          page.on('pageerror', (error) => problems.push(error.message));
          await page.goto(target.route ? `${E2E_ORIGIN}${target.location}` : target.location);
          await page.evaluate(() => document.fonts.ready);
          if (target.click !== undefined) {
            await page.getByRole('button', { name: target.click }).first().click();
            await page.getByRole('menu').waitFor();
          }
          for (const step of target.steps ?? []) {
            // biome-ignore lint/performance/noAwaitInLoops: os passos são em ordem
            await runStep(page, step, page.url());
          }
          const file = join(outDir, `${target.name}-${viewport.width}-${theme}.png`);
          if (target.selector === undefined) await page.screenshot({ path: file, fullPage: true });
          else await page.locator(target.selector).first().screenshot({ path: file });
          files.push(file);
          // Falha provocada de propósito (`~hoje-falha` e afins) também aparece aqui: quem lê confere se era a esperada.
          for (const problem of problems) process.stderr.write(`console (${basename(file)}): ${problem}\n`);
          await page.close();
          await restoreAudio();
          await restoreTimings();
          await restoreToday();
        }
      } finally {
        await context.close();
      }
    }
  }
  return files;
}

const args = process.argv.slice(2);
if (args.length === 0)
  fail('Uso: pnpm captures <rota|arquivo.html>... (ex.: pnpm captures /login design/telas/ouvir.html)');
const targets = args.map(parseTarget);
const outDir = join('captures', today());
mkdirSync(outDir, { recursive: true });

const stopApp = targets.some((target) => target.route) ? await startApp() : undefined;
const resolvedTargets = await resolveTexts(targets);
const browser = await chromium.launch();
try {
  for (const file of await capture(browser, resolvedTargets, outDir)) out(file);
} finally {
  await browser.close();
  stopApp?.();
}
