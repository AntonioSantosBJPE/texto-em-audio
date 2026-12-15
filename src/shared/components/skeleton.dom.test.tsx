import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

afterEach(cleanup);

it('SkeletonStatus é uma região de status ocupada, com o rótulo dado', () => {
  render(
    <SkeletonStatus label="Carregando o texto">
      <SkeletonBlock size="h-4 w-2/5" />
    </SkeletonStatus>,
  );
  const status = screen.getByRole('status', { name: 'Carregando o texto' });
  expect(status.getAttribute('aria-busy')).toBe('true');
  expect(status.querySelectorAll('i')).toHaveLength(1);
});

it('SkeletonBlock aplica o tamanho por classe, nunca por style', () => {
  const { container } = render(<SkeletonBlock size="h-[84px] w-full" />);
  const block = container.querySelector('i');
  expect(block?.className).toContain('h-[84px] w-full');
  expect(block?.className).toContain('bg-muted');
  expect(block?.hasAttribute('style')).toBe(false);
});
