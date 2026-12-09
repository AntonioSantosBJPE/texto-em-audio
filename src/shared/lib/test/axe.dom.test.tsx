import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';

afterEach(cleanup);

it('o helper acusa botão sem nome acessível', async () => {
  const { container } = render(<button type="button" />);
  expect((await axeViolations(container)).some((v) => v.startsWith('button-name'))).toBe(true);
});
