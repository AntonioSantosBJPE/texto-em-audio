import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextSummary } from '@/domain/texts';
import type { TextVocabulary } from '@/domain/words/count';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { wordKeys } from '@/shared/lib/word-keys';
import { createWordDelivery } from '@/shared/words/word-delivery';
import { getWordQueue, resetWordQueue } from '@/shared/words/word-queue';

const server = vi.hoisted(() => ({
  saveText: vi.fn(),
  getText: vi.fn(),
  getNewTextData: vi.fn(),
  getTexts: vi.fn(),
  searchTexts: vi.fn(),
  archiveText: vi.fn(),
  unarchiveText: vi.fn(),
  deleteText: vi.fn(),
}));
const words = vi.hoisted(() => ({ getVocabularyByText: vi.fn(), applyWordOp: vi.fn() }));
vi.mock('@/features/texts/texts.server', () => server);
vi.mock('@/shared/words/words.server', () => words);
const { Route: ListRoute } = await import('./textos.index');

function summary(overrides: Partial<TextSummary> = {}): TextSummary {
  return {
    id: newId(),
    number: 1,
    title: 'Texto',
    phase: 'new',
    tags: [],
    sentenceCount: 14,
    incompleteReason: null,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    listens: 0,
    lastListenAt: null,
    lastStudiedAt: null,
    hasHistory: false,
    ...overrides,
  };
}

// Em Recentes: Rain, Sun, Snow, Mud. Por facilidade: Snow (92%), Rain (71%) e, sem número, Sun e Mud.
const rain = summary({ number: 3, title: 'Rain', createdAt: '2026-04-01T00:00:00.000Z' });
const sun = summary({ number: 2, title: 'Sun', createdAt: '2026-03-01T00:00:00.000Z' });
const snow = summary({ number: 21, title: 'Snow', listens: 1, createdAt: '2026-02-01T00:00:00.000Z' });
const mud = summary({
  number: 1,
  title: 'Mud',
  sentenceCount: 0,
  incompleteReason: 'sentences',
  createdAt: '2026-01-01T00:00:00.000Z',
});
const row = (text: TextSummary, known: number, fresh: number): TextVocabulary => ({
  textId: text.id,
  known,
  learning: 0,
  new: fresh,
});
const ROWS = [row(rain, 37, 15), row(snow, 12, 1)];
const RECENT = ['Rain', 'Sun', 'Snow', 'Mud'];
const EASIEST = ['Snow', 'Rain', 'Sun', 'Mud'];

const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });

async function renderRoute(url = '/textos', queryClient = newClient()) {
  const root = createRootRoute({ component: Outlet });
  const list = createRoute({
    ...(ListRoute.options as object),
    getParentRoute: () => root,
    path: '/textos',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      list,
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/vocabulario', component: () => <p>Triagem</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  } as never);
  await router.load();
  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

const titles = () => screen.queryAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent);
const cardOf = (title: string) =>
  screen
    .getAllByRole('listitem')
    .find((card) => within(card).getByRole('heading').textContent === title) as HTMLElement;
const notice = (text: RegExp) => screen.queryByText(text);
const CALCULATING = /Calculando a ordem/;
const FAILED = /Não foi possível calcular a ordem/;
const LOW = /A ordem ainda ajuda pouco/;
const retry = () => screen.getByRole('button', { name: 'Tentar de novo' });

async function chooseEasiest() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /^Ordenar:/ }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Mais fáceis primeiro' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  server.getTexts.mockImplementation(async () => [rain, sun, snow, mud]);
  words.getVocabularyByText.mockImplementation(async () => ROWS);
});
afterEach(() => {
  cleanup();
  resetWordQueue();
});

