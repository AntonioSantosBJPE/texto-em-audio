import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '@/domain/settings';
import { deviceTimezone } from '@/domain/timezones';
import { axeViolations } from '@/shared/lib/test/axe';
import { settingsQueryOptions } from './queries';

// Borda: a rede (server functions).
// Borda: o fuso que o navegador diz ter (o do aparelho).
vi.mock('@/domain/timezones', async (original) => ({
  ...(await original<typeof import('@/domain/timezones')>()),
  deviceTimezone: vi.fn(() => null),
}));
vi.mock('./settings.server', () => ({ getSettings: vi.fn(), updateSettings: vi.fn() }));
const { getSettings, updateSettings } = await import('./settings.server');
const { SettingsPage } = await import('./settings-page');

const update = vi.mocked(updateSettings);
type SaveSettingsResult = Awaited<ReturnType<typeof updateSettings>>;
const read = vi.mocked(getSettings);

// Envio controlado: cada chamada fica aberta até o teste responder.
type Call = {
  patch: Partial<Settings>;
  ok: () => void;
  // Responde `saved` com o que o servidor diz que vale, diferente do pedido.
  saved: (settings: Settings) => void;
  fail: () => void;
  conflict: () => void;
};
let calls: Call[];
let server: Settings;

function stubUpdate() {
  update.mockImplementation(
    ({ data }) =>
      new Promise<SaveSettingsResult>((resolve, reject) => {
        calls.push({
          patch: data as Partial<Settings>,
          ok: () => {
            server = { ...server, ...(data as Partial<Settings>) };
            resolve({ status: 'saved', settings: server });
          },
          saved: (settings) => {
            server = settings;
            resolve({ status: 'saved', settings });
          },
          fail: () => reject(new Error('rede')),
          conflict: () => resolve({ status: 'languages-conflict' }),
        });
      }),
  );
}

const signOut = vi.fn<() => Promise<void>>();
let queryClient: QueryClient;

function renderPage(initial: Settings = DEFAULT_SETTINGS) {
  server = initial;
  queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } } });
  queryClient.setQueryData(settingsQueryOptions().queryKey, initial);
  read.mockImplementation(async () => server);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SettingsPage email="eu@exemplo.com" initialTheme="system" onSignOut={signOut} />
    </QueryClientProvider>,
  );
  return view;
}

const user = () => userEvent.setup({ delay: null });
const status = () => screen.getByRole('status');
const stepper = (label: string, name: 'Mais' | 'Menos') =>
  within(screen.getByRole('group', { name: label })).getByRole('button', { name });
// O axe usa timers: com o relógio falso ele trava.
async function axe(container: Element) {
  vi.useRealTimers();
  try {
    return await axeViolations(container);
  } finally {
    vi.useFakeTimers();
  }
}
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  // O Testing Library só avança relógio falso quando acha um `jest` global (senão `userEvent` trava esperando timers).
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
  calls = [];
  stubUpdate();
  signOut.mockReset();
  signOut.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  document.documentElement.className = '';
});

describe('salvamento automático (C-05)', () => {
  it('vários cliques em menos de 500 ms geram um envio com o valor final, e a tela já mostra o valor', async () => {
    const u = user();
    renderPage();
    const more = stepper('Meta diária', 'Mais');
    await u.click(more);
    await u.click(more);
    await u.click(more);
    expect(screen.getByText('35 min')).toBeTruthy();
    await advance(499);
    expect(calls).toHaveLength(0);
    await advance(1);
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 35 }]);
  });

  it('mudança durante um envio sai no seguinte, e o último valor vence', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    expect(calls).toHaveLength(1);

    await u.click(stepper('Meta diária', 'Mais'));
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(600);
    expect(calls).toHaveLength(1);

    await act(async () => calls[0]?.ok());
    await advance(0);
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 25 }, { dailyGoalMinutes: 35 }]);
    await act(async () => calls[1]?.ok());
    expect(screen.getByText('35 min')).toBeTruthy();
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual({
      ...DEFAULT_SETTINGS,
      dailyGoalMinutes: 35,
    });
  });

  it('um refetch do Query não sobrescreve o valor ainda pendente', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await act(() => queryClient.refetchQueries({ queryKey: settingsQueryOptions().queryKey }));
    expect(read).toHaveBeenCalled();
    expect(screen.getByText('25 min')).toBeTruthy();
    await advance(500);
    await act(() => queryClient.refetchQueries({ queryKey: settingsQueryOptions().queryKey }));
    expect(screen.getByText('25 min')).toBeTruthy(); // ainda em envio
  });

  it('escolher o idioma dos textos envia o par, com a tradução como está na tela', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('combobox', { name: 'Idioma dos textos' }));
    await u.click(await screen.findByRole('option', { name: 'Espanhol' }));
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([
      { defaultTextLanguage: 'es', defaultTranslationLanguage: 'pt-BR' },
    ]);
  });

  it('escolher o idioma da tradução envia o par, com o idioma dos textos como está na tela', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('combobox', { name: 'Idioma da tradução' }));
    await u.click(await screen.findByRole('option', { name: 'Francês' }));
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ defaultTextLanguage: 'en', defaultTranslationLanguage: 'fr' }]);
  });
});

