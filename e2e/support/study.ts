import type { Page } from '@playwright/test';
import { Client } from 'pg';
import type { AudioFixture } from './audio-files';
import { animationsSettled, axeViolations } from './axe';
import { readCardRows } from './db';
import { E2E_DB_NAME, E2E_USER, testDatabaseUrl, withDatabase } from './env';
import { expect } from './fixtures';
import { MP3 } from './marking';
import { createText } from './texts';

// Montagem de textos para o Detalhe: o texto nasce pela tela (createText) e o resto vai direto ao banco, que é o que o
// teste não quer repetir pela interface. Tudo é da conta do e2e.

async function withDb<T>(run: (client: Client, owner: string) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    return await run(client, `(select id from "user" where email = '${E2E_USER.email}')`);
  } finally {
    await client.end();
  }
}

const textOf = (owner: string) => `(select id from text where title = $1 and user_id = ${owner})`;
const variantOf = (owner: string) => `(select id from text_variant where text_id = ${textOf(owner)} and position = $2)`;

// Campos do texto; o que não vem fica como está.
export async function patchText(
  title: string,
  fields: { notes?: string; archived?: boolean; phase?: string; sourceUrl?: string },
) {
  await withDb(async (client, owner) => {
    if (fields.notes !== undefined)
      await client.query(`update text set notes = $2 where id = ${textOf(owner)}`, [title, fields.notes]);
    if (fields.archived !== undefined)
      await client.query(
        `update text set archived_at = ${fields.archived ? 'now()' : 'null'} where id = ${textOf(owner)}`,
        [title],
      );
    if (fields.phase !== undefined)
      await client.query(`update text set phase = $2 where id = ${textOf(owner)}`, [title, fields.phase]);
    if (fields.sourceUrl !== undefined)
      await client.query(`update text set source_url = $2 where id = ${textOf(owner)}`, [title, fields.sourceUrl]);
  });
}

export type SentencePatch = { translation?: string; note?: string; timing?: [number, number] | null };

// Traduções, notas e tempos das frases da variante `position` (0 é a primeira), na ordem delas.
export async function patchSentences(title: string, position: number, patches: SentencePatch[]) {
  await withDb(async (client, owner) => {
    const rows = await client.query(
      `select id from sentence where variant_id = ${variantOf(owner)} order by position`,
      [title, position],
    );
    for (const [index, row] of rows.rows.entries()) {
      const patch = patches[index];
      if (patch === undefined) continue;
      if (patch.translation !== undefined)
        // biome-ignore lint/performance/noAwaitInLoops: um cliente só: as consultas vão uma de cada vez
        await client.query('update sentence set translation = $1 where id = $2', [patch.translation, row.id]);
      if (patch.note !== undefined)
        await client.query('update sentence set note = $1 where id = $2', [patch.note, row.id]);
      if (patch.timing !== undefined) {
        const [start, end] = patch.timing ?? [null, null];
        await client.query('update sentence set start_ms = $1, end_ms = $2 where id = $3', [start, end, row.id]);
      }
    }
  });
}

export async function labelVariant(title: string, position: number, label: string) {
  await withDb((client, owner) =>
    client.query(`update text_variant set label = $3 where id = ${variantOf(owner)}`, [title, position, label]),
  );
}

// Nova variante na posição seguinte, com cópia das frases da primeira (sem tempos) e, se pedido, o mesmo áudio dela.
export async function addVariant(title: string, label: string, options: { sharedAudio?: boolean } = {}) {
  await withDb(async (client, owner) => {
    await client.query(
      `with src as (select id, audio_file_id from text_variant where text_id = ${textOf(owner)} and position = 0),
       created as (
         insert into text_variant (id, text_id, label, position, audio_file_id)
         select gen_random_uuid(), ${textOf(owner)}, $2,
           (select coalesce(max(position), 0) + 1 from text_variant where text_id = ${textOf(owner)}),
           case when $3 then src.audio_file_id end
         from src returning id)
       insert into sentence (id, variant_id, position, original, ends_paragraph, translation, note)
       select gen_random_uuid(), created.id, s.position, s.original, s.ends_paragraph, s.translation, s.note
       from created, sentence s where s.variant_id = (select id from src)`,
      [title, label, options.sharedAudio === true],
    );
  });
}

export async function removeVariant(title: string, position: number) {
  await withDb((client, owner) =>
    client.query(`delete from text_variant where id = ${variantOf(owner)}`, [title, position]),
  );
}

export async function removeSentences(title: string, position: number) {
  await withDb((client, owner) =>
    client.query(`delete from sentence where variant_id = ${variantOf(owner)}`, [title, position]),
  );
}

export async function variantIds(title: string): Promise<string[]> {
  return withDb(async (client, owner) => {
    const rows = await client.query(`select id from text_variant where text_id = ${textOf(owner)} order by position`, [
      title,
    ]);
    return rows.rows.map((row) => row.id as string);
  });
}

