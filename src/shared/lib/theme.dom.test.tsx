import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseTheme, readThemeCookie, setTheme } from '@/shared/lib/theme';

const root = document.documentElement;

function stubSystem(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: dark && query.includes('dark') }));
}

beforeEach(() => {
  root.className = '';
  // biome-ignore lint/suspicious/noDocumentCookie: limpa o cookie entre testes
  document.cookie = 'theme=; path=/; max-age=0';
});
afterEach(() => vi.unstubAllGlobals());

it('dark grava o cookie e põe a classe sem recarregar', () => {
  stubSystem(false);
  setTheme('dark');
  expect(readThemeCookie(document.cookie)).toBe('dark');
  expect(root.classList.contains('dark')).toBe(true);
});

it('light grava o cookie e tira a classe', () => {
  stubSystem(true);
  root.classList.add('dark');
  setTheme('light');
  expect(readThemeCookie(document.cookie)).toBe('light');
  expect(root.classList.contains('dark')).toBe(false);
});

it('system grava o cookie e segue o esquema do sistema', () => {
  stubSystem(true);
  setTheme('system');
  expect(readThemeCookie(document.cookie)).toBe('system');
  expect(root.classList.contains('dark')).toBe(true);
  stubSystem(false);
  setTheme('system');
  expect(root.classList.contains('dark')).toBe(false);
});

it('valor desconhecido ou ausente vira system', () => {
  expect(parseTheme('roxo')).toBe('system');
  expect(parseTheme(undefined)).toBe('system');
  expect(readThemeCookie('a=1; b=2')).toBe('system');
});
