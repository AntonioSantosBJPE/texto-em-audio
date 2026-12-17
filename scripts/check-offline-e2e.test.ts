import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkOfflineE2e } from './check-offline-e2e';

const check = (source: string, path = 'e2e/demo-falha.e2e.ts') => checkOfflineE2e([{ path, source }]);

describe('e2e de falha com a rede toda fora', () => {
  it('reprova *-falha.e2e.ts sem setOffline, dizendo o arquivo e o que falta', () => {
    const errors = check(`await page.route('**', (r) => r.abort('failed'));`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^e2e\/demo-falha\.e2e\.ts: falta .*setOffline\(true\)/);
  });

  it('aprova quando chama context.setOffline(true)', () => {
    expect(check(`await context.setOffline(true);`)).toEqual([]);
  });

  it('não aceita setOffline(false), nem o nome só em comentário', () => {
    expect(check(`await context.setOffline(false);`)).toHaveLength(1);
    expect(check(`// context.setOffline(true)\n/* context.setOffline(true) */`)).toHaveLength(1);
  });

  it('aprova a chamada ao lado de um padrão com `**/` em texto', () => {
    expect(check(`await page.route('**/_serverFn/**', h);\nawait context.setOffline(true);`)).toEqual([]);
  });

  it('aprova o helper compartilhado goOfflineOnTextRead, mas não só o import dele', () => {
    expect(check(`await goOfflineOnTextRead(page, context, id);`)).toEqual([]);
    expect(check(`import { goOfflineOnTextRead } from './support/offline';`)).toHaveLength(1);
  });

  it('ignora e2e que não é de falha', () => {
    expect(check(`await page.goto('/');`, 'e2e/hoje.e2e.ts')).toEqual([]);
  });

  it('aprova o hoje-falha atual do repositório', () => {
    const path = 'e2e/hoje-falha.e2e.ts';
    expect(check(readFileSync(path, 'utf8'), path)).toEqual([]);
  });
});