describe('Desconto do toque (C-20)', () => {
  it('mostra 150 ms, tem o texto do protótipo e vai de 25 em 25 sozinho, sem tocar na meta', async () => {
    const u = user();
    renderPage();
    expect(within(screen.getByRole('group', { name: 'Desconto do toque' })).getByText('150 ms')).toBeTruthy();
    expect(screen.getByText('Quanto cada marca volta, para compensar o atraso do toque.')).toBeTruthy();
    await u.click(stepper('Desconto do toque', 'Mais'));
    await u.click(stepper('Desconto do toque', 'Mais'));
    expect(screen.getByText('200 ms')).toBeTruthy();
    expect(screen.getByText('20 min')).toBeTruthy();
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ markOffsetMs: 200 }]);
    await act(async () => calls[0]?.ok());
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual({
      ...DEFAULT_SETTINGS,
      markOffsetMs: 200,
    });
  });

  it('Menos desliga em 0 e Mais em 500', () => {
    renderPage({ ...DEFAULT_SETTINGS, markOffsetMs: 0 });
    expect(stepper('Desconto do toque', 'Menos').getAttribute('aria-disabled')).toBe('true');
    expect(stepper('Desconto do toque', 'Mais').getAttribute('aria-disabled')).toBe('false');
    cleanup();
    renderPage({ ...DEFAULT_SETTINGS, markOffsetMs: 500 });
    expect(stepper('Desconto do toque', 'Mais').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Velocidade padrão (C-16)', () => {
  const rates = () => within(screen.getByRole('group', { name: 'Velocidade padrão' }));
  const pressed = () =>
    rates()
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map((button) => button.textContent);

  it('mostra as cinco, a 1× marcada, e o texto do protótipo', () => {
    renderPage();
    expect(
      rates()
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['0,5×', '0,75×', '0,9×', '1×', '1,25×']);
    expect(pressed()).toEqual(['1×']);
    expect(
      screen.getByText('Com que velocidade o Praticar e o Ouvir começam. Mudar no Praticar não muda aqui.'),
    ).toBeTruthy();
  });

  it('salva sozinha só o campo da velocidade, e a tela já mostra a nova', async () => {
    const u = user();
    renderPage();
    await u.click(rates().getByRole('button', { name: '0,75×' }));
    expect(pressed()).toEqual(['0,75×']);
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ defaultPlaybackRate: 0.75 }]);
    await act(async () => calls[0]?.ok());
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual({
      ...DEFAULT_SETTINGS,
      defaultPlaybackRate: 0.75,
    });
    expect(status().textContent).toContain('Salvo');
  });

  it('clicar na que já está escolhida não a desmarca nem envia nada', async () => {
    const u = user();
    renderPage({ ...DEFAULT_SETTINGS, defaultPlaybackRate: 1.25 });
    await u.click(rates().getByRole('button', { name: '1,25×' }));
    await advance(500);
    expect(pressed()).toEqual(['1,25×']);
    expect(calls).toEqual([]);
  });

  it('um refetch não desfaz a escolha ainda pendente', async () => {
    const u = user();
    renderPage();
    await u.click(rates().getByRole('button', { name: '0,5×' }));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: settingsQueryOptions().queryKey });
    });
    expect(pressed()).toEqual(['0,5×']);
  });
});

