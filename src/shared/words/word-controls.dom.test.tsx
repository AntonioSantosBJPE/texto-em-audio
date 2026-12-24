import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { MeaningField } from './meaning-field';
import { StatusChoice } from './status-choice';
import { createWordDelivery } from './word-delivery';
import { WordNotices } from './word-notices';
import { getWordQueue, resetWordQueue } from './word-queue';

// A entrega do app importa a server function; o teste entrega com o próprio envio.
vi.mock('./words.server', () => ({ applyWordOp: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const press = (key: string, target: Element = document.body) => fireEvent.keyDown(target, { key });

describe('StatusChoice', () => {
  it('marca o atual e entrega o escolhido', async () => {
    const onChange = vi.fn();
    const { container } = render(<StatusChoice value="learning" onChange={onChange} />);
    const pressed = screen.getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true');
    expect(pressed.map((button) => button.textContent)).toEqual(['Aprendendo']);
    // O ✓ só no escolhido, sem entrar no nome do botão.
    expect([...container.querySelectorAll('svg')].map((icon) => icon.closest('button'))).toEqual(pressed);
    screen.getByRole('button', { name: 'Ignorada' }).click();
    expect(onChange).toHaveBeenCalledWith('ignored');
    expect((await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
  });

  it('K, A e I só quando pedidos, e nunca dentro de um campo', () => {
    const onChange = vi.fn();
    const view = render(
      <>
        <input aria-label="campo" />
        <StatusChoice value="new" onChange={onChange} />
      </>,
    );
    press('k');
    expect(onChange).not.toHaveBeenCalled();
    view.rerender(
      <>
        <input aria-label="campo" />
        <StatusChoice value="new" onChange={onChange} keys />
      </>,
    );
    press('k', screen.getByLabelText('campo'));
    expect(onChange).not.toHaveBeenCalled();
    press('k');
    press('a');
    press('i');
    expect(onChange.mock.calls).toEqual([['known'], ['learning'], ['ignored']]);
  });
});

describe('MeaningField', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  const field = () => screen.getByLabelText('Significado') as HTMLInputElement;
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const view = (term: string, value: string, onSave: (value: string) => void) => (
    <MeaningField term={term} value={value} onSave={onSave} maxLength={200} label="Significado" />
  );

  it('salva meio segundo depois da última tecla, uma vez, sem as pontas em branco', () => {
    const onSave = vi.fn();
    render(view('cat', '', onSave));
    type('ga');
    wait(499);
    type('gato ');
    wait(499);
    expect(onSave).not.toHaveBeenCalled();
    wait(1);
    expect(onSave.mock.calls).toEqual([['gato']]);
    expect(field().value).toBe('gato ');
    fireEvent.blur(field());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ao sair do campo', () => fireEvent.blur(field())],
    ['ao fechar a página', () => fireEvent(window, new Event('pagehide'))],
    ['ao desmontar', () => cleanup()],
  ])('salva %s, sem esperar', (_name, leave) => {
    const onSave = vi.fn();
    render(view('cat', '', onSave));
    type('gato');
    leave();
    expect(onSave.mock.calls).toEqual([['gato']]);
    wait(1000);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('ao trocar de palavra salva a anterior na anterior e mostra o da nova', () => {
    const cat = vi.fn();
    const dog = vi.fn();
    const screenView = render(view('cat', '', cat));
    type('gato');
    screenView.rerender(view('dog', 'cão', dog));
    expect(cat.mock.calls).toEqual([['gato']]);
    expect(dog).not.toHaveBeenCalled();
    expect(field().value).toBe('cão');
  });

  it('não salva o que não mudou e segue o valor que chega de fora', () => {
    const onSave = vi.fn();
    const screenView = render(view('cat', 'gato', onSave));
    type('gatos');
    type('gato');
    wait(500);
    fireEvent.blur(field());
    expect(onSave).not.toHaveBeenCalled();
    screenView.rerender(view('cat', 'bichano', onSave));
    expect(field().value).toBe('bichano');
  });
});

describe('WordNotices', () => {
  beforeEach(() => {
    localStorage.clear();
    resetWordQueue();
  });

  it('avisa a recusa de vez e some na próxima escolha', async () => {
    let answers = 0;
    // A primeira é recusada de vez; a segunda fica a caminho.
    const stop = createWordDelivery(() => {
      answers += 1;
      return answers === 1 ? Promise.resolve({ status: 'invalid' }) : new Promise(() => undefined);
    })(newId());
    render(<WordNotices />);
    expect(screen.queryByRole('alert')).toBeNull();
    const choose = () =>
      act(async () => {
        getWordQueue()?.add({
          id: newId(),
          at: new Date().toISOString(),
          source: 'words',
          language: 'en',
          kind: 'ungroup',
          term: 'went',
        });
      });
    await choose();
    expect(screen.getByRole('alert').textContent).toBe('Não foi possível salvar. Tente de novo.');
    await choose();
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => stop());
  });

  it('o aviso some ao sair da tela que o mostrou, não ao montar em StrictMode', async () => {
    const stop = createWordDelivery(() => Promise.resolve({ status: 'invalid' }))(newId());
    await act(async () => {
      getWordQueue()?.add({
        id: newId(),
        at: new Date().toISOString(),
        source: 'words',
        language: 'en',
        kind: 'ungroup',
        term: 'went',
      });
    });
    const first = render(<WordNotices />, { wrapper: StrictMode });
    expect(screen.getByRole('alert')).toBeTruthy();
    await act(async () => undefined);
    expect(screen.getByRole('alert')).toBeTruthy();
    first.unmount();
    await act(async () => undefined);
    render(<WordNotices />);
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => stop());
  });

  it('a recusa que chega depois de sair da tela ainda é dita na seguinte', async () => {
    let refuse = () => {};
    const stop = createWordDelivery(
      () =>
        new Promise((resolve) => {
          refuse = () => resolve({ status: 'invalid' });
        }),
    )(newId());
    const first = render(<WordNotices />);
    await act(async () => {
      getWordQueue()?.add({
        id: newId(),
        at: new Date().toISOString(),
        source: 'triage',
        language: 'en',
        kind: 'ungroup',
        term: 'went',
      });
    });
    first.unmount();
    await act(async () => refuse());
    render(<WordNotices />);
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => stop());
  });
});