describe('C-03: o vocabulário no cartão', () => {
  it('a lista aparece com a leitura pendente e o número entra depois, na linha de frases e escutas', async () => {
    const read = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => read.promise);
    await renderRoute();

    await waitFor(() => expect(titles()).toEqual(RECENT));
    expect(cardOf('Rain').textContent).not.toContain('conhecidas');
    expect(cardOf('Rain').textContent).toContain('14 frases');

    await act(async () => read.resolve([row(rain, 37, 15), row(snow, 12, 1), row(sun, 4, 0)]));

    await waitFor(() => expect(cardOf('Rain').textContent).toContain('conhecidas'));
    expect(within(cardOf('Rain')).getByText('71% conhecidas · 15 novas').getAttribute('aria-hidden')).toBe('true');
    expect(within(cardOf('Rain')).getByText('71% das palavras conhecidas, 15 novas')).toBeTruthy();
    expect(within(cardOf('Snow')).getByText('92% conhecidas · 1 nova')).toBeTruthy();
    expect(within(cardOf('Sun')).getByText('100% conhecidas')).toBeTruthy();
    // Frases, escutas, vocabulário.
    expect(cardOf('Snow').textContent).toMatch(/14 frases.*1 escuta.*92% conhecidas/);
    // D3: sem palavra que conte, nada.
    expect(cardOf('Mud').textContent).not.toMatch(/conhecidas|%|—/);
    expect(titles()).toEqual(RECENT);
  });

  it('a falha nas outras ordens só deixa o cartão sem número, sem aviso', async () => {
    words.getVocabularyByText.mockRejectedValue(new Error('fora'));
    await renderRoute();
    await waitFor(() => expect(words.getVocabularyByText).toHaveBeenCalled());
    await act(async () => {});

    expect(titles()).toEqual(RECENT);
    expect(document.body.textContent).not.toContain('conhecidas');
    expect(notice(FAILED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });
});

describe('C-02 e C-04: a ordem "Mais fáceis primeiro"', () => {
  it('o menu a oferece depois de "Estudados recentemente", ordena, fica na URL e passa no axe', async () => {
    const { router, container } = await renderRoute();
    const user = userEvent.setup();
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('71%'));
    await user.click(screen.getByRole('button', { name: /^Ordenar:/ }));
    const options = (await screen.findAllByRole('menuitemradio')).map((item) => item.textContent);
    expect(options).toEqual(['Recentes', 'Estudados recentemente', 'Mais fáceis primeiro', 'Número', 'Título']);
    await user.click(screen.getByRole('menuitemradio', { name: 'Mais fáceis primeiro' }));

    await waitFor(() => expect(titles()).toEqual(EASIEST));
    expect(router.state.location.search).toEqual({ ordem: 'faceis' });
    expect(notice(LOW)).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('aberta direto espera a leitura e já entra ordenada', async () => {
    const read = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => read.promise);
    let entered = false;
    const entering = renderRoute('/textos?ordem=faceis').then((screenRendered) => {
      entered = true;
      return screenRendered;
    });
    await waitFor(() => expect(words.getVocabularyByText).toHaveBeenCalled());
    await act(async () => {});
    expect(entered).toBe(false);

    await act(async () => read.resolve(ROWS));
    await entering;

    await waitFor(() => expect(titles()).toEqual(EASIEST));
    expect(notice(CALCULATING)).toBeNull();
  });

  it('escolhida antes dos dados: fica em Recentes e só diz que calcula se a espera se percebe', async () => {
    const read = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => read.promise);
    await renderRoute();
    await waitFor(() => expect(titles()).toEqual(RECENT));
    await chooseEasiest();

    expect(notice(CALCULATING)).toBeNull();
    const waiting = await screen.findByText(CALCULATING);
    expect(waiting.closest('[role="status"]')).not.toBeNull();
    expect(titles()).toEqual(RECENT);

    await act(async () => read.resolve(ROWS));

    await waitFor(() => expect(titles()).toEqual(EASIEST));
    expect(notice(CALCULATING)).toBeNull();
  });

  it('aberta direto com falha: a página abre em Recentes com aviso, que fica durante a nova tentativa', async () => {
    words.getVocabularyByText.mockRejectedValue(new Error('fora'));
    await renderRoute('/textos?ordem=faceis');

    const failed = await screen.findByText(FAILED);
    expect(failed.closest('[role="status"]')).not.toBeNull();
    expect(titles()).toEqual(RECENT);
    expect(notice(LOW)).toBeNull();

    const again = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => again.promise);
    await userEvent.setup().click(retry());
    // Passa do atraso do "Calculando": o aviso com o botão não pode dar lugar a ele.
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(notice(FAILED)).not.toBeNull();
    expect(notice(CALCULATING)).toBeNull();
    expect(retry()).toBeTruthy();

    await act(async () => again.resolve(ROWS));

    await waitFor(() => expect(titles()).toEqual(EASIEST));
    expect(notice(FAILED)).toBeNull();
  });

  it('D6: busca, fase e tags seguem valendo com a ordem nova', async () => {
    const tagged = [rain, sun, snow, mud].map((text) =>
      text === sun || text === snow ? { ...text, tags: ['casa'] } : text,
    );
    server.getTexts.mockImplementation(async () => tagged);
    server.searchTexts.mockResolvedValue([rain.id, snow.id]);
    const { router } = await renderRoute('/textos?ordem=faceis&tags=casa');
    await waitFor(() => expect(titles()).toEqual(['Snow', 'Sun']));

    await act(() => router.navigate({ to: '/textos', search: { ordem: 'faceis', busca: 'x' } as never }));
    await waitFor(() => expect(titles()).toEqual(['Snow', 'Rain']));
  });

  it('pouca triagem: diz qual texto e leva à triagem dele; nas outras ordens não há aviso', async () => {
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 0, 5), row(snow, 1, 30)]);
    const { router } = await renderRoute('/textos?ordem=faceis');

    await screen.findByText(LOW);
    // Nenhum estudado: o primeiro da lista na tela que tem novas.
    const link = screen.getByRole('link', { name: 'Fazer a triagem do #021' });
    expect(link.getAttribute('href')).toBe(`/textos/${snow.id}/vocabulario`);

    await act(() => router.navigate({ to: '/textos', search: {} as never }));
    await waitFor(() => expect(notice(LOW)).toBeNull());
  });
});