describe('Fuso horário (C-06)', () => {
  const trigger = () => screen.getByRole('combobox', { name: 'Fuso horário' });

  it('mostra Recife (UTC−3) por padrão, com o texto de apoio do protótipo', () => {
    renderPage();
    expect(trigger().textContent).toContain('Recife (UTC−3)');
    expect(screen.getByText('Em que dia conta o seu estudo.')).toBeTruthy();
  });

  it('abre com os quatro fusos do leste para o oeste e a escolhida marcada, sem atalho se o aparelho não é da lista', async () => {
    const u = user();
    renderPage();
    await u.click(trigger());
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent?.replace(/\s+/g, ' '))).toEqual([
      'Fernando de NoronhaUTC−2',
      'RecifeUTC−3',
      'ManausUTC−4',
      'Rio BrancoUTC−5',
    ]);
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
  });

  it('escolher uma cidade salva sozinho só o fuso, e a tela já mostra a nova', async () => {
    const u = user();
    renderPage();
    await u.click(trigger());
    await u.click(await screen.findByRole('option', { name: /Manaus/ }));
    expect(trigger().textContent).toContain('Manaus (UTC−4)');
    await advance(499);
    expect(calls).toHaveLength(0);
    await advance(1);
    expect(calls.map((call) => call.patch)).toEqual([{ timezone: 'America/Manaus' }]);
    await act(async () => calls[0]?.ok());
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual({
      ...DEFAULT_SETTINGS,
      timezone: 'America/Manaus',
    });
    expect(status().textContent).toContain('Salvo');
  });

  it('escolher a cidade já escolhida não envia nada', async () => {
    const u = user();
    renderPage();
    await u.click(trigger());
    await u.click(await screen.findByRole('option', { name: /Recife/ }));
    await advance(500);
    expect(calls).toEqual([]);
  });

  it('o do aparelho em outro fuso da lista vira o atalho no topo, e escolhê-lo salva esse fuso', async () => {
    vi.mocked(deviceTimezone).mockReturnValue('America/Manaus');
    const u = user();
    renderPage();
    await u.click(trigger());
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(5);
    expect(options[0]?.textContent).toContain('Usar o do aparelho: Manaus');
    await u.click(options[0] as HTMLElement);
    expect(trigger().textContent).toContain('Manaus (UTC−4)');
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ timezone: 'America/Manaus' }]);
  });

  it('o do aparelho igual ao escolhido não mostra o atalho', async () => {
    vi.mocked(deviceTimezone).mockReturnValue('America/Recife');
    const u = user();
    renderPage();
    await u.click(trigger());
    expect(await screen.findAllByRole('option')).toHaveLength(4);
    expect(screen.queryByText(/Usar o do aparelho/)).toBeNull();
  });

  it('o fuso salvo vem do servidor', () => {
    renderPage({ ...DEFAULT_SETTINGS, timezone: 'America/Rio_Branco' });
    expect(trigger().textContent).toContain('Rio Branco (UTC−5)');
  });

  it('falha ao salvar mostra o aviso, mantém a cidade e "Tentar de novo" reenvia', async () => {
    const u = user();
    renderPage();
    await u.click(trigger());
    await u.click(await screen.findByRole('option', { name: /Noronha/ }));
    await advance(500);
    await act(async () => calls[0]?.fail());
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível salvar');
    expect(trigger().textContent).toContain('Fernando de Noronha (UTC−2)');
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(calls.map((call) => call.patch)).toEqual([{ timezone: 'America/Noronha' }, { timezone: 'America/Noronha' }]);
  });

  it('axe: sem violações com a página fechada e com a lista aberta com o atalho', async () => {
    vi.mocked(deviceTimezone).mockReturnValue('America/Manaus');
    const u = user();
    const { container } = renderPage();
    expect(await axe(container)).toEqual([]);
    await u.click(trigger());
    const listbox = await screen.findByRole('listbox');
    // Só a lista: com ela aberta o resto da página fica oculto ao leitor de tela (o happy-dom não conhece `inert`).
    expect(await axe(listbox.parentElement ?? listbox)).toEqual([]);
  });
});

