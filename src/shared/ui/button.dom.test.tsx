import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { Button } from '@/shared/ui/button';

afterEach(cleanup);

it('renderiza as quatro variantes e passa no axe', async () => {
  const { container } = render(
    <div>
      <Button>Salvar</Button>
      <Button variant="outline">Cancelar</Button>
      <Button variant="ghost">Mais</Button>
      <Button variant="destructive">Excluir</Button>
    </div>,
  );
  expect(screen.getAllByRole('button')).toHaveLength(4);
  expect(await axeViolations(container)).toEqual([]);
});

it('responde a Enter e Espaço com o foco por Tab', async () => {
  const onClick = vi.fn();
  const user = userEvent.setup();
  render(<Button onClick={onClick}>Salvar</Button>);
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Salvar' }));
  await user.keyboard('{Enter}');
  await user.keyboard(' ');
  expect(onClick).toHaveBeenCalledTimes(2);
});

it('desabilitado não dispara', async () => {
  const onClick = vi.fn();
  const user = userEvent.setup();
  render(
    <Button disabled onClick={onClick}>
      Salvar
    </Button>,
  );
  await user.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(onClick).not.toHaveBeenCalled();
});

it('só a variante primária usa o caqui', () => {
  render(
    <div>
      <Button>a</Button>
      <Button variant="outline">b</Button>
      <Button variant="ghost">c</Button>
      <Button variant="destructive">d</Button>
    </div>,
  );
  const usesPrimary = screen.getAllByRole('button').map((button) => /(^|\s)bg-primary(\s|$)/.test(button.className));
  expect(usesPrimary).toEqual([true, false, false, false]);
});
