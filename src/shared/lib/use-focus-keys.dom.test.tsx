import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useFocusKeys } from './use-focus-keys';

type Spies = Record<string, Mock<() => void>>;

// Cada tela de foco, com as teclas que ela usa: [evento, ação que dispara].
type Tela = {
  name: string;
  actions: string[];
  use: (a: (name: string) => () => void) => void;
  keys: [string, KeyboardEventInit, string][];
  // A lista de velocidade aberta barra as teclas só no Praticar.
  menuBlocks: boolean;
};

const space = { code: 'Space', key: ' ' };

const SCREENS: Tela[] = [
  {
    name: 'Desvendar',
    actions: ['listen', 'reveal', 'previous', 'next'],
    use: (a) => {
      useFocusKeys({ Space: a('listen'), arrowleft: a('previous'), arrowright: a('next'), t: a('reveal') });
    },
    keys: [
      ['Espaço', space, 'listen'],
      ['seta esquerda', { key: 'ArrowLeft', code: 'ArrowLeft' }, 'previous'],
      ['seta direita', { key: 'ArrowRight', code: 'ArrowRight' }, 'next'],
      ['t', { key: 't', code: 'KeyT' }, 'reveal'],
      ['T', { key: 'T', code: 'KeyT' }, 'reveal'],
    ],
    menuBlocks: false,
  },
  {
    name: 'Praticar',
    actions: ['toggle', 'previous', 'next', 'loop', 'slower', 'faster'],
    use: (a) => {
      useFocusKeys(
        {
          Space: a('toggle'),
          arrowleft: a('previous'),
          arrowright: a('next'),
          r: a('loop'),
          '-': a('slower'),
          '+': a('faster'),
          '=': a('faster'),
        },
        { extraBlockSelector: '[role="menu"]' },
      );
    },
    keys: [
      ['Espaço', space, 'toggle'],
      ['seta esquerda', { key: 'ArrowLeft', code: 'ArrowLeft' }, 'previous'],
      ['seta direita', { key: 'ArrowRight', code: 'ArrowRight' }, 'next'],
      ['r', { key: 'r', code: 'KeyR' }, 'loop'],
      ['R', { key: 'R', code: 'KeyR' }, 'loop'],
      ['-', { key: '-', code: 'Minus' }, 'slower'],
      ['+', { key: '+', code: 'Equal' }, 'faster'],
      ['=', { key: '=', code: 'Equal' }, 'faster'],
    ],
    menuBlocks: true,
  },
  {
    name: 'Marcação',
    actions: ['main', 'undo'],
    use: (a) => {
      useFocusKeys({ Space: a('main'), z: a('undo') });
    },
    keys: [
      ['Espaço', space, 'main'],
      ['z', { key: 'z', code: 'KeyZ' }, 'undo'],
      ['Z', { key: 'Z', code: 'KeyZ' }, 'undo'],
    ],
    menuBlocks: false,
  },
];

function failMissing(name: string): never {
  throw new Error(`ação sem espião: ${name}`);
}

function spiesFor(tela: Tela): Spies {
  return Object.fromEntries(tela.actions.map((name) => [name, vi.fn<() => void>()]));
}

function Harness({ tela, spies }: { tela: Tela; spies: Spies }) {
  tela.use((name) => spies[name] ?? failMissing(name));
  return (
    <div>
      <button type="button" onClick={() => spies.clicked?.()}>
        Botão
      </button>
      <input aria-label="Campo" />
      <textarea aria-label="Texto" />
      <select aria-label="Escolha">
        <option>a</option>
      </select>
      <div contentEditable suppressContentEditableWarning data-testid="editavel" />
    </div>
  );
}

function setup(tela: Tela) {
  const spies: Spies = { ...spiesFor(tela), clicked: vi.fn<() => void>() };
  const view = render(<Harness tela={tela} spies={spies} />);
  return { spies, ...view };
}

const calls = (spies: Spies) =>
  Object.entries(spies).flatMap(([name, spy]) => (spy.mock.calls.length > 0 ? [[name, spy.mock.calls.length]] : []));

