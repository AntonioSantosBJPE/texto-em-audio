import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import type { TextSummary } from '@/domain/texts';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle, variantId } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import { getReviewQueue } from '@/shared/review/review-queue';
import { configureReviewSend } from '@/shared/review/review-send';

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
vi.mock('./texts.server', () => server);
const { renderScreens, summary } = await import('./list-test-utils');

let db: TextSummary[];
const a = () => db[0] as TextSummary;
const b = () => db[1] as TextSummary;
const c = () => db[2] as TextSummary;

// Servidor de mentira que guarda o estado: a lista recarregada reflete o que as ações fizeram.
beforeEach(() => {
  vi.resetAllMocks();
  db = [
    summary({ number: 3, title: 'Casa nova', createdAt: '2026-03-01T00:00:00.000Z' }),
    summary({ number: 2, title: 'Na estação', createdAt: '2026-02-01T00:00:00.000Z' }),
    summary({ number: 1, title: 'Zebra', createdAt: '2026-01-01T00:00:00.000Z' }),
  ];
  server.getTexts.mockImplementation(async () => structuredClone(db));
  server.archiveText.mockImplementation(async ({ data }: { data: { id: string } }) => {
    const found = db.find((text) => text.id === data.id);
    if (found) found.archived = true;
    return found ? { status: 'ok' } : { status: 'not-found' };
  });
  server.unarchiveText.mockImplementation(async ({ data }: { data: { id: string } }) => {
    const found = db.find((text) => text.id === data.id);
    if (found) found.archived = false;
    return found ? { status: 'ok' } : { status: 'not-found' };
  });
  server.deleteText.mockImplementation(async ({ data }: { data: { id: string } }) => {
    db = db.filter((text) => text.id !== data.id);
    return { status: 'ok' };
  });
});
afterEach(() => {
  resetStudyQueue();
  cleanup();
  resetPlayer();
  vi.useRealTimers();
});

const user = () => userEvent.setup();
const titles = () =>
  screen
    .queryAllByRole('listitem', { hidden: true })
    .map((card) => within(card).getByRole('heading', { hidden: true }).textContent);
const menuOf = async (u: ReturnType<typeof user>, title: string, item: string) => {
  await u.click(screen.getByRole('button', { name: `Ações do texto ${title}` }));
  await u.click(await screen.findByRole('menuitem', { name: item }));
};

describe('C-11: menu "⋯"', () => {
  it('mouse: abre o menu sem abrir o texto, com Editar, Arquivar e Apagar', async () => {
    const { router } = await renderScreens(structuredClone(db));
    const u = user();
    await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
    expect(router.state.location.pathname).toBe('/textos');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Editar',
      'Traduções e notas',
      'Áudio e marcação',
      'Arquivar',
      'Apagar',
    ]);
    await u.click(screen.getByRole('menuitem', { name: 'Editar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${b().id}/editar`));
    expect(router.state.location.search).toEqual({});
  });

  it('"Traduções e notas" abre o passo 2 do texto, na lista e nos arquivados', async () => {
    const { router } = await renderScreens(structuredClone(db));
    await menuOf(user(), 'Na estação', 'Traduções e notas');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${b().id}/editar`));
    expect(router.state.location.search).toEqual({ passo: 2 });
    cleanup();
    db.forEach((text) => {
      text.archived = true;
    });
    const archived = await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    await menuOf(user(), 'Na estação', 'Traduções e notas');
    await waitFor(() => expect(archived.router.state.location.pathname).toBe(`/textos/${b().id}/editar`));
    expect(archived.router.state.location.search).toEqual({ passo: 2 });
  });

  it('"Áudio e marcação" abre o passo 3 do texto, na lista e nos arquivados', async () => {
    const { router } = await renderScreens(structuredClone(db));
    await menuOf(user(), 'Na estação', 'Áudio e marcação');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${b().id}/editar`));
    expect(router.state.location.search).toEqual({ passo: 3 });
    cleanup();
    db.forEach((text) => {
      text.archived = true;
    });
    const archived = await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    await menuOf(user(), 'Na estação', 'Áudio e marcação');
    await waitFor(() => expect(archived.router.state.location.pathname).toBe(`/textos/${b().id}/editar`));
    expect(archived.router.state.location.search).toEqual({ passo: 3 });
  });

  it('teclado: Enter abre, setas escolhem, Enter arquiva; Esc fecha e devolve o foco ao botão', async () => {
    await renderScreens(structuredClone(db));
    const u = user();
    const trigger = screen.getByRole('button', { name: 'Ações do texto Casa nova' });
    trigger.focus();
    await u.keyboard('{Enter}');
    await screen.findByRole('menu');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
    await u.keyboard('{Enter}');
    await screen.findByRole('menu');
    await u.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('Traduções e notas');
    await u.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('Áudio e marcação');
    await u.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('Arquivar');
    await u.keyboard('{Enter}');
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    expect(server.archiveText).toHaveBeenCalledWith({ data: { id: a().id } });
  });

  it('depois de arquivar, o foco vai para o próximo cartão; sem próximo, para o título da tela', async () => {
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Na estação' })));
    await menuOf(u, 'Zebra', 'Arquivar');
    await waitFor(() => expect(titles()).toEqual(['Na estação']));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
  });

  it('na tela de arquivados, o menu tem Desarquivar e o foco segue a mesma regra', async () => {
    db.forEach((text) => {
      text.archived = true;
    });
    await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    const u = user();
    await u.click(screen.getByRole('button', { name: 'Ações do texto Casa nova' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Editar',
      'Traduções e notas',
      'Áudio e marcação',
      'Desarquivar',
      'Apagar',
    ]);
    await u.click(screen.getByRole('menuitem', { name: 'Desarquivar' }));
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Na estação' })));
  });
});

