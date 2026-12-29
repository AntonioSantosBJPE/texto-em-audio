import { sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

// `userId` é a conta que o aparelho acha que está no app (a dona da fila); a sessão manda em quem grava, e as duas têm de bater.
export type RecordUnravelPositionInput = {
  userId: string;
  textId: string;
  variantId: string;
  // `null`: chegou ao fim do texto.
  sentenceId: string | null;
  seenAt: Date;
};

// `recorded`: gravada, ou descartada de propósito (mais antiga que a guardada; texto, variante ou frase que não existe ou é
// de outra conta): a fila pode soltá-la. `rejected` e `wrong_account` como na sessão de estudo.
export type RecordUnravelPositionResult = { status: 'recorded' } | { status: 'rejected' } | { status: 'wrong_account' };

// Vale a posição vista por último, pelo horário do aparelho. A trava do usuário é a mesma de salvar e apagar: a frase não
// some entre a conferência e a gravação.
export async function recordUnravelPosition(
  db: Executor,
  userId: string,
  input: RecordUnravelPositionInput,
  now: Date = new Date(),
): Promise<RecordUnravelPositionResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (input.seenAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    await tx.execute(sql`
      insert into unravel_position (variant_id, user_id, sentence_id, seen_at)
      select v.id, t.user_id, ${input.sentenceId}::uuid, ${input.seenAt.toISOString()}::timestamptz
      from text_variant v join text t on t.id = v.text_id
      where v.id = ${input.variantId}::uuid and t.id = ${input.textId}::uuid and t.user_id = ${userId}::uuid
        and (${input.sentenceId}::uuid is null
          or exists (select 1 from sentence s where s.id = ${input.sentenceId}::uuid and s.variant_id = v.id))
      on conflict (variant_id) do update set sentence_id = excluded.sentence_id, seen_at = excluded.seen_at
      where excluded.seen_at > unravel_position.seen_at and unravel_position.user_id = excluded.user_id
    `);
  });
  return { status: 'recorded' };
}
