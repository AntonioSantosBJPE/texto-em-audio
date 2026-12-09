import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { NumberStepper } from '@/shared/components/number-stepper';
import { axeViolations } from '@/shared/lib/test/axe';

afterEach(cleanup);

function Goal({ start, onChange }: { start: number; onChange?: (value: number) => void }) {
  const [value, setValue] = useState(start);
  return (
    <NumberStepper
      label="Meta diária"
      value={value}
      min={5}
      max={180}
      step={5}
      format={(v) => `${v} min`}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

it('Mais e Menos andam um passo e mostram o valor formatado', async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<Goal start={20} onChange={onChange} />);
  expect(screen.getByText('20 min')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Mais' }));
  await user.click(screen.getByRole('button', { name: 'Mais' }));
  await user.click(screen.getByRole('button', { name: 'Menos' }));
  expect(onChange.mock.calls.map(([value]) => value)).toEqual([25, 30, 25]);
  expect(screen.getByText('25 min')).toBeTruthy();
});

it('desabilita Menos no mínimo e Mais no máximo', () => {
  const { unmount } = render(<Goal start={5} />);
  expect((screen.getByRole('button', { name: 'Menos' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Mais' }) as HTMLButtonElement).disabled).toBe(false);
  unmount();
  render(<Goal start={180} />);
  expect((screen.getByRole('button', { name: 'Mais' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Menos' }) as HTMLButtonElement).disabled).toBe(false);
});

it('funciona por teclado e passa no axe', async () => {
  const onChange = vi.fn();
  const user = userEvent.setup();
  const { container } = render(<Goal start={20} onChange={onChange} />);
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menos' }));
  await user.keyboard('{Enter}');
  await user.tab();
  await user.keyboard(' ');
  expect(onChange.mock.calls.map(([value]) => value)).toEqual([15, 20]);
  expect(screen.getByRole('group', { name: 'Meta diária' })).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
});
