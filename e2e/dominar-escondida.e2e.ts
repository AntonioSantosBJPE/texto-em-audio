import { login } from './support/auth';
import { countListens, resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, counter, dominateUrl, expectReady, playBtn, repeatStatus } from './support/practice';
import { CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

test.describe('C-13: aba escondida', () => {
  test('sem nenhum quadro de animação a vez segue, conta, e a próxima recomeça sozinha', async ({ page }) => {
    // O Chromium sem janela nunca esconde a aba de verdade; o que a esconde tira é o laço de quadros. Aqui nenhum
    // quadro é entregue depois que a página "esconde" (como na tela bloqueada): quem mede a vez é o elemento de áudio.
    await page.addInitScript(() => {
      const w = window as unknown as { __hidden: boolean };
      w.__hidden = false;
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        if (!w.__hidden) return original(callback);
        return 0;
      };
    });
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Dominar escondido', CLIPS);
    await setPhase('Dominar escondido', 'mastering');
    await page.goto(dominateUrl(id, 'repetir=3'));
    await expectReady(page);
    await page.keyboard.press('+');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    // Esconde a página como o navegador faz ao bloquear a tela: a propriedade e o evento.
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = true;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await audioState(page)).paused, { timeout: 2_000 }).toBe(false);
    // A primeira vez conta no banco e a segunda já está tocando, tudo sem a página à vista.
    await expect.poll(() => countListens('Dominar escondido'), { timeout: 20_000 }).toBe(1);
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    await expect(repeatStatus(page)).toHaveText('vez 2 de 3');
  });
});
