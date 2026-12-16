import { sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { Executor } from '../texts/texts';

// `userId` é a conta que o aparelho acha que está no app (a dona da fila); a sessão manda em quem grava, e as duas têm de bater.
export type RecordListenInput = {
  id: string;
  userId: string;
  textId: string;
  variantId: string;
  // Ausente vale `study`.
  source?: 'study' | 'playlist';
  listenedAt: Date;
};

// `recorded`: gravada, repetida ou descartada; em todos a fila do aparelho pode soltá-la. `rejected`: o horário do aparelho
// está mais de 5 min à frente do servidor; a fila guarda e tenta de novo, e passa quando o relógio do servidor alcança.
// `wrong_account`: a sessão é de outra conta (trocada em outra aba); nada é gravado e a fila guarda o item para a dona.
export type RecordListenResult = { status: 'recorded' } | { status: 'rejected' } | { status: 'wrong_account' };

// Uma instrução só, para a fase vir do texto no mesmo instante da gravação (D4) e o texto de outra conta, apagado ou
// inexistente simplesmente não gerar linha (D14): quem envia não descobre se o ID existe. A variante só vale se for do texto;
// senão grava sem variante, como se ela tivesse sumido. `ON CONFLICT DO NOTHING` torna o reenvio inofensivo (arquitetura §5).
export async function recordListen(
  db: Executor,
  userId: string,
  input: RecordListenInput,
  now: Date = new Date(),
): Promise<RecordListenResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (input.listenedAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  await db.execute(sql`
    insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at, received_at)
    select ${input.id}::uuid, t.user_id, t.id,
      (select v.id from text_variant v where v.id = ${input.variantId}::uuid and v.text_id = t.id),
      t.phase, ${input.source ?? 'study'}, ${input.listenedAt.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz
    from text t
    where t.id = ${input.textId}::uuid and t.user_id = ${userId}::uuid
    on conflict (id) do nothing
  `);
  return { status: 'recorded' };
}
