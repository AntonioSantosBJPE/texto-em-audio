import { longMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts, setTimings } from './support/db';
import { expect, test } from './support/fixtures';
import { enterMarking, mainButton, savedCount, waitAudio } from './support/marking';
import { createText } from './support/texts';

const FRASES = 200;
const PRESET = 100;
// O áudio longo é o de 8 cópias do exemplo: o servidor lê dele 64,3 s (o player diz 71,2), e as marcas têm de caber nisso.
const PRESET_STEP_MS = 210;
const STEP_MS = 300;

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Mede, no Chromium e sem carga artificial, o que a pessoa sentiria marcando com 200 frases na tela: tarefas longas (> 50 ms),
// quadros longos e a duração de cada toque do teclado até o próximo desenho.
test('C-22: marcar tocando com 200 frases não engasga', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  const body = Array.from({ length: FRASES }, (_, index) => `Frase ${index + 1}.`).join(' ');
  const id = await createText(page, 'Duzentas', { body });
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(longMp3('longo.mp3', 8));
  await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('longo.mp3', { timeout: 60_000 });
  // As primeiras cem já marcadas, a 0,21 s cada: a lista tem as 200 linhas e o buraco começa na frase 101.
  await setTimings(
    'Duzentas',
    Array.from({ length: PRESET }, (_, index): [number, number] => [
      index * PRESET_STEP_MS,
      (index + 1) * PRESET_STEP_MS,
    ]),
  );
  await page.reload();
  await enterMarking(page, `Continuar da frase ${PRESET + 1}`);
  await page.getByRole('button', { name: '1×' }).click();

  await page.evaluate(() => {
    const stats = {
      longTasks: [] as number[],
      frames: [] as { duration: number; blocking: number }[],
      maxFrameGap: 0,
      events: [] as number[],
    };
    (window as unknown as { __perf: typeof stats }).__perf = stats;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stats.longTasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        stats.frames.push({
          duration: entry.duration,
          blocking: (entry as unknown as { blockingDuration: number }).blockingDuration,
        });
      }
    }).observe({ type: 'long-animation-frame', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (entry.name === 'keydown') stats.events.push(entry.duration);
    }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
    let last = performance.now();
    const tick = (now: number) => {
      stats.maxFrameGap = Math.max(stats.maxFrameGap, now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.keyboard.press('Space'); // começa
  await waitAudio(page, (PRESET * PRESET_STEP_MS) / 1000 + 0.4);
  for (let mark = 0; mark < FRASES - PRESET; mark++) {
    // O ritmo de quem marca: uma frase a cada STEP_MS, não uma espera por estado.
    // biome-ignore lint/performance/noAwaitInLoops: cada marca segue o áudio, uma por vez
    await page.waitForTimeout(STEP_MS + 30);
    await page.keyboard.press('Space');
  }
  const stats = await page.evaluate(
    () =>
      (
        window as unknown as {
          __perf: {
            longTasks: number[];
            frames: { duration: number; blocking: number }[];
            maxFrameGap: number;
            events: number[];
          };
        }
      ).__perf,
  );
  const max = (values: number[]) => Math.round(Math.max(0, ...values));
  // biome-ignore lint/suspicious/noConsole: a medição vai para o tasks.md
  console.log(
    `200 frases: tarefas > 50 ms: ${stats.longTasks.length} (maior ${max(stats.longTasks)} ms); quadros longos: ${stats.frames.length} (maior ${max(stats.frames.map((frame) => frame.duration))} ms, bloqueio ${max(stats.frames.map((frame) => frame.blocking))} ms); maior intervalo entre quadros ${Math.round(stats.maxFrameGap)} ms; toques acima de 16 ms: ${stats.events.length} (maior ${max(stats.events)} ms)`,
  );
  expect(stats.longTasks.length, 'tarefas acima de 50 ms').toBeLessThanOrEqual(2);
  expect(max(stats.longTasks)).toBeLessThan(150);

  await expect(mainButton(page)).toHaveText('Salvar marcações');
  await savedCount(page, FRASES, FRASES);
});
