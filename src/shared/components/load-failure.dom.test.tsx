import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { LoadFailure } from '@/shared/components/load-failure';

afterEach(cleanup);

it('é um alerta com o título, a explicação e o botão que tenta de novo', async () => {
  const onRetry = vi.fn();
  render(<LoadFailure heading="Não foi possível carregar o texto" onRetry={onRetry} />);
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toContain('Não foi possível carregar o texto');
  expect(alert.textContent).toContain('Confira a conexão e tente de novo.');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

it('actions aparece dentro do alerta, depois do botão', () => {
  render(<LoadFailure heading="x" onRetry={() => {}} actions={<a href="/textos">Voltar para Textos</a>} />);
  const alert = screen.getByRole('alert');
  const retry = screen.getByRole('button', { name: 'Tentar de novo' });
  const back = screen.getByRole('link', { name: 'Voltar para Textos' });
  expect(alert.contains(back)).toBe(true);
  expect(retry.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('sem actions não há nada além do botão', () => {
  render(<LoadFailure heading="x" onRetry={() => {}} />);
  expect(screen.getByRole('alert').querySelectorAll('a')).toHaveLength(0);
});
