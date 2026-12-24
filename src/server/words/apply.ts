import { and, eq, inArray, max, or, sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { WordStatus } from '@/domain/words/count';
import { extractWords } from '@/domain/words/extract';
import type { WordOp } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import type { ApplyWordOpInput } from '@/shared/words/schemas';
import { word, wordStatusChange } from '../db/schema';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';
import { toStatus } from './status';

// `applied`: gravada, repetida ou sem nada a fazer. `rejected`: o horário do aparelho está mais de 5 min à frente; a fila
// guarda e tenta de novo. `wrong_account`: a sessão é de outra conta. `not-found` e `invalid` são definitivos.
export type ApplyWordOpResult = { status: 'applied' | 'not-found' | 'invalid' | 'rejected' | 'wrong_account' };

type Row = typeof word.$inferSelect;
type Change = {
  wordId: string;
  kind: 'status' | 'group' | 'ungroup';
  from: WordStatus;
  to: WordStatus;
  baseWordId: string | null;
};
type Context = { db: Executor; userId: string; op: WordOp; at: Date };

const APPLIED: ApplyWordOpResult = { status: 'applied' };
const NOT_FOUND: ApplyWordOpResult = { status: 'not-found' };
const INVALID: ApplyWordOpResult = { status: 'invalid' };

// Um lote de triagem tem milhares de termos: vetores, para não estourar o limite de parâmetros.
const anyOf = (column: typeof word.id | typeof word.term, values: string[], type: 'uuid' | 'text') =>
  sql`${column} = any(${sql.param(values)}::${sql.raw(type)}[])`;

async function findTerms({ db, userId, op }: Context, terms: string[]): Promise<Row[]> {
  return db
    .select()
    .from(word)
    .where(and(eq(word.userId, userId), eq(word.language, op.language), anyOf(word.term, terms, 'text')));
}

async function findIds({ db, userId }: Context, ids: string[]): Promise<Row[]> {
  return db
    .select()
    .from(word)
    .where(and(eq(word.userId, userId), anyOf(word.id, ids, 'uuid')));
}

// O histórico só cresce. O primeiro registro leva o ID da operação, que é o que torna o reenvio inofensivo; o horário
// de cada palavra nunca volta atrás (o relógio de outro aparelho pode estar atrasado). Com o horário empatado, a ordem é
// a de `received_at`: um só por operação (os eventos dela empatam) e lido já sob a trava, porque o `now()` é o do começo
// da transação, que pode ter esperado a outra.
async function record({ db, userId, op, at }: Context, changes: Change[]): Promise<void> {
  if (changes.length === 0) return;
  const lastRows = await db
    .select({ wordId: wordStatusChange.wordId, at: max(wordStatusChange.changedAt) })
    .from(wordStatusChange)
    .where(
      and(
        eq(wordStatusChange.userId, userId),
        sql`${wordStatusChange.wordId} = any(${sql.param(changes.map((change) => change.wordId))}::uuid[])`,
      ),
    )
    .groupBy(wordStatusChange.wordId);
  const last = new Map(lastRows.map((row) => [row.wordId, row.at]));
  const rows = changes.map((change, index) => {
    const previous = last.get(change.wordId);
    return {
      ...change,
      id: index === 0 ? op.id : newId(),
      changedAt: previous && previous > at ? previous : at,
    };
  });
  await db.execute(sql`
    insert into ${wordStatusChange}
      (id, user_id, word_id, kind, from_status, to_status, base_word_id, source, changed_at, received_at)
    select new.id, ${userId}, new.word_id, new.kind, new.from_status, new.to_status, new.base_word_id, ${op.source},
      new.changed_at, statement_timestamp()
    from unnest(
      ${sql.param(rows.map((row) => row.id))}::uuid[],
      ${sql.param(rows.map((row) => row.wordId))}::uuid[],
      ${sql.param(rows.map((row) => row.kind))}::text[],
      ${sql.param(rows.map((row) => row.from))}::text[],
      ${sql.param(rows.map((row) => row.to))}::text[],
      ${sql.param(rows.map((row) => row.baseWordId))}::uuid[],
      ${sql.param(rows.map((row) => row.changedAt.toISOString()))}::timestamptz[]
    ) as new(id, word_id, kind, from_status, to_status, base_word_id, changed_at)
    on conflict (id) do nothing
  `);
}

// Vale para a unidade (a base, se o termo for forma); as formas espelham a coluna sem registro próprio (D9).
async function setStatus(context: Context, op: Extract<WordOp, { kind: 'status' }>): Promise<ApplyWordOpResult> {
  const found = await findTerms(context, op.terms);
  if (found.length === 0) return NOT_FOUND;
  const units = await findIds(context, [...new Set(found.map((row) => row.baseWordId ?? row.id))]);
  const changed = units.filter((unit) => unit.status !== op.status);
  if (changed.length === 0) return APPLIED;
  const ids = changed.map((unit) => unit.id);
  await context.db
    .update(word)
    .set({ status: op.status })
    .where(
      and(
        eq(word.userId, context.userId),
        or(anyOf(word.id, ids, 'uuid'), sql`${word.baseWordId} = any(${sql.param(ids)}::uuid[])`),
      ),
    );
  await record(
    context,
    changed.map((unit) => ({
      wordId: unit.id,
      kind: 'status',
      from: toStatus(unit.status),
      to: op.status,
      baseWordId: null,
    })),
  );
  return APPLIED;
}

// Significado e anotação são da base (§7, item 1). Sem histórico: vale o último.
async function write(context: Context, op: Extract<WordOp, { kind: 'meaning' | 'note' }>): Promise<ApplyWordOpResult> {
  const [found] = await findTerms(context, [op.term]);
  if (!found) return NOT_FOUND;
  await context.db
    .update(word)
    .set(op.kind === 'meaning' ? { meaning: op.value } : { note: op.value })
    .where(and(eq(word.userId, context.userId), eq(word.id, found.baseWordId ?? found.id)));
  return APPLIED;
}

// D10: a base que ainda não existe nasce com o status da forma, mesmo sem estar em texto nenhum.
async function createBase(context: Context, term: string, status: WordStatus): Promise<{ row: Row; change: Change[] }> {
  const [row] = await context.db
    .insert(word)
    .values({ id: newId(), userId: context.userId, language: context.op.language, term, status })
    .returning();
  if (!row) throw new Error('Base não gravada');
  const change: Change[] =
    status === 'new' ? [] : [{ wordId: row.id, kind: 'status', from: 'new', to: status, baseWordId: null }];
  return { row, change };
}

async function group(context: Context, op: Extract<WordOp, { kind: 'group' }>): Promise<ApplyWordOpResult> {
  const [form] = await findTerms(context, [op.term]);
  if (!form) return NOT_FOUND;
  const extracted = extractWords(op.baseTerm, op.language);
  if (extracted.length !== 1 || extracted[0]?.term !== op.baseTerm) return INVALID;
  if (op.baseTerm === op.term) return APPLIED;
  let [base] = await findTerms(context, [op.baseTerm]);
  // Um nível só: escolher uma forma leva à base dela.
  if (base?.baseWordId) [base] = await findIds(context, [base.baseWordId]);
  if (base?.id === form.id) return INVALID;
  if (base && form.baseWordId === base.id) return APPLIED;

  let created: Change[] = [];
  if (!base) ({ row: base, change: created } = await createBase(context, op.baseTerm, toStatus(form.status)));
  const forms = await context.db
    .select()
    .from(word)
    .where(and(eq(word.userId, context.userId), eq(word.baseWordId, form.id)));
  const move = (ids: string[], to: Row) =>
    context.db
      .update(word)
      .set({ baseWordId: to.id, status: to.status })
      .where(and(eq(word.userId, context.userId), inArray(word.id, ids)));
  // As formas dela saem antes: quem tem formas não pode ganhar base.
  if (forms.length > 0) {
    await move(
      forms.map((row) => row.id),
      base,
    );
  }
  await move([form.id], base);
  if (base.meaning === '' && form.meaning !== '') {
    await context.db
      .update(word)
      .set({ meaning: form.meaning })
      .where(and(eq(word.userId, context.userId), eq(word.id, base.id)));
  }
  const baseId = base.id;
  const to = toStatus(base.status);
  // A palavra escolhida vem primeiro: o registro dela leva o ID da operação.
  await record(context, [
    ...[form, ...forms].map(
      (row): Change => ({ wordId: row.id, kind: 'group', from: toStatus(row.status), to, baseWordId: baseId }),
    ),
    ...created,
  ]);
  return APPLIED;
}

// D11: separada, a forma fica com o status que espelhava.
async function ungroup(context: Context, op: Extract<WordOp, { kind: 'ungroup' }>): Promise<ApplyWordOpResult> {
  const [found] = await findTerms(context, [op.term]);
  if (!found) return NOT_FOUND;
  if (found.baseWordId === null) return APPLIED;
  await context.db
    .update(word)
    .set({ baseWordId: null })
    .where(and(eq(word.userId, context.userId), eq(word.id, found.id)));
  const status = toStatus(found.status);
  await record(context, [
    { wordId: found.id, kind: 'ungroup', from: status, to: status, baseWordId: found.baseWordId },
  ]);
  return APPLIED;
}

function run(context: Context): Promise<ApplyWordOpResult> {
  const { op } = context;
  switch (op.kind) {
    case 'status':
      return setStatus(context, op);
    case 'meaning':
    case 'note':
      return write(context, op);
    case 'group':
      return group(context, op);
    case 'ungroup':
      return ungroup(context, op);
  }
}

// Uma escolha do aparelho, inteira numa transação e sob a trava do usuário (a mesma do Salvar).
export async function recordWordOp(
  db: Executor,
  userId: string,
  input: ApplyWordOpInput,
  now: Date = new Date(),
): Promise<ApplyWordOpResult> {
  const { userId: owner, ...op } = input;
  if (owner !== userId) return { status: 'wrong_account' };
  const at = new Date(op.at);
  if (at.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [done] = await tx
      .select({ id: wordStatusChange.id })
      .from(wordStatusChange)
      .where(and(eq(wordStatusChange.id, op.id), eq(wordStatusChange.userId, userId)));
    return done ? APPLIED : run({ db: tx, userId, op, at });
  });
}

// `null` é o que o esquema recusou (`receivedWordOp`).
export async function receiveWordOp(
  db: Executor,
  userId: string,
  input: ApplyWordOpInput | null,
): Promise<ApplyWordOpResult> {
  return input === null ? INVALID : recordWordOp(db, userId, input);
}
