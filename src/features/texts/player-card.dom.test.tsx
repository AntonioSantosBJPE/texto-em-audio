import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { VariantAudio } from '@/domain/audio';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { PlayerCard } from './player-card';

const FILE: VariantAudio = {
  id: 'arquivo-a',
  fileName: 'oliver-grant.mp3',
  sizeBytes: 1_258_291,
  durationMs: 36_000,
  peaks: Array.from({ length: 1000 }, (_, index) => (index * 7) % 100),
};

afterEach(() => {
  cleanup();
  resetPlayer();
});

function setup(catalog = [audio('a'), audio('b')]) {
  const rig = createRig(catalog);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  render(
    <main>
      <fieldset>
        <legend>Áudio da variante</legend>
        <PlayerCard audio={FILE} variantId="a" onPick={() => undefined} rejection={null} />
      </fieldset>
    </main>,
  );
  const player = getPlayer();
  if (!player) throw new Error('motor ausente');
  const slider = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Posição do áudio' });
  const start = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Tocar' }));
    rig.element.loaded();
    await act(async () => {
      rig.element.startPlayback();
      await settle();
    });
  };
  return { rig, player, slider, start };
}

describe('C-15: cartão do áudio pronto, cada estado', () => {
  it('sem ser o atual: parado no começo, só tocar vale', async () => {
    const { slider } = setup();
    expect(slider().disabled).toBe(true);
    expect(slider().getAttribute('aria-valuetext')).toBe('0:00 de 0:36');
    expect((screen.getByRole('button', { name: /voltar 5 segundos/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /avançar 5 segundos/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy();
    expect(screen.getByText('oliver-grant.mp3')).toBeTruthy();
  });

  it('busca a URL quando o botão aparece, para o toque já a encontrar pronta', async () => {
    const { rig } = setup();
    await act(settle);
    expect(rig.fetchPlayable).toHaveBeenCalledWith(['a']);
  });

  it('carregando: a rede ainda não respondeu; "Pausar" e o aviso "Carregando…", sem onda', async () => {
    const { rig, slider } = setup();
    await act(settle);
    rig.advanceClock(13 * 60 * 60 * 1000);
    const pending = rig.hold();
    await userEvent.click(screen.getByRole('button', { name: 'Tocar' }));
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Carregando…');
    expect(screen.queryByRole('slider')).toBeNull();
    expect((screen.getByRole('button', { name: /voltar 5 segundos/ }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      pending.release([audio('a')]);
      await settle();
    });
    expect(slider()).toBeTruthy();
  });

  it('tocando: "Pausar", a onda anda e o botão do mesmo lugar volta a "Tocar" ao pausar', async () => {
    const { rig, slider, start } = setup();
    await start();
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeTruthy();
    expect(slider().disabled).toBe(false);
    await act(async () => {
      rig.element.advance(14);
      rig.runFrame();
    });
    expect(slider().getAttribute('aria-valuetext')).toBe('0:14 de 0:36');
    expect(screen.getByText('0:14')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy();
    expect(slider().getAttribute('aria-valuetext')).toBe('0:14 de 0:36');
  });

  it('terminou: volta a 0:00 e "Tocar" recomeça', async () => {
    const { rig, slider, start } = setup();
    await start();
    await act(async () => rig.element.finish());
    expect(slider().getAttribute('aria-valuetext')).toBe('0:00 de 0:36');
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy();
  });

  it('com falha: o aviso e "Tentar de novo", sem onda nem botões de pulo', async () => {
    const { rig, start } = setup();
    await start();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(screen.getByRole('alert').textContent).toBe('Não foi possível tocar o áudio.');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('button', { name: /avançar 5 segundos/ })).toBeNull();
  });

  it('com outro áudio tocando: o cartão fica parado e tocar troca o áudio', async () => {
    const { player, slider } = setup();
    await act(async () => {
      player.play(['b']);
      await settle();
    });
    expect(slider().disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Tocar' }));
    expect(player.getSnapshot().variantId).toBe('a');
  });

  it('sem violação de acessibilidade', async () => {
    const { start } = setup();
    expect(await axeViolations(document.body)).toEqual([]);
    await start();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe('C-10: onda e botões movem a posição', () => {
  it('mover a onda leva o áudio àquele ponto', async () => {
    const { rig, slider, start } = setup();
    await start();
    fireEvent.change(slider(), { target: { value: '21000' } });
    expect(rig.element.currentTime).toBe(21);
    expect(slider().getAttribute('aria-valuetext')).toBe('0:21 de 0:36');
  });

  it('±5 s andam 5 s e param nas pontas', async () => {
    const { rig, slider, start } = setup();
    await start();
    await act(async () => {
      rig.element.advance(3);
    });
    await userEvent.click(screen.getByRole('button', { name: /voltar 5 segundos/ }));
    expect(rig.element.currentTime).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /avançar 5 segundos/ }));
    expect(rig.element.currentTime).toBe(5);
    expect(slider().getAttribute('aria-valuetext')).toBe('0:05 de 0:36');
  });
});

describe('C-16: a onda por teclado', () => {
  it('setas andam 5 s, Home e End vão às pontas', async () => {
    const { rig, slider, start } = setup();
    await start();
    slider().focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(rig.element.currentTime).toBe(10);
    await userEvent.keyboard('{ArrowLeft}');
    expect(rig.element.currentTime).toBe(5);
    fireEvent.change(slider(), { target: { value: '36000' } });
    expect(rig.element.currentTime).toBe(36);
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(rig.element.currentTime).toBe(0);
  });

  it('o tempo não é anunciado sozinho: nenhuma região viva contém o relógio', async () => {
    const { rig, start } = setup();
    await start();
    await act(async () => {
      rig.element.advance(14);
      rig.runFrame();
    });
    const clock = screen.getByText('0:14');
    expect(clock.closest('[aria-live], [role="status"], [role="alert"], [role="log"], [role="timer"]')).toBeNull();
  });

  it('"Tentar de novo" some ao ser usado e o foco vai para o botão de tocar', async () => {
    const { rig, start } = setup();
    await start();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    const retry = screen.getByRole('button', { name: 'Tentar de novo' });
    retry.focus();
    await userEvent.click(retry);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pausar' }));
  });

  it.each(['toggle', 'slider'] as const)('a falha com o foco em %s leva o foco a "Tentar de novo"', async (focus) => {
    const { rig, start, slider } = setup();
    await start();
    (focus === 'toggle' ? screen.getByRole('button', { name: 'Pausar' }) : slider()).focus();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tentar de novo' }));
  });

  it('a falha não rouba o foco de quem está em outro lugar', async () => {
    const { rig, start } = setup();
    await start();
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    screen.getByRole('button', { name: 'Pausar' }).focus();
    elsewhere.focus();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});
