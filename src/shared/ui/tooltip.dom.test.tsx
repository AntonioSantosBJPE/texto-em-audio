import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/ui/tooltip';

afterEach(cleanup);

function Example() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<button type="button" />}>Textos</TooltipTrigger>
        <TooltipContent>Lista de textos</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

it('fechado não mostra a dica e passa no axe', async () => {
  const { container } = render(<Example />);
  expect(screen.queryByText('Lista de textos')).toBeNull();
  expect(await axeViolations(container)).toEqual([]);
});

it('o foco por teclado abre a dica e Esc fecha', async () => {
  const user = userEvent.setup();
  render(<Example />);
  await user.tab();
  expect(await screen.findByText('Lista de textos')).toBeTruthy();
  const trigger = screen.getByRole('button', { name: 'Textos' });
  expect(document.activeElement).toBe(trigger);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByText('Lista de textos')).toBeNull());
  expect(document.activeElement).toBe(trigger);
});
