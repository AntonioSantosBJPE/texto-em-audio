import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { RetryButton } from '@/shared/components/retry-button';

afterEach(cleanup);

it('mostra "Tentar de novo" como botão e chama onClick', async () => {
  const onClick = vi.fn();
  render(<RetryButton onClick={onClick} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('repassa o ref para o botão, para quem devolve o foco a ele', () => {
  const ref = createRef<HTMLButtonElement>();
  render(<RetryButton ref={ref} onClick={() => {}} />);
  expect(ref.current).toBe(screen.getByRole('button', { name: 'Tentar de novo' }));
  ref.current?.focus();
  expect(document.activeElement).toBe(ref.current);
});

it('repassa onFocus e onBlur', async () => {
  const onFocus = vi.fn();
  const onBlur = vi.fn();
  render(<RetryButton onClick={() => {}} onFocus={onFocus} onBlur={onBlur} />);
  const user = userEvent.setup();
  await user.tab();
  expect(onFocus).toHaveBeenCalledTimes(1);
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it('repassa data-*, id e className', () => {
  render(<RetryButton id="audio-retry" data-mini-retry="" className="max-desk:min-h-11" onClick={() => {}} />);
  const button = screen.getByRole('button', { name: 'Tentar de novo' });
  expect(button.id).toBe('audio-retry');
  expect(button.hasAttribute('data-mini-retry')).toBe(true);
  expect(button.className).toContain('max-desk:min-h-11');
});
