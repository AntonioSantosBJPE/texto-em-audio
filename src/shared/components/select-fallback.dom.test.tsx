import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SelectFallback } from '@/shared/components/select-fallback';

it('o fallback do servidor mostra o valor salvo e não escreve atributo style', () => {
  const html = renderToString(<SelectFallback label="Espanhol" ariaLabel="Idioma dos textos" />);
  expect(html).toContain('Espanhol');
  expect(html).not.toContain('style=');
});
