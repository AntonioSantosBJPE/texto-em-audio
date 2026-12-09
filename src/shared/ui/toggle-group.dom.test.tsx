import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';

afterEach(cleanup);

function Speed({ onValueChange }: { onValueChange?: (value: string[]) => void }) {
  return (
    <ToggleGroup defaultValue={['1']} aria-label="Velocidade" onValueChange={(value) => onValueChange?.(value)}>
      <ToggleGroupItem value="0.75">0,75x</ToggleGroupItem>
      <ToggleGroupItem value="1">1x</ToggleGroupItem>
      <ToggleGroupItem value="1.5">1,5x</ToggleGroupItem>
    </ToggleGroup>
  );
}

it('renderiza com o item inicial marcado e passa no axe', async () => {
  const { container } = render(<Speed />);
  expect(screen.getByRole('button', { name: '1x' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: '1,5x' }).getAttribute('aria-pressed')).toBe('false');
  expect(await axeViolations(container)).toEqual([]);
});

it('Tab entra no grupo, setas movem o foco e Enter marca', async () => {
  const onValueChange = vi.fn();
  const user = userEvent.setup();
  render(<Speed onValueChange={onValueChange} />);
  const item = screen.getByRole('button', { name: '1,5x' });
  await user.tab();
  await user.keyboard('{ArrowRight}{ArrowRight}');
  expect(document.activeElement).toBe(item);
  await user.keyboard('{Enter}');
  expect(onValueChange).toHaveBeenLastCalledWith(['1.5']);
  expect(item.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: '1x' }).getAttribute('aria-pressed')).toBe('false');
});