describe('aviso (C-06)', () => {
  it('nada ao abrir', () => {
    renderPage();
    expect(status().textContent).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('salvo aparece depois da confirmação e some em 3 s; não aparece antes', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    expect(status().textContent).toBe('');
    await act(async () => calls[0]?.ok());
    expect(within(status()).getByText('Salvo')).toBeTruthy();
    expect(within(status()).getByText('Alterações salvas')).toBeTruthy();
    await advance(2999);
    expect(status().textContent).not.toBe('');
    await advance(1);
    expect(status().textContent).toBe('');
  });

  it('uma nova mudança esconde o aviso até o próximo envio ser confirmado', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    await act(async () => calls[0]?.ok());
    expect(status().textContent).not.toBe('');
    await u.click(stepper('Meta diária', 'Mais'));
    expect(status().textContent).toBe('');
  });

  it('falha mantém o valor, mostra o alerta e "Tentar de novo" salva', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    await act(async () => calls[0]?.fail());
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível salvar');
    expect(screen.getByText('25 min')).toBeTruthy();
    expect(status().textContent).toBe('');

    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 25 }, { dailyGoalMinutes: 25 }]);
    await act(async () => calls[1]?.ok());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(status().textContent).not.toBe('');
  });

  it('idiomas iguais recusados pelo servidor: mesma falha, valor mantido e "Tentar de novo"', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    await act(async () => calls[0]?.conflict());
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível salvar');
    expect(screen.getByText('25 min')).toBeTruthy();
    expect(status().textContent).toBe('');
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 25 }, { dailyGoalMinutes: 25 }]);
  });

  it('uma nova mudança depois da falha reenvia tudo, com o valor novo', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    await act(async () => calls[0]?.fail());
    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    expect(calls[1]?.patch).toEqual({ dailyGoalMinutes: 30 });
    await act(async () => calls[1]?.ok());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('C-08: foco depois de "Tentar de novo"', () => {
  it('vai ao primeiro controle habilitado da linha que falhou, com o axe limpo', async () => {
    const u = user();
    const { container } = renderPage({ ...DEFAULT_SETTINGS, dailyGoalMinutes: 10 });
    await u.click(stepper('Meta diária', 'Menos'));
    await advance(500);
    await act(async () => calls[0]?.fail());
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    // "Menos" está no limite: o vizinho habilitado é "Mais".
    expect(document.activeElement).toBe(stepper('Meta diária', 'Mais'));
    await act(async () => calls[1]?.ok());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(stepper('Meta diária', 'Mais'));
    expect(await axe(container)).toEqual([]);
  });

  it('num seletor, vai ao próprio seletor', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('combobox', { name: 'Fuso horário' }));
    await u.click(await screen.findByRole('option', { name: /^Manaus/ }));
    await advance(500);
    await act(async () => calls[0]?.fail());
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Fuso horário' }));
  });
});

const toggle = (name: 'Escuta' | 'Leitura') => screen.getByRole('switch', { name });
const checked = (name: 'Escuta' | 'Leitura') => toggle(name).getAttribute('aria-checked');
const LOCKED = 'Pelo menos um tipo precisa ficar ligado.';

