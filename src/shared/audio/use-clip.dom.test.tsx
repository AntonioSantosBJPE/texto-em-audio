import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resetPlayer } from './player';
import { useClip } from './use-clip';

afterEach(() => {
  cleanup();
  resetPlayer();
});

function Row({ name }: { name: string }) {
  const clip = useClip({ id: name, variantId: 'v', startMs: 0, endMs: 1000 });
  return (
    <li>
      <button type="button" data-listen>
        Ouvir {name}
      </button>
      <button type="button" onClick={(event) => clip.retry(event.currentTarget.parentElement)}>
        Tentar na linha {name}
      </button>
      <button type="button" onClick={clip.retry}>
        Tentar {name}
      </button>
    </li>
  );
}

const rows = () =>
  render(
    <ul>
      <Row name="um" />
      <Row name="dois" />
    </ul>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const listen = (name: string) => screen.getByRole('button', { name: `Ouvir ${name}` });

describe('foco depois de tentar de novo', () => {
  it('vai para o "Ouvir" de dentro de onde se disse, não para o primeiro da página', () => {
    rows();
    press('Tentar na linha dois');
    expect(document.activeElement).toBe(listen('dois'));
  });

  it('usado direto como clique, vai para o primeiro "Ouvir" da tela', () => {
    rows();
    press('Tentar dois');
    expect(document.activeElement).toBe(listen('um'));
  });
});
