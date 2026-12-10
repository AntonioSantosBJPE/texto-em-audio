import { sql } from 'drizzle-orm';
import type { Executor } from './texts';

// Uma trava por usuário para tudo que mexe nos textos dele: salvar, apagar e confirmar um áudio terminam um antes do
// outro, nunca no meio. Vale até o fim da transação.
export async function lockUser(db: Pick<Executor, 'execute'>, userId: string) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`text-save:${userId}`}, 0))`);
}