describe('seção Cards (2.1c C-03)', () => {
  it.each([
    ['Novos por dia', 'Mais', '25', { newCardsPerDay: 25 }],
    ['Novos por dia', 'Menos', '15', { newCardsPerDay: 15 }],
    ['Revisões por dia', 'Mais', '225', { reviewsPerDay: 225 }],
    ['Revisões por dia', 'Menos', '175', { reviewsPerDay: 175 }],
  ] as const)('%s, %s: mostra %s e envia só esse campo', async (label, button, shown, patch) => {
    const u = user();
    renderPage();
    await u.click(stepper(label, button));
    expect(within(screen.getByRole('group', { name: label })).getByText(shown)).toBeTruthy();
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([patch]);
    await act(async () => calls[0]?.ok());
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual({ ...DEFAULT_SETTINGS, ...patch });
  });

  it.each([
    ['Novos por dia', { newCardsPerDay: 0 }, 'Menos'],
    ['Novos por dia', { newCardsPerDay: 100 }, 'Mais'],
    ['Revisões por dia', { reviewsPerDay: 25 }, 'Menos'],
    ['Revisões por dia', { reviewsPerDay: 1000 }, 'Mais'],
  ] as const)('%s em %o: o botão %s não passa da faixa', async (label, initial, button) => {
    const u = user();
    renderPage({ ...DEFAULT_SETTINGS, ...initial });
    expect(stepper(label, button).getAttribute('aria-disabled')).toBe('true');
    expect(stepper(label, button === 'Mais' ? 'Menos' : 'Mais').getAttribute('aria-disabled')).toBe('false');
    await u.click(stepper(label, button));
    await advance(500);
    expect(calls).toEqual([]);
  });

  it('Novos na sessão começa em Misturados e salva "No fim"; clicar no escolhido não envia', async () => {
    const u = user();
    renderPage();
    const group = () => within(screen.getByRole('group', { name: 'Novos na sessão' }));
    const button = (name: string) => group().getByRole('button', { name });
    expect(button('Misturados').getAttribute('aria-pressed')).toBe('true');
    await u.click(button('Misturados'));
    await advance(500);
    expect(calls).toEqual([]);
    await u.click(button('No fim'));
    expect(button('No fim').getAttribute('aria-pressed')).toBe('true');
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ newCardOrder: 'last' }]);
  });

  it.each([
    ['Escuta', 'Leitura', 'listeningCards'],
    ['Leitura', 'Escuta', 'readingCards'],
  ] as const)('desligar %s envia só o campo dele e trava %s, que segue focável', async (off, last, field) => {
    const u = user();
    renderPage();
    expect(screen.queryByText(LOCKED)).toBeNull();
    await u.click(toggle(off));
    expect(checked(off)).toBe('false');
    expect(toggle(last).getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(toggle(last).getAttribute('aria-describedby') ?? '')?.textContent).toBe(LOCKED);
    expect(toggle(off).getAttribute('aria-disabled')).toBe('false');

    toggle(last).focus();
    expect(document.activeElement).toBe(toggle(last));
    await u.keyboard(' ');
    await u.keyboard('{Enter}');
    await u.click(toggle(last));
    expect(checked(last)).toBe('true');
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ [field]: false }]);
  });

  it('religar o outro tipo destrava, pelo teclado', async () => {
    const u = user();
    renderPage({ ...DEFAULT_SETTINGS, listeningCards: false });
    toggle('Escuta').focus();
    await u.keyboard(' ');
    expect(checked('Escuta')).toBe('true');
    expect(toggle('Leitura').getAttribute('aria-disabled')).toBe('false');
    expect(screen.queryByText(LOCKED)).toBeNull();
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([{ listeningCards: true }]);
  });

  it('outra aba desligou o outro: o servidor devolve o tipo ligado e a tela mostra, travado', async () => {
    const u = user();
    renderPage();
    await u.click(toggle('Escuta'));
    await advance(500);
    // O servidor ignora o desligamento e responde com o que vale.
    await act(async () => calls[0]?.saved({ ...DEFAULT_SETTINGS, readingCards: false }));
    expect(checked('Escuta')).toBe('true');
    expect(checked('Leitura')).toBe('false');
    expect(toggle('Escuta').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText(LOCKED)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('falha ao salvar mantém o valor, avisa, e "Tentar de novo" reenvia com o foco no tipo', async () => {
    const u = user();
    const { container } = renderPage();
    await u.click(toggle('Leitura'));
    await advance(500);
    await act(async () => calls[0]?.fail());
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível salvar');
    expect(checked('Leitura')).toBe('false');
    expect(await axe(container)).toEqual([]);
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(document.activeElement).toBe(toggle('Leitura'));
    expect(calls.map((call) => call.patch)).toEqual([{ readingCards: false }, { readingCards: false }]);
  });
});

describe('saída', () => {
  it('Sair envia o pendente, espera a resposta e só então encerra a sessão', async () => {
    const u = user();
    const order: string[] = [];
    signOut.mockImplementation(async () => {
      order.push('signOut');
    });
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    await u.click(screen.getByRole('button', { name: 'Sair' }));
    expect(calls).toHaveLength(1); // sem esperar os 500 ms
    expect(signOut).not.toHaveBeenCalled(); // espera o envio
    await act(async () => {
      order.push('envio confirmado');
      calls[0]?.ok();
    });
    await advance(0);
    expect(order).toEqual(['envio confirmado', 'signOut']);
  });

  it('esconder a aba envia na hora o que estiver pendente', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    expect(calls).toHaveLength(0);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 25 }]);
  });

  it('pagehide envia na hora', async () => {
    const u = user();
    renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(calls).toHaveLength(1);
  });

  it('sair da tela (desmontar) envia na hora', async () => {
    const u = user();
    const view = renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    view.unmount();
    expect(calls.map((call) => call.patch)).toEqual([{ dailyGoalMinutes: 25 }]);
  });

  it('se o envio de quem saiu falha, o cache continua com o valor do servidor', async () => {
    const u = user();
    const view = renderPage();
    await u.click(stepper('Meta diária', 'Mais'));
    view.unmount();
    await act(async () => calls[0]?.fail());
    expect(queryClient.getQueryData(settingsQueryOptions().queryKey)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('tema', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  it('aplica na hora (classe e cookie), mostra o aviso e não chama o servidor', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('button', { name: 'Escuro' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.cookie).toContain('theme=dark');
    expect(screen.getByRole('button', { name: 'Escuro' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Sistema' }).getAttribute('aria-pressed')).toBe('false');
    expect(status().textContent).not.toBe('');
    await advance(3000);
    expect(status().textContent).toBe('');
    await u.click(screen.getByRole('button', { name: 'Claro' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe('limites e idiomas (C-10)', () => {
  it('Menos desabilita em 5 e Mais em 180', () => {
    renderPage({ ...DEFAULT_SETTINGS, dailyGoalMinutes: 5 });
    expect(stepper('Meta diária', 'Menos').getAttribute('aria-disabled')).toBe('true');
    cleanup();
    renderPage({ ...DEFAULT_SETTINGS, dailyGoalMinutes: 180 });
    expect(stepper('Meta diária', 'Mais').getAttribute('aria-disabled')).toBe('true');
    expect(stepper('Meta diária', 'Menos').getAttribute('aria-disabled')).toBe('false');
  });

  it('texto: a opção do idioma da tradução fica desabilitada', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('combobox', { name: 'Idioma dos textos' }));
    expect((await screen.findByRole('option', { name: 'Português' })).hasAttribute('data-disabled')).toBe(true);
    expect(screen.getByRole('option', { name: 'Inglês' }).hasAttribute('data-disabled')).toBe(false);
  });

  it('tradução: a opção do idioma dos textos fica desabilitada', async () => {
    const u = user();
    renderPage();
    await u.click(screen.getByRole('combobox', { name: 'Idioma da tradução' }));
    expect((await screen.findByRole('option', { name: 'Inglês' })).hasAttribute('data-disabled')).toBe(true);
    expect(screen.getByRole('option', { name: 'Português' }).hasAttribute('data-disabled')).toBe(false);
  });

  it('o Select funciona por teclado', async () => {
    const u = user();
    renderPage();
    screen.getByRole('combobox', { name: 'Idioma dos textos' }).focus();
    await u.keyboard('{ArrowDown}');
    await screen.findByRole('listbox');
    await advance(100); // o foco vai para a opção marcada depois de um quadro
    await u.keyboard('{ArrowDown}');
    await advance(100);
    await u.keyboard('{Enter}');
    await advance(500);
    expect(calls.map((call) => call.patch)).toEqual([
      { defaultTextLanguage: 'es', defaultTranslationLanguage: 'pt-BR' },
    ]);
  });

  it('abrir o Select não injeta <style> (o CSP do build só aceita estilos do próprio app)', async () => {
    const u = user();
    renderPage();
    const before = document.querySelectorAll('style').length;
    await u.click(screen.getByRole('combobox', { name: 'Idioma dos textos' }));
    await screen.findByRole('listbox');
    expect(document.querySelectorAll('style').length).toBe(before);
  });

  it('axe sem violações no claro e no escuro, com o Select aberto e com o alerta de falha', async () => {
    const u = user();
    const { container } = renderPage();
    expect(await axe(container)).toEqual([]);
    document.documentElement.classList.add('dark');
    expect(await axe(container)).toEqual([]);

    await u.click(stepper('Meta diária', 'Mais'));
    await advance(500);
    await act(async () => calls[0]?.fail());
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(await axe(container)).toEqual([]);

    await u.click(screen.getByRole('combobox', { name: 'Idioma dos textos' }));
    // Só a lista: com ela aberta o resto da página fica oculto ao leitor de tela (o happy-dom não conhece `inert`).
    const listbox = await screen.findByRole('listbox');
    expect(await axe(listbox.parentElement ?? listbox)).toEqual([]);
  });
});