// Envia o áudio de exemplo à variante aberta pelo passo 3 e espera a confirmação.
export async function uploadAudio(page: Page, textId: string, audio: typeof MP3 | AudioFixture = MP3) {
  await page.goto(`/textos/${textId}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(audio);
  await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-1.mp3');
}

export type MadeText = { id: string; title: string };

// Texto da conta do e2e com `sentences` frases ("Um." …), traduzidas, com o áudio enviado e as marcas de `timings`.
export async function makeText(
  page: Page,
  title: string,
  options: {
    sentences?: number;
    audio?: boolean | AudioFixture;
    timings?: ([number, number] | null)[];
    tag?: string;
  } = {},
): Promise<MadeText> {
  const count = options.sentences ?? 3;
  const body = Array.from({ length: count }, (_, index) => `Frase ${index + 1}.`).join(' ');
  const id = await createText(page, title, { body, ...(options.tag === undefined ? {} : { tag: options.tag }) });
  if (options.audio === true) await uploadAudio(page, id);
  else if (options.audio) await uploadAudio(page, id, options.audio);
  await patchSentences(
    title,
    0,
    Array.from({ length: count }, (_, index) => ({
      translation: `Tradução ${index + 1}.`,
      timing: options.timings?.[index] ?? null,
    })),
  );
  return { id, title };
}

// Axe nos dois temas e nas duas larguras, e sem rolagem horizontal no celular, no que está na tela agora. O tema é a classe
// `dark` do <html> (o que o app aplica a partir do cookie): trocá-la mantém o estado da tela.
export async function checkAxeAndScroll(page: Page, label: string) {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1280, 390] as const) {
      const where = `${label} (${theme}, ${width})`;
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, medido combinação por combinação
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      expect(await axeViolations(page), where).toEqual([]);
      if (width === 390) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${where}: rolagem horizontal`).toBeLessThanOrEqual(0);
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

// "Adicionar todas" no Detalhe aberto, até os cards estarem no banco (dois por frase) e a resposta ter chegado à tela. O
// resumo da linha não serve de sinal: antes de adicionar ele diz "0 de 3 frases", que já contém "3 frases".
export async function addAllCards(page: Page, sentences: number) {
  const count = async () => (await readCardRows()).length;
  const before = await count();
  const button = page.getByRole('button', { name: 'Adicionar todas' });
  await button.click();
  await expect.poll(count).toBe(before + sentences * 2);
  await expect(button).toHaveCount(0);
}

export const detailUrl = (id: string, variante?: string) =>
  `/textos/${id}${variante === undefined ? '' : `?variante=${variante}`}`;

// Controles do conteúdo da tela (`main`, sem a casca do app) que se tocam com menos de 44 px (largura ou altura); o chamador
// põe a janela no tamanho do celular. Link no meio de um texto fica de fora: o alvo é a própria linha.
export async function smallTouchTargets(page: Page): Promise<string[]> {
  await animationsSettled(page);
  return page.evaluate(() => {
    const small: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>(
      'main a[href], main button, main [role="button"], [role="menuitem"]',
    )) {
      if (node.tagName === 'A' && node.closest('p, li, blockquote') !== null) continue;
      // Palavra da leitura com cores (spec 2.2, D21): como o link, é alvo dentro do texto corrido.
      if (node.hasAttribute('data-word')) continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.width < 43.5 || box.height < 43.5)
        small.push(
          `${node.textContent?.trim().slice(0, 30) || node.getAttribute('aria-label')}: ${box.width}x${box.height}`,
        );
    }
    return small;
  });
}

// A volta ao Detalhe terminou. O título sozinho não prova: as telas de modo e o editor nos passos 2 e 3 têm o mesmo `h1`,
// e a URL muda antes de a tela trocar. Por isso espera também sumir o que só existe nelas: o "Voltar ao texto" dos modos e
// o botão do rodapé do editor ("Concluir" ou "Próximo: …").
export async function expectDetail(page: Page, title: string) {
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/textos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('link', { name: 'Voltar ao texto' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Concluir|Próximo: .+)$/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
}

// ID da frase de posição `position` (0 é a primeira) da primeira variante, para conferir de qual frase saiu o card.
export async function sentenceId(title: string, position: number): Promise<string> {
  return withDb(async (client, owner) => {
    const rows = await client.query(
      `select id from sentence where variant_id = ${variantOf(owner)} and position = $3`,
      [title, 0, position],
    );
    return rows.rows[0]?.id as string;
  });
}

// A frase de posição `at` (a primeira é 0) passa da primeira variante para a segunda, no mesmo lugar e com o mesmo ID; a
// cópia que estava ali sai.
export async function moveSentenceToSecondVariant(title: string, at: number) {
  await withDb(async (client, owner) => {
    await client.query(`delete from sentence where position = $3 and variant_id = ${variantOf(owner)}`, [title, 1, at]);
    await client.query(
      `update sentence set variant_id = ${variantOf(owner)}
       where position = $3 and variant_id = (select id from text_variant where position = 0 and text_id = ${textOf(owner)})`,
      [title, 1, at],
    );
  });
}
