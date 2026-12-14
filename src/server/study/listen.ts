import { sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { Executor } from '../texts/texts';

export type RecordListenInput = { id: string; textId: string; variantId: string; listenedAt: Date };

// `recorded`: gravada, repetida ou descartada; em todos a fila do aparelho pode soltá-la. `rejected`: o horário do aparelho
// está mais de 5 min à frente do servidor; a fila guarda e tenta de novo, e passa quando o relógio do servidor alcança.
export type RecordListenResult = { status: 'recorded' } | { status: 'rejected' };

// Uma instrução só, para a fase vir do texto no mesmo instante da gravação (D4) e o texto de outra conta, apagado ou
// inexistente simplesmente não gerar linha (D14): quem envia não descobre se o ID existe. A variante só vale se for do texto;
// senão grava sem variante, como se ela tivesse sumido. `ON CONFLICT DO NOTHING` torna o reenvio inofensivo (arquitetura §5).
export async function recordListen(
  db: Executor,
  userId: string,
  input: RecordListenInput,
  now: Date = new Date(),
): Promise<RecordListenResult> {
  if (input.listenedAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  await db.execute(sql`
    insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at, received_at)
    select ${input.id}::uuid, t.user_id, t.id,
      (select v.id from text_variant v where v.id = ${input.variantId}::uuid and v.text_id = t.id),
      t.phase, 'study', ${input.listenedAt.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz
    from text t
    where t.id = ${input.textId}::uuid and t.user_id = ${userId}::uuid
    on conflict (id) do nothing
  `);
  return { status: 'recorded' };
}