describe('C-12: arquivar, desarquivar e apagar', () => {
  it('o cartão só sai depois da resposta; sucesso avisa e atualiza o link dos arquivados', async () => {
    const pending = deferred<{ status: 'ok' }>();
    server.archiveText.mockReturnValue(pending.promise);
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    expect(titles()).toEqual(['Casa nova', 'Na estação', 'Zebra']);
    a().archived = true;
    await act(async () => pending.resolve({ status: 'ok' }));
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    expect(screen.getByRole('status', { name: '' }).textContent).toContain('Texto arquivado');
    expect(screen.getByRole('link', { name: 'Ver arquivados (1)' })).toBeTruthy();
  });

  it('arquivar com a resposta pendente e pedir de novo pelo menu envia uma vez só', async () => {
    const pending = deferred<{ status: 'ok' }>();
    server.archiveText.mockReturnValue(pending.promise);
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    await menuOf(u, 'Casa nova', 'Arquivar');
    expect(server.archiveText).toHaveBeenCalledTimes(1);
    a().archived = true;
    await act(async () => pending.resolve({ status: 'ok' }));
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    expect(server.archiveText).toHaveBeenCalledTimes(1);
  });

  it('desarquivar com a resposta pendente e pedir de novo pelo menu envia uma vez só', async () => {
    c().archived = true;
    const pending = deferred<{ status: 'ok' }>();
    server.unarchiveText.mockReturnValue(pending.promise);
    await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    const u = user();
    await menuOf(u, 'Zebra', 'Desarquivar');
    await menuOf(u, 'Zebra', 'Desarquivar');
    expect(server.unarchiveText).toHaveBeenCalledTimes(1);
    c().archived = false;
    await act(async () => pending.resolve({ status: 'ok' }));
    await waitFor(() => expect(screen.queryByRole('listitem')).toBeNull());
    expect(server.unarchiveText).toHaveBeenCalledTimes(1);
  });

  it('aviso de sucesso some em 3 s e um aviso novo substitui o anterior', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderScreens(structuredClone(db));
    await menuOf(u, 'Casa nova', 'Arquivar');
    await waitFor(() => expect(screen.getByText('Texto arquivado')).toBeTruthy());
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await menuOf(u, 'Zebra', 'Arquivar');
    await waitFor(() => expect(screen.getAllByText(/Texto arquivado/)).toHaveLength(1));
    // O segundo aviso reinicia os 3 s.
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByText('Texto arquivado')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(screen.queryByText('Texto arquivado')).toBeNull();
  });

  it('falha ao arquivar: o cartão fica, o aviso oferece "Tentar de novo" e repete arquivar', async () => {
    server.archiveText.mockRejectedValueOnce(new Error('rede'));
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    await screen.findByText('Não foi possível arquivar');
    expect(titles()).toContain('Casa nova');
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    expect(server.archiveText).toHaveBeenCalledTimes(2);
    expect(server.unarchiveText).not.toHaveBeenCalled();
  });

  it('falha ao desarquivar repete desarquivar, e clique duplo em "Tentar de novo" envia uma vez só', async () => {
    c().archived = true;
    server.unarchiveText.mockRejectedValueOnce(new Error('rede'));
    await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    const u = user();
    await menuOf(u, 'Zebra', 'Desarquivar');
    await screen.findByText('Não foi possível desarquivar');
    await u.dblClick(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByRole('listitem')).toBeNull());
    expect(server.unarchiveText).toHaveBeenCalledTimes(2);
    expect(server.archiveText).not.toHaveBeenCalled();
  });

  it('texto já apagado em outra aba: avisa, tira o cartão e atualiza a lista', async () => {
    server.archiveText.mockImplementation(async () => {
      db = db.filter((text) => text.id !== a().id);
      return { status: 'not-found' };
    });
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    await screen.findByText('Este texto já foi apagado.');
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
  });

  it('a ação deu certo mas recarregar a lista falhou: o cartão não fica na tela', async () => {
    await renderScreens(structuredClone(db));
    server.getTexts.mockRejectedValue(new Error('rede'));
    const u = user();
    await menuOf(u, 'Casa nova', 'Arquivar');
    await waitFor(() => expect(titles()).toEqual(['Na estação', 'Zebra']));
    await waitFor(() => expect(server.getTexts).toHaveBeenCalled());
    expect(titles()).toEqual(['Na estação', 'Zebra']);
  });

  it('apagar: o foco inicial é "Cancelar" e o texto muda quando o texto está arquivado', async () => {
    b().archived = true;
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Apagar');
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('heading', { name: 'Apagar “Casa nova”?' })).toBeTruthy();
    expect(dialog.textContent).toContain('Para só tirar da lista, arquive.');
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancelar' })));
    expect(await axeViolations(dialog)).toEqual([]);
    await u.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ações do texto Casa nova' }));
    expect(server.deleteText).not.toHaveBeenCalled();
    cleanup();
    await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    await menuOf(u, 'Na estação', 'Apagar');
    const archived = await screen.findByRole('alertdialog');
    expect(archived.textContent).toContain('O texto, as frases, as notas e o áudio somem de vez.');
    expect(archived.textContent).not.toContain('arquive');
  });

  it('apagar: clique duplo envia uma vez, o diálogo não fecha durante o envio, e depois some com aviso e foco', async () => {
    const pending = deferred<{ status: 'ok' }>();
    server.deleteText.mockImplementation(({ data }: { data: { id: string } }) =>
      pending.promise.then(() => {
        db = db.filter((text) => text.id !== data.id);
        return { status: 'ok' as const };
      }),
    );
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Casa nova', 'Apagar');
    const dialog = await screen.findByRole('alertdialog');
    await u.dblClick(within(dialog).getByRole('button', { name: 'Apagar texto' }));
    await u.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(server.deleteText).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ status: 'ok' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(titles()).toEqual(['Na estação', 'Zebra']);
    expect(screen.getByText('Texto apagado')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Na estação' })));
  });

  it('apagar falhou: o erro aparece no diálogo, que continua aberto, e dá para tentar de novo', async () => {
    server.deleteText.mockRejectedValueOnce(new Error('rede'));
    await renderScreens(structuredClone(db));
    const u = user();
    await menuOf(u, 'Zebra', 'Apagar');
    const dialog = await screen.findByRole('alertdialog');
    await u.click(within(dialog).getByRole('button', { name: 'Apagar texto' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Não foi possível apagar. Confira a conexão e tente de novo.',
    );
    expect(titles()).toContain('Zebra');
    await u.click(within(dialog).getByRole('button', { name: 'Apagar texto' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(titles()).toEqual(['Casa nova', 'Na estação']);
    expect(server.deleteText).toHaveBeenCalledTimes(2);
  });

  describe('C-15: texto com escuta', () => {
    it('"Apagar" fica desligado no menu, com o motivo lido junto, e clicar não abre o diálogo', async () => {
      b().listens = 4;
      await renderScreens(structuredClone(db));
      const u = user();
      await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      const item = await screen.findByRole('menuitem', { name: 'Apagar' });
      expect(item.getAttribute('aria-disabled')).toBe('true');
      expect(item.getAttribute('aria-describedby')).toBe(
        screen.getByText('Tem histórico de estudo. Dá para arquivar.').id,
      );
      await u.click(item);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(server.deleteText).not.toHaveBeenCalled();
      // Os outros itens seguem ligados, e "Arquivar" funciona.
      expect(screen.getByRole('menuitem', { name: 'Arquivar' }).getAttribute('aria-disabled')).toBeNull();
    });

    it('sessão de estudo ainda na fila do aparelho desliga o "Apagar" na hora, com o motivo', async () => {
      const send = deferred<{ status: 'recorded' }>();
      configureStudyQueue(() => send.promise);
      getStudyQueue()?.signIn('usuario-1');
      await renderScreens(structuredClone(db));
      const u = user();
      await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      expect((await screen.findByRole('menuitem', { name: 'Apagar' })).getAttribute('aria-disabled')).toBeNull();
      await u.keyboard('{Escape}');

      act(() => {
        getStudyQueue()?.put({
          id: variantId(5),
          textId: b().id,
          variantId: variantId(1),
          mode: 'practice',
          startedAt: '2026-12-16T12:00:00.000Z',
          endedAt: '2026-12-16T12:01:00.000Z',
          activeSeconds: 60,
        });
      });
      await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      const item = await screen.findByRole('menuitem', { name: 'Apagar' });
      expect(item.getAttribute('aria-disabled')).toBe('true');
      expect(item.getAttribute('aria-describedby')).toBe(
        screen.getByText('Tem histórico de estudo. Dá para arquivar.').id,
      );
      await u.click(item);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(server.deleteText).not.toHaveBeenCalled();
    });

    it('2.1b: resposta de card ainda na fila do aparelho desliga o "Apagar", com o motivo', async () => {
      configureReviewSend(
        () => Promise.reject(new Error('rede')),
        () => Promise.reject(new Error('rede')),
      );
      getReviewQueue()?.signIn('usuario-1');
      getReviewQueue()?.put({
        id: variantId(5),
        cardId: '0199a000-0000-7000-8000-000000000001',
        sentenceId: '0199a000-0000-7000-8000-000000000002',
        textId: b().id,
        kind: 'reading',
        rating: 3,
        round: 0,
        reviewedAt: '2026-12-16T12:00:00.000Z',
        previousReviewAt: null,
        next: { ...NEW_CARD_STATE, state: 1, reps: 1 },
      });
      await renderScreens(structuredClone(db));
      const u = user();
      await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      const item = await screen.findByRole('menuitem', { name: 'Apagar' });
      expect(item.getAttribute('aria-disabled')).toBe('true');
      expect(item.getAttribute('aria-describedby')).toBe(
        screen.getByText('Tem histórico de estudo. Dá para arquivar.').id,
      );
      getReviewQueue()?.signOut();
      window.localStorage.clear();
    });

    it('sem escuta, o "Apagar" segue ligado e sem motivo', async () => {
      await renderScreens(structuredClone(db));
      await user().click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      const item = await screen.findByRole('menuitem', { name: 'Apagar' });
      expect(item.getAttribute('aria-disabled')).toBeNull();
      expect(screen.queryByText('Tem histórico de estudo. Dá para arquivar.')).toBeNull();
    });

    it('com o diálogo aberto, o servidor recusa: aparece o motivo, o texto fica e o menu passa a mostrar o "Apagar" desligado', async () => {
      // Outra aba gravou a escuta depois de a lista carregar: o servidor de mentira passa a ter o total.
      server.deleteText.mockImplementationOnce(async () => {
        b().listens = 1;
        return { status: 'has_history' };
      });
      await renderScreens(structuredClone(db));
      const u = user();
      await menuOf(u, 'Na estação', 'Apagar');
      const dialog = await screen.findByRole('alertdialog');
      await u.click(within(dialog).getByRole('button', { name: 'Apagar texto' }));
      expect((await within(dialog).findByRole('alert')).textContent).toBe(
        'Este texto ganhou histórico de estudo e não pode mais ser apagado. Dá para arquivar.',
      );
      expect(within(dialog).queryByRole('button', { name: 'Apagar texto' })).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Fechar' })).toBeTruthy();
      expect(titles()).toContain('Na estação');
      expect(screen.queryByText('Texto apagado')).toBeNull();
      expect(await axeViolations(dialog)).toEqual([]);
      await u.click(within(dialog).getByRole('button', { name: 'Fechar' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      await u.click(screen.getByRole('button', { name: 'Ações do texto Na estação' }));
      expect((await screen.findByRole('menuitem', { name: 'Apagar' })).getAttribute('aria-disabled')).toBe('true');
    });

    it('a recusa oferece "Arquivar", que arquiva o texto e fecha o diálogo', async () => {
      server.deleteText.mockResolvedValueOnce({ status: 'has_history' });
      await renderScreens(structuredClone(db));
      const u = user();
      await menuOf(u, 'Na estação', 'Apagar');
      const dialog = await screen.findByRole('alertdialog');
      await u.click(within(dialog).getByRole('button', { name: 'Apagar texto' }));
      await within(dialog).findByRole('alert');
      await u.click(within(dialog).getByRole('button', { name: 'Arquivar' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(server.archiveText).toHaveBeenCalledTimes(1);
      expect(server.archiveText.mock.calls[0]?.[0]).toEqual({ data: { id: b().id } });
      await waitFor(() => expect(titles()).not.toContain('Na estação'));
      expect(screen.getByText('Texto arquivado')).toBeTruthy();
    });

    it('depois de recusar, abrir o diálogo de outro texto volta ao pedido normal', async () => {
      server.deleteText.mockResolvedValueOnce({ status: 'has_history' });
      await renderScreens(structuredClone(db));
      const u = user();
      await menuOf(u, 'Na estação', 'Apagar');
      await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Apagar texto' }));
      await within(screen.getByRole('alertdialog')).findByRole('alert');
      await u.click(screen.getByRole('button', { name: 'Fechar' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      await menuOf(u, 'Zebra', 'Apagar');
      const next = await screen.findByRole('alertdialog');
      expect(within(next).queryByRole('alert')).toBeNull();
      expect(within(next).getByRole('button', { name: 'Apagar texto' })).toBeTruthy();
    });
  });

  it('sem violações de acessibilidade (axe) com o menu aberto e os arquivados', async () => {
    c().archived = true;
    const { container } = await renderScreens(structuredClone(db));
    await user().click(screen.getByRole('button', { name: 'Ações do texto Casa nova' }));
    await screen.findByRole('menu');
    expect(await axeViolations(screen.getByRole('menu'))).toEqual([]);
    cleanup();
    const archived = await renderScreens(structuredClone(db), { url: '/textos/arquivados' });
    expect(await axeViolations(archived.container)).toEqual([]);
    expect(container).toBeTruthy();
  });
});

describe('C-13: apagar o texto que está tocando', () => {
  async function playingText(title: string) {
    const target = db.find((text) => text.title === title) as TextSummary;
    const id = variantId(1);
    const rig = createRig([audio(id, { textId: target.id })]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await act(async () => {
      getPlayer()?.play([id]);
      await settle();
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  }
  const confirmDelete = async (title: string) => {
    const u = user();
    await menuOf(u, title, 'Apagar');
    const dialog = await screen.findByRole('alertdialog');
    await u.click(within(dialog).getByRole('button', { name: 'Apagar texto' }));
    return dialog;
  };

  it('o áudio para só quando o servidor confirma a exclusão', async () => {
    const pending = deferred<{ status: 'ok' }>();
    server.deleteText.mockImplementation(() => pending.promise);
    await playingText('Casa nova');
    await renderScreens(structuredClone(db));
    await confirmDelete('Casa nova');
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    await act(async () => pending.resolve({ status: 'ok' }));
    await waitFor(() => expect(getPlayer()?.getSnapshot().status).toBe('empty'));
  });

  it('se a exclusão falha, o áudio continua tocando', async () => {
    server.deleteText.mockRejectedValueOnce(new Error('rede'));
    await playingText('Zebra');
    await renderScreens(structuredClone(db));
    const dialog = await confirmDelete('Zebra');
    await within(dialog).findByRole('alert');
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('apagar outro texto não interrompe', async () => {
    await playingText('Casa nova');
    await renderScreens(structuredClone(db));
    await confirmDelete('Zebra');
    await waitFor(() => expect(titles()).not.toContain('Zebra'));
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });
});
