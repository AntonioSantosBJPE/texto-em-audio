import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudySentence } from '@/domain/study';
import type { Word } from '@/domain/words/ops';
import { readWordColorsCookie, WORD_MARK } from '@/shared/lib/word-colors';
import { Reading, type ReadingColors, SentenceTrack } from './practice-parts';
import { tokensOf, wordsByTerm } from './reading-words';
import { useWordColors, WordColorsToggle } from './word-colors-controls';
import { WordPanel, type WordPanelProps } from './word-panel';

// No teste não há o plugin que escolhe o lado: fica o do navegador.
vi.mock('@/shared/lib/word-colors-state', () => ({
  readWordColors: () => readWordColorsCookie(document.cookie),
}));

// Sem player, menos onde o teste põe um parado numa posição.
const audio = vi.hoisted(() => ({ positionMs: null as number | null }));
vi.mock('@/shared/audio/player', () => ({
  getPlayer: () =>
    audio.positionMs === null
      ? null
      : { getPositionMs: () => audio.positionMs, subscribePosition: () => () => undefined },
}));

afterEach(() => {
  audio.positionMs = null;
  cleanup();
  // biome-ignore lint/suspicious/noDocumentCookie: limpa a preferência entre os testes
  document.cookie = 'word-colors=; max-age=0; path=/';
});

function ColorsScreen() {
  const [on, setOn] = useWordColors();
  return <WordColorsToggle on={on} onChange={setOn} />;
}

const sentence = (n: number, original: string, timed = true): StudySentence => ({
  id: `s${n}`,
  original,
  endsParagraph: true,
  translation: '',
  note: '',
  startMs: timed ? n * 1000 : null,
  endMs: timed ? n * 1000 + 900 : null,
  inCards: false,
});

const SENTENCES = [sentence(1, 'The cat ran.'), sentence(2, 'A dog sat.'), sentence(3, 'No time here.', false)];

const word = (term: string, status: Word['status'], baseTerm: string | null = null, meaning = ''): Word => ({
  term,
  status,
  baseTerm,
  meaning,
});

const WORDS = [
  word('the', 'known'),
  word('cat', 'new'),
  word('ran', 'learning'),
  word('a', 'known'),
  word('dog', 'ignored'),
  word('sat', 'new'),
  word('no', 'new'),
  word('time', 'new'),
  word('here', 'new'),
];

function reading(colors: Partial<ReadingColors> | null, litIndex: number | null = null) {
  const onPick = vi.fn();
  const onWord = vi.fn();
  const node = (lit: number | null, words: readonly Word[] = WORDS) => (
    <Reading
      sentences={SENTENCES}
      language="en"
      litIndex={lit}
      loopIndex={null}
      onPick={onPick}
      scroller={{ current: null }}
      colors={
        colors === null
          ? undefined
          : {
              tokens: tokensOf(SENTENCES, 'en'),
              words: wordsByTerm(words),
              shownIndex: lit ?? 0,
              open: null,
              onWord,
              ...colors,
            }
      }
    />
  );
  const view = render(node(litIndex));
  return { ...view, node, onPick, onWord };
}

const el = (text: string) => screen.getByText(text, { selector: '[data-word]' });

