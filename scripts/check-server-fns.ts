import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseSync } from 'oxc-parser';

// Regra de .claude/rules/server.md e arquitetura.md §6: toda server function usa o middleware `authed`
// e valida `data` com Zod. Nome do método de validação na versão instalada do TanStack Start: `validator`
// (`inputValidator` nas versões novas); os dois valem.
const VALIDATOR_METHODS = new Set(['validator', 'inputValidator']);
const START_PACKAGE = '@tanstack/react-start';
const AUTHED_MODULE = 'src/server/auth/middleware';
const NON_DATA_MEMBERS = new Set(['context', 'method', 'serverFnMeta']);

export type Exception = { file: string; name: string; reason: string };

// Exceção só com o motivo (arquitetura.md §6). Cada uma precisa suprimir uma falha real, senão falha.
export const EXCEPTIONS: Exception[] = [
  {
    file: 'src/features/auth/session.server.ts',
    name: 'getSessionUser',
    reason:
      'Precisa responder "sem sessão" (null) para o _authed redirecionar ao login e o /login detectar sessão ativa; não recebe dados.',
  },
  {
    file: 'src/features/security/request-middleware.server.ts',
    name: 'csrf',
    reason: 'Middleware de requisição importado só por src/start.ts (servidor); não é server function.',
  },
  {
    file: 'src/features/security/request-middleware.server.ts',
    name: 'browserHeaders',
    reason: 'Middleware de requisição importado só por src/start.ts (servidor); não é server function.',
  },
  {
    file: 'src/features/security/function-middleware.server.ts',
    name: 'serverFnGuard',
    reason: 'Middleware global das server functions importado só por src/start.ts; não é server function.',
  },
  {
    file: 'src/features/auth/auth-handler.server.ts',
    name: 'handleAuthRequest',
    reason: 'Importado só pela rota de servidor /api/auth/$, cujo handler o compilador remove do cliente.',
  },
];

type Node = { type: string; start: number; [key: string]: unknown };
type SourceFile = { path: string; source: string };

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

function children(node: Node): Node[] {
  const result: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(value)) result.push(...value.filter(isNode));
    else if (isNode(value)) result.push(value);
  }
  return result;
}

function walk(node: Node, visit: (node: Node, parent: Node | undefined, ancestors: Node[]) => void) {
  const ancestors: Node[] = [];
  const go = (current: Node, parent: Node | undefined) => {
    visit(current, parent, ancestors);
    ancestors.push(current);
    for (const child of children(current)) go(child, current);
    ancestors.pop();
  };
  go(node, undefined);
}

function unwrap(node: Node | undefined): Node | undefined {
  let current = node;
  while (
    current &&
    ['ParenthesizedExpression', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(current.type)
  ) {
    current = current.expression as Node;
  }
  return current;
}

const nameOf = (node: Node | undefined): string | undefined =>
  node?.type === 'Identifier' ? (node.name as string) : undefined;

// Nome estático de uma propriedade: `.foo` ou chave `foo` / 'foo'.
function propertyName(node: Node | undefined, computed: unknown): string | undefined {
  if (node?.type === 'Identifier' && !computed) return node.name as string;
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
}

// Identificador na raiz de uma cadeia `a.b(c).d`.
function rootIdentifier(node: Node | undefined): string | undefined {
  let current = unwrap(node);
  while (current) {
    if (current.type === 'Identifier') return current.name as string;
    if (current.type === 'CallExpression') current = unwrap(current.callee as Node);
    else if (current.type === 'MemberExpression') current = unwrap(current.object as Node);
    else return undefined;
  }
  return undefined;
}

type ChainCall = { method: string; args: Node[] };

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) if (source[i] === '\n') line++;
  return line;
}

