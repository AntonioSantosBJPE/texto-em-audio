import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveItem, type PlayableText, removeAt } from '@/domain/playlist';
import { axeViolations } from '@/shared/lib/test/axe';
import { playable } from './ouvir-test-utils';
import { QueueList } from './queue-list';

afterEach(cleanup);

const initial = [playable(14, 'done'), playable(9, 'mastering'), playable(4, 'done'), playable(1, 'practicing')];

type Props = {
  reorderable?: boolean;
  phone?: boolean;
  editing?: boolean;
  currentIndex?: number;
  items?: PlayableText[];
  onNoNeighbor?: () => void;
};

// A lista com o estado que a tela tem: quem a usa devolve a lista editada.
function Harness({ reorderable = true, phone = false, editing = false, currentIndex = -1, ...rest }: Props) {
  const [items, setItems] = useState<PlayableText[]>(rest.items ?? initial);
  // Como no motor: quem toca é o mesmo texto, mude a posição ou não.
  const [playingId] = useState(items[currentIndex]?.variantId);
  return (
    <QueueList
      items={items}
      currentIndex={items.findIndex((item) => item.variantId === playingId)}
      reorderable={reorderable}
      phone={phone}
      editing={editing}
      onRemove={(index) => setItems((list) => removeAt(list, index))}
      onMove={(from, to) => setItems((list) => moveItem(list, from, to))}
      onNoNeighbor={rest.onNoNeighbor ?? (() => {})}
    />
  );
}

const titles = () => screen.getAllByRole('listitem').map((item) => within(item).getByRole('heading').textContent);

describe('selo da fase nas linhas', () => {
  it('o computador mostra o selo; o celular, só número, título e tempo', () => {
    const { rerender } = render(<Harness />);
    expect(screen.getAllByText('Praticando')).toHaveLength(1);
    rerender(<Harness phone />);
    expect(screen.queryByText('Praticando')).toBeNull();
    expect(screen.queryByText('Concluído')).toBeNull();
  });
});

describe('C-03: a lista da fila', () => {
  it('× tira o texto', async () => {
    render(<Harness />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tirar o texto 009 da fila' }));
    expect(titles()).toEqual(['Texto 14', 'Texto 4', 'Texto 1']);
  });

  it('Alt+↓ e Alt+↑ movem uma posição, o foco fica no mesmo item e a mudança é anunciada', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const grip = () => screen.getByRole('button', { name: 'Reordenar o texto 014' });
    grip().focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(titles()).toEqual(['Texto 9', 'Texto 14', 'Texto 4', 'Texto 1']);
    expect(document.activeElement).toBe(grip());
    expect(screen.getByRole('status').textContent).toBe('Texto 014 na posição 2 de 4');
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(titles()).toEqual(['Texto 14', 'Texto 9', 'Texto 4', 'Texto 1']);
    expect(document.activeElement).toBe(grip());
  });

  it('as setas sem Alt não movem; no primeiro item Alt+↑ não faz nada', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    screen.getByRole('button', { name: 'Reordenar o texto 014' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(titles()).toEqual(['Texto 14', 'Texto 9', 'Texto 4', 'Texto 1']);
  });

  it('arrastar e soltar reordena', () => {
    render(<Harness />);
    const rows = screen.getAllByRole('listitem');
    fireEvent.dragStart(rows[3] as HTMLElement);
    fireEvent.dragOver(rows[0] as HTMLElement);
    fireEvent.drop(rows[0] as HTMLElement);
    expect(titles()).toEqual(['Texto 1', 'Texto 14', 'Texto 9', 'Texto 4']);
  });

  it('soltar sem ter começado a arrastar aqui (outro arquivo, texto) não muda a fila', () => {
    render(<Harness />);
    const rows = screen.getAllByRole('listitem');
    fireEvent.drop(rows[1] as HTMLElement);
    expect(titles()).toEqual(['Texto 14', 'Texto 9', 'Texto 4', 'Texto 1']);
  });

  it('o item que toca não tem × e fica marcado', () => {
    render(<Harness currentIndex={1} />);
    const current = screen.getByRole('listitem', { current: true });
    expect(within(current).getByRole('heading').textContent).toBe('Texto 9');
    expect(within(current).queryByRole('button', { name: /^Tirar/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Tirar/ })).toHaveLength(3);
  });

  it('desligada (embaralhar ligado, nada tocando): sem arrastar e sem Alt+setas; o × segue', async () => {
    render(<Harness reorderable={false} />);
    const user = userEvent.setup();
    const grip = screen.getByRole('button', { name: 'Reordenar o texto 014' });
    expect(grip.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getAllByRole('listitem').every((row) => row.getAttribute('draggable') !== 'true')).toBe(true);
    grip.focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(titles()).toEqual(['Texto 14', 'Texto 9', 'Texto 4', 'Texto 1']);
    await user.click(screen.getByRole('button', { name: 'Tirar o texto 004 da fila' }));
    expect(titles()).toEqual(['Texto 14', 'Texto 9', 'Texto 1']);
  });

  it('celular: sem editar, só leitura; editando, ×, subir e descer (e sem alça)', async () => {
    const { rerender } = render(<Harness phone />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<Harness phone editing />);
    expect(screen.queryByRole('button', { name: /^Reordenar/ })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Descer o texto 014' }));
    expect(titles()).toEqual(['Texto 9', 'Texto 14', 'Texto 4', 'Texto 1']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Descer o texto 014' }));
  });

  const removeButton = (label: string) => screen.getByRole('button', { name: `Tirar o texto ${label} da fila` });
  const removeByKeyboard = async (label: string) => {
    removeButton(label).focus();
    await userEvent.setup().keyboard('{Enter}');
  };

  it('C-06: tirar leva o foco ao "tirar" do seguinte; no último, ao do anterior', async () => {
    render(<Harness />);
    await removeByKeyboard('009');
    expect(document.activeElement).toBe(removeButton('004'));
    await removeByKeyboard('001');
    expect(document.activeElement).toBe(removeButton('004'));
  });

  it('C-06: o foco pula o que está tocando, para os dois lados', async () => {
    render(<Harness currentIndex={1} />);
    await removeByKeyboard('014');
    expect(document.activeElement).toBe(removeButton('004'));
    cleanup();
    render(<Harness currentIndex={2} />);
    await removeByKeyboard('001');
    expect(document.activeElement).toBe(removeButton('009'));
  });

  it('C-06: sem vizinho para tirar, avisa quem usa', async () => {
    const onNoNeighbor = vi.fn();
    render(<Harness items={initial.slice(0, 2)} currentIndex={0} onNoNeighbor={onNoNeighbor} />);
    await removeByKeyboard('009');
    expect(onNoNeighbor).toHaveBeenCalledOnce();
  });

  it('axe: computador e celular editando', async () => {
    const { container, rerender } = render(<Harness />);
    expect(await axeViolations(container)).toEqual([]);
    rerender(<Harness phone editing />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