describe('Praticar com cores', () => {
  it('desligadas, a frase é o botão de sempre e não há palavras', () => {
    const { container } = reading(null);
    expect(screen.getByRole('button', { name: 'The cat ran.' }).textContent).toBe('The cat ran.');
    expect(container.querySelector('[data-word]')).toBeNull();
  });

  it('cada palavra leva a marca do status, e o texto continua o mesmo', () => {
    const { container } = reading({});
    for (const [text, status] of [
      ['cat', 'new'],
      ['ran', 'learning'],
      ['dog', 'ignored'],
    ] as const) {
      for (const name of WORD_MARK[status].split(' ')) expect(el(text).className).toContain(name);
    }
    expect(el('The').className).not.toContain('underline');
    expect(container.querySelector('[data-line="0"]')?.textContent).toBe('The cat ran. ');
  });

  it('clicar na palavra abre o quadro sem tocar; fora dela toca a frase', async () => {
    const { onPick, onWord, container } = reading({});
    await userEvent.click(el('cat'));
    expect(onWord).toHaveBeenCalledWith(expect.objectContaining({ sentence: 0, at: 4, term: 'cat' }));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector('[data-sentence="1"]') as Element);
    expect(onPick).toHaveBeenCalledWith(1);
  });

  it('o botão da frase mantém o nome, o Tab e a marca da atual, e toca', async () => {
    const { onPick } = reading({}, 1);
    const play = screen.getByRole('button', { name: 'A dog sat.' });
    expect(play.getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: 'The cat ran.' }).getAttribute('aria-current')).toBeNull();
    play.focus();
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledWith(1);
  });

  it('só a frase do rodapé dá Tab às palavras, e Enter abre o quadro', async () => {
    const { onWord } = reading({ shownIndex: 1 });
    expect(el('dog').tabIndex).toBe(0);
    expect(el('cat').tabIndex).toBe(-1);
    expect(el('time').tabIndex).toBe(-1);
    el('dog').focus();
    await userEvent.keyboard('{Enter}');
    expect(onWord).toHaveBeenCalledWith(expect.objectContaining({ sentence: 1, term: 'dog' }));
  });

  it('frase sem tempo não toca, mas as palavras abrem', async () => {
    const { onPick, onWord } = reading({});
    await userEvent.click(el('time'));
    expect(onWord).toHaveBeenCalledWith(expect.objectContaining({ sentence: 2, term: 'time' }));
    fireEvent.click(document.querySelector('[data-line="2"]') as Element);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('trocar a frase que toca não troca os nós das palavras; trocar o status recolore', () => {
    const { rerender, node } = reading({}, 0);
    const cat = el('cat');
    rerender(node(1));
    expect(el('cat')).toBe(cat);
    rerender(node(1, [...WORDS.filter((item) => item.term !== 'cat'), word('cat', 'ignored')]));
    expect(el('cat').className).toContain('decoration-dotted');
  });

  it('passa no axe', async () => {
    const { container } = reading({});
    expect((await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
  });
});

describe('botão das cores', () => {
  it('nasce ligado e é lembrado no aparelho', async () => {
    const first = render(<ColorsScreen />);
    const toggle = () => screen.getByRole('switch', { name: 'Cores das palavras' });
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    await userEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    first.unmount();
    render(<ColorsScreen />);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    await userEvent.click(screen.getByRole('button', { name: 'Cores das palavras' }));
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });
});

describe('quadro da palavra', () => {
  const props = (overrides: Partial<WordPanelProps> = {}): WordPanelProps => ({
    word: word('am', 'known', 'be', 'sou'),
    unit: word('be', 'known', null, 'ser'),
    times: 9,
    texts: 1,
    onStatus: vi.fn(),
    onMeaning: vi.fn(),
    listenBlocked: null,
    onListen: vi.fn(),
    ...overrides,
  });

  async function open(phone: boolean, overrides: Partial<WordPanelProps> = {}) {
    const anchor = document.createElement('button');
    document.body.append(anchor);
    const onClose = vi.fn();
    const given = props(overrides);
    const view = render(<WordPanel {...given} anchor={anchor} phone={phone} onClose={onClose} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    return { ...view, anchor, onClose, given };
  }

  // A ponta é o último focável que houver: o link do dicionário quando o quadro o tem, o último botão quando não.
  it.each([
    ['com o link do dicionário', true],
    ['sem o link', false],
  ])('popover %s: o Tab só fecha nas pontas, nas duas direções', async (_name, linked) => {
    const overrides = {
      onGroup: vi.fn(),
      dictionary: linked ? <a href="#dicionario">Ver no dicionário</a> : undefined,
    };
    const name = linked ? 'Ver no dicionário' : /Agrupar com/;
    const role = linked ? 'link' : 'button';

    const forward = await open(false, overrides);
    const last = screen.getByRole(role, { name });
    if (linked) {
      screen.getByRole('button', { name: /Agrupar com/ }).focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(last);
      expect(forward.onClose).not.toHaveBeenCalled();
    }
    last.focus();
    await userEvent.tab();
    expect(forward.onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(forward.anchor);
    forward.unmount();
    forward.anchor.remove();

    const back = await open(false, overrides);
    screen.getByRole(role, { name }).focus();
    await userEvent.tab({ shift: true });
    expect(back.onClose).not.toHaveBeenCalled();
    screen.getByRole('dialog').focus();
    await userEvent.tab({ shift: true });
    expect(back.onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(back.anchor);
  });

  it.each([
    ['popover', false],
    ['gaveta', true],
  ])('%s: mostra a forma, o significado da base e as contagens, e Esc devolve o foco', async (_name, phone) => {
    const { anchor, onClose, unmount } = await open(phone);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('am · forma de be');
    expect(dialog.textContent).toContain('9 vezes neste texto · 1 texto');
    expect((screen.getByLabelText('Significado') as HTMLInputElement).value).toBe('ser');
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
    unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(document.activeElement).toBe(anchor);
    anchor.remove();
  });

  it('muda o status, ouve a frase e diz por que não dá para ouvir', async () => {
    const first = await open(false);
    await userEvent.click(screen.getByRole('button', { name: 'Ignorada' }));
    expect(first.given.onStatus).toHaveBeenCalledWith('ignored');
    await userEvent.click(screen.getByRole('button', { name: 'Ouvir desta frase' }));
    expect(first.given.onListen).toHaveBeenCalled();
    cleanup();
    const second = await open(false, { listenBlocked: 'Esta frase ainda não tem tempo.' });
    await userEvent.click(screen.getByRole('button', { name: 'Ouvir desta frase' }));
    expect(second.given.onListen).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain('Esta frase ainda não tem tempo.');
    first.anchor.remove();
    second.anchor.remove();
  });
});

describe('troca de frase num texto longo', () => {
  // Cada frase lida diz que a sua linha (ou o seu segmento) foi redesenhada.
  function watched(count: number) {
    const drawn = new Set<number>();
    const sentences = Array.from({ length: count }, (_, index) => {
      const value = sentence(index + 1, `The cat ran ${index}.`);
      return Object.defineProperty(value, 'original', {
        get() {
          drawn.add(index);
          return `The cat ran ${index}.`;
        },
      });
    });
    return { drawn, sentences };
  }

  it.each([
    ['com cores', true],
    ['sem cores', false],
  ])('só redesenha a frase que sai e a que entra, %s', (_, colored) => {
    const { drawn, sentences } = watched(6);
    const tokens = tokensOf(sentences, 'en');
    const words = wordsByTerm(WORDS);
    const onPick = vi.fn();
    const node = (lit: number) => (
      <Reading
        sentences={sentences}
        language="en"
        litIndex={lit}
        loopIndex={null}
        onPick={onPick}
        scroller={{ current: null }}
        // Objeto novo a cada desenho, como na tela.
        colors={colored ? { tokens, words, shownIndex: lit, open: null, onWord: vi.fn() } : undefined}
      />
    );
    const view = render(node(1));
    drawn.clear();
    view.rerender(node(2));
    expect([...drawn].sort()).toEqual([1, 2]);
  });

  it('a barra de baixo também', () => {
    const { drawn, sentences } = watched(6);
    const onPick = vi.fn();
    const node = (lit: number) => (
      <SentenceTrack sentences={sentences} litIndex={lit} loopIndex={null} onPick={onPick} />
    );
    const view = render(node(1));
    drawn.clear();
    view.rerender(node(2));
    expect([...drawn].sort()).toEqual([1, 2]);
  });
});

describe('frase e palavra sempre em dia', () => {
  const THREE = [sentence(1, 'The cat ran.'), sentence(2, 'A dog sat.'), sentence(3, 'No time.')];
  const tokens = tokensOf(THREE, 'en');
  const words = wordsByTerm(WORDS);
  const scroller: { current: HTMLDivElement | null } = { current: null };

  function screenOf(lit: number, colored = true, open: ReadingColors['open'] = null) {
    return (
      <div data-practice="">
        <Reading
          sentences={THREE}
          language="en"
          litIndex={lit}
          loopIndex={null}
          onPick={vi.fn()}
          scroller={scroller}
          colors={colored ? { tokens, words, shownIndex: lit, open, onWord: vi.fn() } : undefined}
        />
      </div>
    );
  }
  const line = (index: number) => document.querySelector<HTMLElement>(`[data-sentence="${index}"]`) as HTMLElement;
  const dimmed = () => THREE.map((_, index) => line(index).className.includes('text-[color-mix'));

  it('a frase que passa a lida esmaece, e a que volta a não lida deixa de estar', () => {
    const view = render(screenOf(0));
    // O pulo da primeira à última: a do meio só muda de não lida para lida.
    view.rerender(screenOf(2));
    expect(dimmed()).toEqual([true, true, false]);
    view.rerender(screenOf(0));
    expect(dimmed()).toEqual([false, false, false]);
  });

  it('o quadro aberto marca a palavra, e fechado desmarca', () => {
    const view = render(screenOf(0));
    const expanded = () => document.querySelector('[data-word][aria-expanded="true"]')?.textContent;
    view.rerender(screenOf(0, true, { sentence: 1, at: 2 }));
    expect(expanded()).toBe('dog');
    view.rerender(screenOf(0));
    expect(expanded()).toBeUndefined();
  });

  it('ligar ou desligar as cores mantém o preenchimento da frase que toca', () => {
    // Metade da frase 2 (de 2000 a 2900 ms), com o áudio parado ali: nada mais repinta.
    audio.positionMs = 2450;
    const view = render(screenOf(1, false));
    expect(line(1).style.getPropertyValue('--p')).toBe('0.5');
    view.rerender(screenOf(1, true));
    expect(line(1).style.getPropertyValue('--p')).toBe('0.5');
    view.rerender(screenOf(1, false));
    expect(line(1).style.getPropertyValue('--p')).toBe('0.5');
  });
});
