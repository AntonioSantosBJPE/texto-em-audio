import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TextSummary } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { textKeys } from './queries';

vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
const { TextEditorLoadError, TextList, TextListError, TextListSkeleton, countLabel, sentencesLabel } = await import(
  './text-list'
);

afterEach(cleanup);

function summary(overrides: Partial<TextSummary> = {}): TextSummary {
  return {
    id: newId(),
    number: 1,
    title: 'Oliver Grant',
    phase: 'new',
    tags: [],
    sentenceCount: 3,
    incomplete: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

async function renderWith(Page: () => React.ReactNode, texts?: TextSummary[]) {
  const queryClient = new QueryClient();
  if (texts !== undefined) queryClient.setQueryData(textKeys.list(), texts);
  const root = createRootRoute({ component: Page });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/textos/novo' }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe('C-20: lista de textos', () => {
  it('mostra os cartões na ordem recebida, com número de 3 dígitos, fase, tags e frases', async () => {
    const first = summary({
      number: 12,
      title: 'The Lost Key',
      phase: 'mastering',
      tags: ['iniciante'],
      sentenceCount: 1,
    });
    const second = summary({ number: 3, title: 'A Rainy Saturday', phase: 'done', sentenceCount: 0 });
    await renderWith(TextList, [first, second]);
    const links = screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.endsWith('/editar'));
    expect(links.map((link) => link.textContent)).toEqual(['The Lost Key', 'A Rainy Saturday']);
    const [card1, card2] = screen.getAllByRole('listitem');
    expect(card1?.textContent).toContain('012');
    expect(card1?.textContent).toContain('Dominando');
    expect(card1?.textContent).toContain('iniciante');
    expect(card1?.textContent).toContain('1 frase');
    expect(card1?.textContent).not.toContain('1 frases');
    expect(card2?.textContent).toContain('003');
    expect(card2?.textContent).toContain('Concluído');
    expect(card2?.textContent).toContain('sem frases');
  });

  it('cada cartão tem um link com o título como nome, para a edição do texto', async () => {
    const text = summary({ title: 'Kate from Leeds' });
    await renderWith(TextList, [text]);
    const link = screen.getByRole('link', { name: 'Kate from Leeds' });
    expect(link.getAttribute('href')).toBe(`/textos/${text.id}/editar`);
    expect(within(screen.getByRole('listitem')).getAllByRole('link')).toHaveLength(1);
  });

  it('a linha de contagem usa singular e soma os concluídos', async () => {
    expect(countLabel(1, 0)).toBe('1 texto');
    expect(countLabel(20, 1)).toBe('20 textos · 1 concluído');
    expect(countLabel(20, 7)).toBe('20 textos · 7 concluídos');
    expect(sentencesLabel(14)).toBe('14 frases');
    await renderWith(TextList, [summary({ phase: 'done' }), summary({ title: 'Outro' })]);
    expect(screen.getByText('2 textos · 1 concluído')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Textos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Novo texto' }).getAttribute('href')).toBe('/textos/novo');
  });

  it('primeiro uso: convite com um só "Novo texto" e sem lista', async () => {
    await renderWith(TextList, []);
    expect(screen.getByText('Cadastre seu primeiro texto')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Novo texto' })).toHaveLength(1);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('erro: mensagem e "Tentar de novo" chama a nova tentativa', async () => {
    const retry = vi.fn();
    await renderWith(() => <TextListError onRetry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar os textos');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('carregando: esqueleto com título e estado acessível', async () => {
    await renderWith(TextListSkeleton);
    expect(screen.getByRole('heading', { level: 1, name: 'Textos' })).toBeTruthy();
    // Dois cartões, como no protótipo.
    expect(screen.getByRole('status', { name: 'Carregando os textos' }).children).toHaveLength(2);
  });

  it('falha ao abrir o cadastro: mensagem em português e "Tentar de novo" chama a nova tentativa', async () => {
    const retry = vi.fn();
    await renderWith(() => <TextEditorLoadError onRetry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar o texto');
    expect(screen.getByRole('alert').textContent).toContain('Confira a conexão e tente de novo.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('sem violações de acessibilidade (axe) com textos, vazio e erro', async () => {
    const withTexts = await renderWith(TextList, [summary({ tags: ['a'] }), summary({ title: 'B', number: 2 })]);
    expect(await axeViolations(withTexts.container)).toEqual([]);
    cleanup();
    const empty = await renderWith(TextList, []);
    expect(await axeViolations(empty.container)).toEqual([]);
    cleanup();
    const error = await renderWith(() => <TextListError onRetry={() => {}} />);
    expect(await axeViolations(error.container)).toEqual([]);
  });
});
