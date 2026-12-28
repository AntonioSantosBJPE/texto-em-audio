import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { StudySentence } from '@/domain/study';
import { Dock, type DockProps } from './practice-parts';

const noop = () => undefined;
const sentence = (id: string, translation: string): StudySentence => ({
  id,
  original: id,
  endsParagraph: false,
  translation,
  note: '',
  startMs: 0,
  endMs: 1000,
  inCards: false,
});
const sentences = [sentence('a', 'Uma tradução.'), sentence('b', '  ')];

function dock(shownIndex: number, translated: boolean) {
  return render(
    <Dock
      sentences={sentences}
      translationLanguage="pt-BR"
      litIndex={null}
      shownIndex={shownIndex}
      loopIndex={null}
      durationMs={2000}
      playing={false}
      busy={false}
      rate={1}
      onPick={noop}
      onToggle={noop}
      onPrevious={noop}
      onNext={noop}
      onLoop={noop}
      onRate={noop}
      translated={translated}
      onTranslated={noop}
    />,
  );
}

afterEach(cleanup);

describe('4.6: faixa da tradução', () => {
  it('mostra a tradução da frase atual, no idioma dela, só quando aberta', () => {
    dock(0, false);
    expect(screen.queryByRole('region', { name: 'Tradução da frase' })).toBeNull();
    cleanup();
    dock(0, true);
    const strip = screen.getByRole('region', { name: 'Tradução da frase' });
    expect(strip.textContent).toBe('Uma tradução.');
    expect(strip.getAttribute('lang')).toBe('pt-BR');
  });

  it('C-03: frase sem tradução mostra o aviso, em português', () => {
    dock(1, true);
    const strip = screen.getByRole('region', { name: 'Tradução da frase' });
    expect(strip.textContent).toBe('Esta frase não tem tradução.');
    expect(strip.getAttribute('lang')).toBeNull();
  });
});

const props: Omit<DockProps, 'translated' | 'onTranslated'> = {
  sentences,
  translationLanguage: 'pt-BR',
  litIndex: null,
  shownIndex: 0,
  loopIndex: null,
  durationMs: 2000,
  playing: false,
  busy: false,
  rate: 1,
  onPick: noop,
  onToggle: noop,
  onPrevious: noop,
  onNext: noop,
  onLoop: noop,
  onRate: noop,
};
// A tecla T é da tela: aqui ela só vira o estado, com o foco onde estiver.
function Screen() {
  const [translated, setTranslated] = useState(true);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: só o teste
    <div onKeyDown={(event) => event.key === 't' && setTranslated((shown) => !shown)}>
      <Dock {...props} translated={translated} onTranslated={noop} />
    </div>
  );
}

describe('4.6: foco ao fechar a faixa', () => {
  it('com o foco na faixa, fechar leva o foco ao botão "Mostrar tradução"', () => {
    render(<Screen />);
    const strip = screen.getByRole('region', { name: 'Tradução da frase' });
    strip.focus();
    fireEvent.keyDown(strip, { key: 't' });
    expect(screen.queryByRole('region', { name: 'Tradução da frase' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mostrar tradução' }));
  });
});
