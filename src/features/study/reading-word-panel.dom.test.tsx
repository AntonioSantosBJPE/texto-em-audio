import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/lib/test/deferred';
import { ReadingWordPanel } from './reading-word-panel';

const FakePanel = () => <div role="dialog" aria-label="Quadro da palavra" />;

// O pedaço do quadro, que o teste faz falhar e chegar. Cada `doMock` vale para as importações seguintes.
function chunk() {
  const attempts: ReturnType<typeof deferred<void>>[] = [];
  vi.doMock('./reading-panel', async () => {
    const attempt = deferred<void>();
    attempts.push(attempt);
    await attempt.promise;
    return { ReadingPanel: FakePanel };
  });
  return attempts;
}

type Reading = Parameters<typeof ReadingWordPanel>[0]['reading'];

function reading(picked: boolean) {
  const pick = picked ? { sentence: 0, at: 0, term: 'cat', element: document.body } : null;
  return { pick, entry: () => ({}) } as unknown as Reading;
}

const panel = (picked: boolean) => (
  <ReadingWordPanel
    reading={reading(picked)}
    listenBlocked={() => null}
    onListen={() => {}}
    cards={() => ({ inCards: false, busy: false, failure: null, add: () => {} })}
  />
);

afterEach(() => {
  cleanup();
  vi.doUnmock('./reading-panel');
});

describe('2.2: falha no carregamento do quadro da palavra', () => {
  it('só avisa com uma palavra clicada, e "Tentar de novo" abre o quadro quando o código chega', async () => {
    const attempts = chunk();
    const view = render(panel(false));
    await waitFor(() => expect(attempts).toHaveLength(1));
    attempts[0]?.reject(new Error('rede'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('alert')).toBeNull();

    view.rerender(panel(true));
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível abrir o quadro da palavra.');
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(attempts).toHaveLength(2));
    attempts[1]?.resolve();
    expect(await screen.findByRole('dialog', { name: 'Quadro da palavra' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