function paramUsesData(param: Node | undefined, body: Node | undefined): boolean {
  if (!param) return false;
  if (param.type === 'ObjectPattern') {
    return (param.properties as Node[]).some((prop) => {
      if (prop.type === 'RestElement') return true;
      return propertyName(prop.key as Node, prop.computed) === 'data';
    });
  }
  const name = nameOf(param);
  if (name === undefined) return true;
  if (!body) return false;
  // Parâmetro inteiro: só `ctx.context`/`ctx.method`/`ctx.serverFnMeta` dispensam o validador.
  let uses = false;
  walk(body, (node, parent) => {
    if (node.type !== 'Identifier' || node.name !== name) return;
    if (parent?.type === 'Property' && parent.key === node && !parent.shorthand) return;
    if (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) return;
    const member = parent?.type === 'MemberExpression' && parent.object === node;
    const accessed = member ? propertyName(parent.property as Node, parent.computed) : undefined;
    if (!(accessed !== undefined && NON_DATA_MEMBERS.has(accessed))) uses = true;
  });
  return uses;
}

function handlerUsesData(handler: Node | undefined): boolean {
  const fn = unwrap(handler);
  if (!fn) return false;
  if (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression') return true;
  const params = fn.params as Node[];
  return paramUsesData(params[0], fn.body as Node | undefined);
}

function isZodSchema(
  arg: Node | undefined,
  zodNames: Set<string>,
  schemaImports: Set<string>,
  localSchemas: Set<string>,
): boolean {
  const root = rootIdentifier(arg);
  if (root === undefined) return false;
  return zodNames.has(root) || schemaImports.has(root) || localSchemas.has(root);
}

// `authed` só vale se vier do módulo real (src/server/auth/middleware); um homônimo local não protege nada.
function isAuthedModule(from: string, filePath: string): boolean {
  if (from === '@/server/auth/middleware') return true;
  return from.startsWith('.') && posix.join(posix.dirname(filePath), from) === AUTHED_MODULE;
}

type Found = { name: string; line: number; problems: string[] };

const isServerModule = (path: string) => path.endsWith('.server.ts');

function inspectFile(file: SourceFile): { found: Found[]; syntax: string[] } {
  const parsed = parseSync(file.path, file.source);
  const syntax = parsed.errors.map((error) => {
    const offset = (error.labels[0]?.start as number | undefined) ?? 0;
    return `${file.path}:${lineOf(file.source, offset)} erro de sintaxe: ${error.message}`;
  });
  const program = parsed.program as unknown as Node;

  const factories = new Set<string>();
  const namespaces = new Set<string>();
  const schemaImports = new Set<string>();
  const localSchemas = new Set<string>();
  const zodNames = new Set<string>();
  const declared: { id: string; root: string }[] = [];
  const otherBindings = new Set<string>();
  let authedFromRealModule = false;
  walk(program, (node) => {
    if (node.type === 'ImportDeclaration') {
      const from = (node.source as Node).value as string;
      for (const spec of (node.specifiers as Node[]) ?? []) {
        const local = nameOf(spec.local as Node);
        if (local === undefined) continue;
        if (from === START_PACKAGE || from.startsWith(`${START_PACKAGE}/`)) {
          if (spec.type === 'ImportSpecifier') {
            const imported = spec.imported as Node;
            const importedName = nameOf(imported) ?? (imported.value as string);
            if (importedName === 'createServerFn') factories.add(local);
          } else if (spec.type === 'ImportNamespaceSpecifier') namespaces.add(local);
        }
        if (!(from === START_PACKAGE || from.startsWith(`${START_PACKAGE}/`))) otherBindings.add(local);
        if (local === 'authed' && spec.type === 'ImportSpecifier' && isAuthedModule(from, file.path)) {
          const imported = spec.imported as Node;
          if ((nameOf(imported) ?? (imported.value as string)) === 'authed') authedFromRealModule = true;
        }
        if (from === 'zod') zodNames.add(local);
        if (/(^|\/)schemas(\.[cm]?[jt]s)?$/.test(from)) schemaImports.add(local);
      }
    }
    if (node.type === 'VariableDeclarator') {
      const id = nameOf(node.id as Node);
      const root = rootIdentifier(node.init as Node);
      if (id !== undefined && root !== undefined) declared.push({ id, root });
    }
  });
  // `z` só vale se veio de 'zod' (com qualquer nome local); um `const z = {...}` não conta.
  for (const { id, root } of declared) if (zodNames.has(root)) localSchemas.add(id);
  // Sem nenhum import com esse nome (ex.: declarada no próprio arquivo), vale o nome canônico.
  if (!otherBindings.has('createServerFn') && factories.size === 0) factories.add('createServerFn');

  const isFactoryCall = (node: Node): boolean => {
    if (node.type !== 'CallExpression') return false;
    const callee = unwrap(node.callee as Node);
    return (
      (callee?.type === 'Identifier' && factories.has(callee.name as string)) ||
      (callee?.type === 'MemberExpression' &&
        namespaces.has(nameOf(callee.object as Node) ?? '') &&
        propertyName(callee.property as Node, callee.computed) === 'createServerFn')
    );
  };

  // Chamada `createServerFn(...)` na raiz de uma cadeia `a(...).b(...)`.
  const chainStartsAtFactory = (node: Node | undefined): boolean => {
    let current = unwrap(node);
    while (current) {
      if (isFactoryCall(current)) return true;
      if (current.type === 'CallExpression') current = unwrap(current.callee as Node);
      else if (current.type === 'MemberExpression') current = unwrap(current.object as Node);
      else return false;
    }
    return false;
  };

  const found: Found[] = [];
  if (isServerModule(file.path)) {
    // O Vite não barra `*.server.ts` no cliente (importProtection.excludeFiles): só server function é
    // trocada por RPC; qualquer outro export iria inteiro para o bundle.
    const serverFnLocals = new Set<string>();
    walk(program, (node) => {
      if (node.type !== 'VariableDeclarator') return;
      const id = nameOf(node.id as Node);
      if (id !== undefined && chainStartsAtFactory(node.init as Node)) serverFnLocals.add(id);
    });
    const reject = (name: string, node: Node, what: string) =>
      found.push({
        name,
        line: lineOf(file.source, node.start),
        problems: [
          `\`${name}\` exportado de *.server.ts é ${what}: só server function (createServerFn) e tipos podem sair daqui, senão vão para o bundle do cliente.`,
        ],
      });
    for (const node of program.body as Node[]) {
      if (node.type === 'ExportAllDeclaration') reject('*', node, 'um `export *`');
      else if (node.type === 'ExportDefaultDeclaration') reject('default', node, 'um export default');
      else if (node.type === 'ExportNamedDeclaration' && node.exportKind !== 'type') {
        const declaration = node.declaration as Node | null;
        if (declaration?.type === 'VariableDeclaration') {
          for (const declarator of declaration.declarations as Node[]) {
            const name = nameOf(declarator.id as Node) ?? '<padrão>';
            if (
              !chainStartsAtFactory(declarator.init as Node) &&
              !serverFnLocals.has(rootIdentifier(declarator.init as Node) ?? '')
            )
              reject(name, declarator, 'um valor que não é server function');
          }
        } else if (
          declaration &&
          (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration')
        ) {
          reject(nameOf(declaration.id as Node) ?? '<anônima>', declaration, 'uma função ou classe comum');
        } else if (!declaration) {
          for (const spec of node.specifiers as Node[]) {
            if (spec.exportKind === 'type') continue;
            const local = nameOf(spec.local as Node) ?? '?';
            const exported =
              (spec.exported as Node).type === 'Identifier'
                ? nameOf(spec.exported as Node)
                : ((spec.exported as Node).value as string);
            if (node.source || !serverFnLocals.has(local))
              reject(exported ?? local, spec, 'um re-export que não é server function');
          }
        }
      }
    }
  }
  walk(program, (node, _parent, ancestors) => {
    if (!isFactoryCall(node)) return;

    // Sobe pela cadeia `createServerFn(...).a(...).b(...)`.
    const chain: ChainCall[] = [];
    let current: Node = node;
    for (let i = ancestors.length - 1; i >= 1; i -= 2) {
      const member = ancestors[i] as Node;
      const call = ancestors[i - 1] as Node;
      if (member.type !== 'MemberExpression' || unwrap(member.object as Node) !== current) break;
      if (call.type !== 'CallExpression' || unwrap(call.callee as Node) !== member) break;
      chain.push({
        method: propertyName(member.property as Node, member.computed) ?? '?',
        args: call.arguments as Node[],
      });
      current = call;
    }

    const declarator = [...ancestors].reverse().find((a) => a.type === 'VariableDeclarator');
    const name = nameOf(declarator?.id as Node | undefined) ?? '<anônima>';
    const problems: string[] = [];

    const hasAuthed = chain.some(
      (call) =>
        call.method === 'middleware' &&
        call.args.some((arg) => {
          const list = unwrap(arg);
          return (
            list?.type === 'ArrayExpression' && (list.elements as Node[]).some((el) => nameOf(unwrap(el)) === 'authed')
          );
        }),
    );
    if (!hasAuthed) problems.push(`server function \`${name}\` sem o middleware \`authed\` (.middleware([authed])).`);
    else if (!authedFromRealModule) {
      problems.push(
        `server function \`${name}\` usa um \`authed\` que não vem de @/server/auth/middleware: importe o middleware real.`,
      );
    }

    const handler = chain.find((call) => call.method === 'handler');
    if (!handler) {
      problems.push(
        `server function \`${name}\` sem .handler na mesma expressão: monte a server function numa cadeia só: createServerFn → middleware → validator → handler.`,
      );
    }
    if (handler && handlerUsesData(handler.args[0])) {
      const optionValidator = ((unwrap((node.arguments as Node[])[0])?.properties as Node[] | undefined) ?? [])
        .filter(
          (prop) =>
            prop.type === 'Property' && VALIDATOR_METHODS.has(propertyName(prop.key as Node, prop.computed) ?? ''),
        )
        .map((prop) => prop.value as Node);
      const validators = [
        ...chain.filter((call) => VALIDATOR_METHODS.has(call.method)).map((call) => call.args[0]),
        ...optionValidator,
      ];
      if (!validators.some((arg) => isZodSchema(arg, zodNames, schemaImports, localSchemas))) {
        problems.push(
          `server function \`${name}\` usa \`data\` sem validar com Zod (.validator(schema) com schema de schemas.ts ou \`z.\`).`,
        );
      }
    }
    found.push({ name, line: lineOf(file.source, node.start), problems });
  });
  return { found, syntax };
}

export function checkServerFns(files: SourceFile[], exceptions: Exception[] = EXCEPTIONS): string[] {
  const errors: string[] = [];
  const used = new Set<Exception>();
  for (const file of files) {
    const { found, syntax } = inspectFile(file);
    errors.push(...syntax);
    for (const fn of found) {
      if (fn.problems.length === 0) continue;
      const exception = exceptions.find((e) => e.file === file.path && e.name === fn.name);
      if (exception) {
        used.add(exception);
        continue;
      }
      for (const problem of fn.problems) errors.push(`${file.path}:${fn.line} ${problem}`);
    }
  }
  for (const exception of exceptions) {
    if (!used.has(exception)) {
      errors.push(
        `scripts/check-server-fns.ts: exceção sem uso (${exception.file} ${exception.name}): remova-a da lista, ela não suprime nenhuma falha.`,
      );
    }
  }
  return errors;
}

function sourceFiles(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  for (const entry of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.[cm]?[jt]sx?$/.test(entry) || /\.test\.|routeTree\.gen\./.test(entry)) continue;
    const path = join(root, entry).split('\\').join('/');
    const source = readFileSync(path, 'utf8');
    // Barato antes de parsear: só arquivos que mencionam a função, mais todo *.server.ts (regra dos exports).
    if (source.includes('createServerFn') || isServerModule(path)) files.push({ path, source });
  }
  return files;
}

if (import.meta.main) {
  const errors = checkServerFns(sourceFiles('src'));
  if (errors.length > 0) {
    process.stderr.write(`${errors.join('\n')}\n`);
    process.exitCode = 1;
  }
}
