import { describe, expect, it } from 'vitest';
import { checkServerFns, type Exception } from './check-server-fns';

const FILE = 'src/features/demo/demo.server.ts';
const HEAD = `import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { z } from 'zod';
import { createCardInput } from './schemas';
`;

const check = (body: string, exceptions: Exception[] = [], head = HEAD) =>
  checkServerFns([{ path: FILE, source: `${head}\n${body}` }], exceptions);

describe('authed', () => {
  it('reprova server function sem middleware', () => {
    const errors = check(`export const ping = createServerFn().handler(async () => 'ok');`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^src\/features\/demo\/demo\.server\.ts:\d+ .*`ping`.*authed/);
  });

  it('reprova middleware que não contém authed', () => {
    const errors = check(`export const ping = createServerFn().middleware([logging]).handler(async () => 'ok');`);
    expect(errors).toHaveLength(1);
  });

  it('aprova com authed', () => {
    expect(check(`export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`)).toEqual([]);
  });

  it('reprova authed declarado no próprio arquivo', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nconst authed = {};\n`;
    const errors = check(
      `export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`,
      [],
      head,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/`ping`.*não vem de @\/server\/auth\/middleware/);
  });

  it('reprova authed importado de outro módulo', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nimport { authed } from './fake-auth';\n`;
    expect(
      check(`export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`, [], head),
    ).toHaveLength(1);
  });

  it('reprova authed importado com outro nome exportado', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nimport { other as authed } from '@/server/auth/middleware';\n`;
    expect(
      check(`export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`, [], head),
    ).toHaveLength(1);
  });

  it('aprova authed por import relativo ao módulo real', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nimport { authed } from '../../server/auth/middleware';\n`;
    expect(
      check(`export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`, [], head),
    ).toEqual([]);
  });

  it('aponta a linha da chamada', () => {
    const [error] = check(`\n\nexport const ping = createServerFn().handler(async () => 'ok');`);
    expect(error).toContain(':8 ');
  });
});

describe('validação de data', () => {
  it('reprova handler com data sem validador', () => {
    const errors = check(
      `export const f = createServerFn({ method: 'POST' }).middleware([authed]).handler(async ({ data }) => data);`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/usa `data` sem validar com Zod/);
  });

  it('aprova com schema declarado com z.', () => {
    expect(
      check(`export const f = createServerFn({ method: 'POST' })
        .middleware([authed])
        .validator(z.object({ id: z.string() }))
        .handler(async ({ data }) => data);`),
    ).toEqual([]);
  });

  it('aprova com schema importado de schemas.ts', () => {
    expect(
      check(`export const f = createServerFn({ method: 'POST' })
        .middleware([authed])
        .validator(createCardInput)
        .handler(async ({ data }) => data);`),
    ).toEqual([]);
  });

  it('aprova com schema local declarado com z.', () => {
    expect(
      check(`const input = z.object({ id: z.string() });
      export const f = createServerFn().middleware([authed]).validator(input).handler(async ({ data }) => data);`),
    ).toEqual([]);
  });

  it('aceita inputValidator, nome usado em versões novas do TanStack Start', () => {
    expect(
      check(`export const f = createServerFn()
        .middleware([authed])
        .inputValidator(z.string())
        .handler(async ({ data }) => data);`),
    ).toEqual([]);
  });

  it('reprova validador que não é schema Zod', () => {
    const errors = check(`export const f = createServerFn()
      .middleware([authed])
      .validator((input: unknown) => input as string)
      .handler(async ({ data }) => data);`);
    expect(errors).toHaveLength(1);
  });

  it('aprova handler sem data e sem validador', () => {
    expect(
      check(`export const f = createServerFn().middleware([authed]).handler(async ({ context }) => context.userId);`),
    ).toEqual([]);
    expect(check(`export const g = createServerFn().middleware([authed]).handler(async () => 1);`)).toEqual([]);
  });

  it('reprova parâmetro inteiro que lê data', () => {
    expect(
      check(`export const f = createServerFn().middleware([authed]).handler(async (ctx) => ctx.data);`),
    ).toHaveLength(1);
  });

  it('reprova parâmetro inteiro repassado adiante', () => {
    expect(
      check(`export const f = createServerFn().middleware([authed]).handler(async (ctx) => run(ctx));`),
    ).toHaveLength(1);
  });

  it('aprova parâmetro inteiro que só lê context', () => {
    expect(
      check(`export const f = createServerFn().middleware([authed]).handler(async (ctx) => ctx.context.userId);`),
    ).toEqual([]);
  });

  it('reprova desestruturação com renomeação e com resto', () => {
    expect(
      check(`export const f = createServerFn().middleware([authed]).handler(async ({ data: input }) => input);`),
    ).toHaveLength(1);
    expect(
      check(`export const g = createServerFn().middleware([authed]).handler(async ({ ...rest }) => rest);`),
    ).toHaveLength(1);
  });

  it('trata handler que não é função inline como uso de data', () => {
    expect(check(`export const f = createServerFn().middleware([authed]).handler(impl);`)).toHaveLength(1);
  });
});

