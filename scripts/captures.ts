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
  // Passos depois de abrir a página, em ordem: `+Nome` clica no botão, `+/Nome` no link (navegação sem recarregar, para o
  // player seguir tocando) e `+~sem-audio` impede o navegador de baixar o áudio (estado de falha).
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

async function runStep(page: Page, step: string) {
  if (step === '~sem-audio') {
    await page.route(
      (url) => url.origin !== E2E_ORIGIN && url.pathname.includes('/audio/'),
      (route) => route.abort(),
    );
    return;
  }
  const link = step.startsWith('/');
  const name = link ? step.slice(1) : step;
  await page
    .getByRole(link ? 'link' : 'button', { name, exact: true })
    .first()
    .click();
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
        await context.addInitScript(() => localStorage.removeItem('tea.player.v1'));
        for (const target of targets) {
          // biome-ignore lint/performance/noAwaitInLoops: capturas em sequência
          const page = await context.newPage();
          await page.goto(target.route ? `${E2E_ORIGIN}${target.location}` : target.location);
          await page.evaluate(() => document.fonts.ready);
          if (target.click !== undefined) {
            await page.getByRole('button', { name: target.click }).first().click();
            await page.getByRole('menu').waitFor();
          }
          for (const step of target.steps ?? []) {
            // biome-ignore lint/performance/noAwaitInLoops: os passos são em ordem
            await runStep(page, step);
          }
          const file = join(outDir, `${target.name}-${viewport.width}-${theme}.png`);
          if (target.selector === undefined) await page.screenshot({ path: file, fullPage: true });
          else await page.locator(target.selector).first().screenshot({ path: file });
          files.push(file);
          await page.close();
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