function addDialog(role: string) {
  const el = document.createElement('div');
  el.setAttribute('role', role);
  document.body.append(el);
  return el;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe.each(SCREENS)('teclado do $name', (tela) => {
  it.each(tela.keys)('%s dispara a ação, uma vez, e engole o evento', (_label, init, action) => {
    const { spies } = setup(tela);
    const notCanceled = fireEvent.keyDown(document.body, init);
    expect(notCanceled).toBe(false);
    expect(calls(spies)).toEqual([[action, 1]]);
  });

  it('segurar a tecla (repeat) dispara uma vez só, mas segue engolindo o evento', () => {
    const { spies } = setup(tela);
    const first = tela.keys[0];
    if (first === undefined) throw new Error('sem teclas');
    const [, init, action] = first;
    expect(fireEvent.keyDown(document.body, init)).toBe(false);
    expect(fireEvent.keyDown(document.body, { ...init, repeat: true })).toBe(false);
    expect(fireEvent.keyDown(document.body, { ...init, repeat: true })).toBe(false);
    expect(spies[action]?.mock.calls).toHaveLength(1);
  });

  it('o soltar do Espaço é engolido, e o botão focado não é acionado por ele', async () => {
    const { spies } = setup(tela);
    expect(fireEvent.keyUp(document.body, space)).toBe(false);
    expect(fireEvent.keyUp(document.body, { key: 'a', code: 'KeyA' })).toBe(true);
    screen.getByRole('button', { name: 'Botão' }).focus();
    await userEvent.setup().keyboard(' ');
    expect(spies.clicked).not.toHaveBeenCalled();
  });

  it('tecla fora da tela não faz nada nem é engolida', () => {
    const { spies } = setup(tela);
    expect(fireEvent.keyDown(document.body, { key: 'q', code: 'KeyQ' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'Enter', code: 'Enter' })).toBe(true);
    expect(calls(spies)).toEqual([]);
  });

  it.each([
    ['campo de texto', () => screen.getByLabelText('Campo')],
    ['área de texto', () => screen.getByLabelText('Texto')],
    ['lista de escolha', () => screen.getByLabelText('Escolha')],
    ['campo editável', () => screen.getByTestId('editavel')],
  ])('em %s nada dispara e nada é engolido', (_label, target) => {
    const { spies } = setup(tela);
    for (const [, init] of tela.keys) expect(fireEvent.keyDown(target(), init)).toBe(true);
    expect(fireEvent.keyUp(target(), space)).toBe(true);
    expect(calls(spies)).toEqual([]);
  });

  it.each(['dialog', 'alertdialog'])('com %s aberto nada dispara e o soltar do Espaço passa', (role) => {
    const { spies } = setup(tela);
    addDialog(role);
    for (const [, init] of tela.keys) expect(fireEvent.keyDown(document.body, init)).toBe(true);
    expect(fireEvent.keyUp(document.body, space)).toBe(true);
    expect(calls(spies)).toEqual([]);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])('com %s nada dispara e nada é engolido', (modifier) => {
    const { spies } = setup(tela);
    for (const [, init] of tela.keys)
      expect(fireEvent.keyDown(document.body, { ...init, [modifier]: true })).toBe(true);
    expect(fireEvent.keyUp(document.body, { ...space, [modifier]: true })).toBe(true);
    expect(calls(spies)).toEqual([]);
  });

  it(`com uma lista [role="menu"] aberta ${tela.menuBlocks ? 'barra as teclas e o soltar' : 'as teclas seguem valendo'}`, () => {
    const { spies } = setup(tela);
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    document.body.append(menu);
    for (const [, init, action] of tela.keys) {
      const notCanceled = fireEvent.keyDown(document.body, init);
      if (tela.menuBlocks) {
        expect(notCanceled).toBe(true);
      } else {
        expect(notCanceled).toBe(false);
        expect(spies[action]?.mock.calls.length).toBeGreaterThan(0);
      }
    }
    expect(fireEvent.keyUp(document.body, space)).toBe(tela.menuBlocks);
    if (tela.menuBlocks) expect(calls(spies)).toEqual([]);
  });

  it('ao desmontar a tela os dois ouvintes saem: nada dispara nem é engolido', () => {
    const { spies, unmount } = setup(tela);
    unmount();
    expect(fireEvent.keyDown(document.body, space)).toBe(true);
    expect(fireEvent.keyUp(document.body, space)).toBe(true);
    expect(calls(spies)).toEqual([]);
  });
});

function Keys({ bindings }: { bindings: Record<string, () => void> }) {
  useFocusKeys(bindings);
  return null;
}

describe('useFocusKeys: ligação dos ouvintes', () => {
  it('uma ação nova passa a valer sem religar os ouvintes', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Keys bindings={{ Space: first }} />);
    const added = add.mock.calls.length;
    view.rerender(<Keys bindings={{ Space: second }} />);
    expect(add.mock.calls.length).toBe(added);
    fireEvent.keyDown(document.body, space);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });

  it('um conjunto de teclas novo passa a valer, e o que saiu para de valer', () => {
    const next = vi.fn();
    const undo = vi.fn();
    const view = render(<Keys bindings={{ arrowright: next }} />);
    view.rerender(<Keys bindings={{ z: undo }} />);
    expect(fireEvent.keyDown(document.body, { key: 'ArrowRight' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'z' })).toBe(false);
    expect(next).not.toHaveBeenCalled();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('sem Espaço na tela, o soltar do Espaço não é engolido', () => {
    render(<Keys bindings={{ z: vi.fn() }} />);
    expect(fireEvent.keyUp(document.body, space)).toBe(true);
  });
});