// A entrega do aparelho com o envio solto pelo teste.
async function deliver() {
  const send = deferred<{ status: 'applied' }>();
  createWordDelivery(() => send.promise)(newId());
  await act(async () => {
    getWordQueue()?.add({
      id: newId(),
      at: new Date().toISOString(),
      source: 'words',
      language: 'en',
      kind: 'status',
      terms: ['cat'],
      status: 'known',
    });
  });
  return () => act(async () => send.resolve({ status: 'applied' }));
}

describe('avisos: região viva', () => {
  it('existe vazia nas outras ordens e é a mesma que recebe o aviso que já nasce pronto, uma vez só', async () => {
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 0, 5)]);
    await renderRoute();
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('0%'));
    const before = screen.getAllByRole('status');
    await chooseEasiest();

    const text = await screen.findByText(LOW);
    const region = text.closest('[role="status"]') as HTMLElement;
    expect(before).toContain(region);
    expect(region.querySelector('[role], [aria-live]')).toBeNull();
    expect(region.parentElement?.closest('[role="status"], [aria-live]')).toBeNull();
  });
});

describe('uma leitura por entrada', () => {
  const reads = () => words.getVocabularyByText.mock.calls.length;
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

  it('aberta direto na ordem nova, e ao voltar da triagem, lê uma vez', async () => {
    const { router } = await renderRoute('/textos?ordem=faceis');
    await waitFor(() => expect(titles()).toEqual(EASIEST));
    await settle();
    expect(reads()).toBe(1);

    await act(() => router.navigate({ to: '/textos/$textId/vocabulario', params: { textId: rain.id } }));
    await screen.findByText('Triagem');
    await act(() => router.navigate({ to: '/textos', search: { ordem: 'faceis' } as never }));
    await waitFor(() => expect(titles()).toEqual(EASIEST));
    await settle();
    expect(reads()).toBe(2);
  });

  it('nas outras ordens relê ao voltar, e escolher a ordem na tela não lê de novo', async () => {
    const { router } = await renderRoute();
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('71%'));
    await act(() => router.navigate({ to: '/textos/$textId/vocabulario', params: { textId: rain.id } }));
    await screen.findByText('Triagem');
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 1, 0)]);
    await act(() => router.navigate({ to: '/textos', search: {} as never }));
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('100%'));
    expect(reads()).toBe(2);

    await chooseEasiest();
    await waitFor(() => expect(titles()[0]).toBe('Rain'));
    await settle();
    expect(reads()).toBe(2);
  });
});