describe('cadeia completa', () => {
  it('reprova base parcial reutilizada', () => {
    const errors = check(`const base = createServerFn().middleware([authed]);
      export const s1 = base.handler(async ({ data }) => data);`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(
      /monte a server function numa cadeia só: createServerFn → middleware → validator → handler/,
    );
  });

  it('aprova a cadeia completa', () => {
    expect(
      check(
        `export const s1 = createServerFn().middleware([authed]).validator(z.string()).handler(async ({ data }) => data);`,
      ),
    ).toEqual([]);
  });
});

describe('origem do z', () => {
  it('reprova z local que não é o Zod', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nimport { authed } from '@/server/auth/middleware';\nconst z = { object: (x: unknown) => x };`;
    const errors = check(
      `export const f = createServerFn().middleware([authed]).validator(z.object({})).handler(async ({ data }) => data);`,
      [],
      head,
    );
    expect(errors).toHaveLength(1);
  });

  it('aceita zod importado como namespace com outro nome', () => {
    const head = `import { createServerFn } from '@tanstack/react-start';\nimport { authed } from '@/server/auth/middleware';\nimport * as z2 from 'zod';`;
    expect(
      check(
        `export const f = createServerFn().middleware([authed]).validator(z2.object({})).handler(async ({ data }) => data);`,
        [],
        head,
      ),
    ).toEqual([]);
  });

  it('aceita import nomeado e default de zod', () => {
    for (const imp of [`import { z as zz } from 'zod';`, `import zd from 'zod';`]) {
      const name = imp.includes('zz') ? 'zz' : 'zd';
      const head = `import { createServerFn } from '@tanstack/react-start';\nimport { authed } from '@/server/auth/middleware';\n${imp}`;
      expect(
        check(
          `export const f = createServerFn().middleware([authed]).validator(${name}.string()).handler(async ({ data }) => data);`,
          [],
          head,
        ),
      ).toEqual([]);
    }
  });
});

describe('createServerFn com outro nome', () => {
  it('pega import com alias', () => {
    const head = `import { createServerFn as makeFn } from '@tanstack/react-start';\nimport { authed } from '@/server/auth/middleware';`;
    const errors = check(`export const f = makeFn().handler(async () => 1);`, [], head);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/authed/);
  });

  it('pega import por namespace', () => {
    const head = `import * as start from '@tanstack/react-start';`;
    expect(check(`export const f = start.createServerFn().handler(async () => 1);`, [], head)).toHaveLength(1);
  });

  it('ignora função de mesmo nome vinda de outro pacote', () => {
    const head = `import { createServerFn } from 'outro-pacote';`;
    const source = `${head}\nexport const f = createServerFn().handler(async () => 1);`;
    expect(checkServerFns([{ path: 'src/features/demo/demo.ts', source }], [])).toEqual([]);
  });
});

describe('exports de *.server.ts', () => {
  const fn = `export const ping = createServerFn().middleware([authed]).handler(async () => 'ok');`;

  it('reprova export de constante', () => {
    const errors = check(`${fn}\nexport const LIMIT = 5;`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/demo\.server\.ts:\d+ `LIMIT`.*bundle do cliente/);
  });

  it('reprova export de função comum', () => {
    expect(check(`${fn}\nexport function helper() { return 1; }`)).toHaveLength(1);
    expect(check(`${fn}\nexport const helper = () => 1;`)).toHaveLength(1);
  });

  it('reprova export default, export * e re-export de valor', () => {
    expect(check(`${fn}\nexport default 1;`)).toHaveLength(1);
    expect(check(`${fn}\nexport * from './outro';`)).toHaveLength(1);
    expect(check(`${fn}\nconst x = 1;\nexport { x };`)).toHaveLength(1);
  });

  it('aprova export de server function e de tipos', () => {
    expect(check(`${fn}\nexport type Row = { id: string };\nexport interface Other { a: 1 }`)).toEqual([]);
    expect(check(`type T = 1;\nexport type { T };`)).toEqual([]);
  });

  it('aprova re-export de server function local', () => {
    expect(
      check(`const ping = createServerFn().middleware([authed]).handler(async () => 'ok');\nexport { ping };`),
    ).toEqual([]);
  });

  it('só vale para *.server.ts', () => {
    const source = `${HEAD}\nexport const LIMIT = 5;`;
    expect(checkServerFns([{ path: 'src/features/demo/limits.ts', source }], [])).toEqual([]);
  });

  it('aceita exceção com arquivo e nome', () => {
    expect(
      check(`${fn}\nexport const LIMIT = 5;`, [{ file: FILE, name: 'LIMIT', reason: 'só o servidor importa' }]),
    ).toEqual([]);
  });
});

describe('exceções', () => {
  const body = `export const pub = createServerFn().handler(async () => 'ok');`;
  const exception: Exception = { file: FILE, name: 'pub', reason: 'rota pública de saúde' };

  it('aprova função listada', () => {
    expect(check(body, [exception])).toEqual([]);
  });

  it('só vale para o arquivo e o nome listados', () => {
    const errors = check(body, [{ ...exception, name: 'outra' }]);
    expect(errors.some((e) => /authed/.test(e))).toBe(true);
    expect(errors.some((e) => /exceção sem uso/.test(e))).toBe(true);
  });

  it('reprova exceção sem uso, mesmo se a função não existe', () => {
    const errors = check(`export const ok = createServerFn().middleware([authed]).handler(async () => 1);`, [
      { file: FILE, name: 'fantasma', reason: 'x' },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/exceção sem uso/);
  });

  it('reprova exceção de função que já cumpre a regra', () => {
    const errors = check(`export const ok = createServerFn().middleware([authed]).handler(async () => 1);`, [
      { file: FILE, name: 'ok', reason: 'x' },
    ]);
    expect(errors).toHaveLength(1);
  });
});

describe('erros de sintaxe', () => {
  it('relata arquivo que não parseia', () => {
    const errors = check(`export const = createServerFn(`);
    expect(errors.some((e) => /erro de sintaxe/.test(e))).toBe(true);
  });
});