describe('escolher a ordem depois de uma falha', () => {
  it('tenta de novo sozinho, sem mostrar a falha antiga, e ordena', async () => {
    words.getVocabularyByText.mockRejectedValue(new Error('fora'));
    await renderRoute();
    await waitFor(() => expect(words.getVocabularyByText).toHaveBeenCalled());
    await act(async () => {});
    const again = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => again.promise);
    // Nem de passagem: a região viva anunciaria a falha antiga.
    let flashed = false;
    const observer = new MutationObserver(() => {
      flashed ||= notice(FAILED) !== null;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await chooseEasiest();

    await screen.findByText(CALCULATING);
    observer.disconnect();
    expect(flashed).toBe(false);
    expect(notice(FAILED)).toBeNull();
    expect(words.getVocabularyByText).toHaveBeenCalledTimes(2);

    await act(async () => again.resolve(ROWS));
    await waitFor(() => expect(titles()).toEqual(EASIEST));
  });

  it('apagar um texto com a releitura falhando cai na falha, não fica calculando', async () => {
    words.getVocabularyByText.mockRejectedValueOnce(new Error('fora'));
    await renderRoute();
    await waitFor(() => expect(words.getVocabularyByText).toHaveBeenCalled());
    await act(async () => {});
    await chooseEasiest();
    await waitFor(() => expect(titles()).toEqual(EASIEST));

    words.getVocabularyByText.mockRejectedValue(new Error('fora'));
    server.deleteText.mockResolvedValue({ status: 'deleted' });
    server.getTexts.mockImplementation(async () => [rain, snow, mud]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ações do texto Sun' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Apagar' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Apagar texto' }));

    await screen.findByText(FAILED);
    expect(notice(CALCULATING)).toBeNull();
  });

  it('se a nova tentativa também falha, mostra a falha', async () => {
    words.getVocabularyByText.mockRejectedValue(new Error('fora'));
    await renderRoute();
    await waitFor(() => expect(words.getVocabularyByText).toHaveBeenCalled());
    await act(async () => {});
    await chooseEasiest();

    await screen.findByText(FAILED);
    expect(words.getVocabularyByText).toHaveBeenCalledTimes(2);
  });
});

describe('o que envelhece entre a leitura do loader e a tela', () => {
  // A lista chega depois do vocabulário: o loader já leu e a tela ainda não montou.
  async function enterWithSlowList(meanwhile: (queryClient: QueryClient) => Promise<void>) {
    const texts = deferred<TextSummary[]>();
    server.getTexts.mockImplementation(() => texts.promise);
    const queryClient = newClient();
    const entering = renderRoute('/textos?ordem=faceis', queryClient);
    await waitFor(() => expect(queryClient.getQueryData(wordKeys.byText())).toEqual(ROWS));
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 1, 0)]);
    await meanwhile(queryClient);
    await act(async () => texts.resolve([rain, sun, snow, mud]));
    await entering;
  }

  it('invalidado: relê ao montar', async () => {
    await enterWithSlowList((queryClient) => queryClient.invalidateQueries({ queryKey: wordKeys.byText() }));
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('100% conhecidas'));
  });

  it('escolha entregue sem ninguém ouvindo: relê ao montar', async () => {
    await enterWithSlowList(async () => {
      const confirm = await deliver();
      await confirm();
    });
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('100% conhecidas'));
  });
});

describe('D11: os números com a lista aberta', () => {
  it('a escolha entregue atualiza número e ordem sem tirar o foco do cartão', async () => {
    await renderRoute('/textos?ordem=faceis');
    await waitFor(() => expect(titles()).toEqual(EASIEST));
    const confirm = await deliver();
    screen.getByRole('link', { name: 'Snow' }).focus();
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 1, 0), row(snow, 12, 1)]);

    await confirm();

    await waitFor(() => expect(titles()).toEqual(['Rain', 'Snow', 'Sun', 'Mud']));
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Snow' }));
  });

  it('entrega durante a primeira leitura: a resposta antiga, que chega depois, não vale', async () => {
    const stale = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementationOnce(() => stale.promise);
    words.getVocabularyByText.mockImplementation(async () => [row(rain, 1, 0)]);
    await renderRoute();
    await waitFor(() => expect(titles()).toEqual(RECENT));
    const confirm = await deliver();

    await confirm();
    await waitFor(() => expect(cardOf('Rain').textContent).toContain('100% conhecidas'));
    await act(async () => stale.resolve(ROWS));

    expect(cardOf('Rain').textContent).toContain('100% conhecidas');
  });

  it('apagar um texto não tira os números nem a ordem enquanto a leitura é refeita', async () => {
    await renderRoute('/textos?ordem=faceis');
    await waitFor(() => expect(titles()).toEqual(EASIEST));
    const again = deferred<TextVocabulary[]>();
    words.getVocabularyByText.mockImplementation(() => again.promise);
    server.deleteText.mockResolvedValue({ status: 'deleted' });
    server.getTexts.mockImplementation(async () => [rain, snow, mud]);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Ações do texto Sun' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Apagar' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Apagar texto' }));

    await waitFor(() => expect(titles()).toEqual(['Snow', 'Rain', 'Mud']));
    expect(cardOf('Snow').textContent).toContain('92% conhecidas');
    await act(async () => again.resolve(ROWS));
  });
});
