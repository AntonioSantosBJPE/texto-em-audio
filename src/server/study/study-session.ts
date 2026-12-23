import { sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { isRecordableSession, type TextSessionMode } from '@/domain/study-clock';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

// `userId` é a conta que o aparelho acha que está no app (a dona da fila); a sessão manda em quem grava, e as duas têm de bater.
export type RecordStudySessionInput = {
  id: string;
  userId: string;
  startedAt: Date;
  endedAt: Date;
  activeSeconds: number;
} & (
  | { mode: TextSessionMode; textId: string; variantId: string }
  // A revisão de cards mistura textos: sessão sem texto (spec 2.1b, D10).
  | { mode: 'cards'; textId: null; variantId: null }
);

// Os mesmos três da escuta. `recorded`: gravada, subiu o total, repetida ou descartada de propósito (texto de outra conta,
// apagado, ou abaixo de 30 s sem linha prévia); a fila pode soltá-la. `rejected`: o horário do aparelho está mais de
// 5 min à frente do servidor; a fila guarda e tenta de novo. `wrong_account`: a sessão é de outra conta; nada é gravado.
export type RecordStudySessionResult = { status: 'recorded' } | { status: 'rejected' } | { status: 'wrong_account' };

// A batida leva o total, não o incremento. A linha é do primeiro envio (`started_at`, `mode`, `variant_id` e `received_at`
// nunca mudam); os envios seguintes só sobem `active_seconds` e `ended_at`, na ordem de chegada que for. A trava do usuário é
// a mesma do apagar: ou a batida entra antes e o apagar recusa, ou o apagar vence e a batida acha o texto sem linha.
// O `where` do `do update` impede que o ID de outra conta ou de outro texto seja mexido. Texto de outra conta, apagado ou
// inexistente simplesmente não gera linha (quem envia não descobre se o ID existe). A variante só vale se for do texto.
export async function recordStudySession(
  db: Executor,
  userId: string,
  input: RecordStudySessionInput,
  now: Date = new Date(),
): Promise<RecordStudySessionResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (input.endedAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  const mayCreate = isRecordableSession(input.activeSeconds, input.mode);
  const canWrite = sql`(${mayCreate}::boolean or exists (select 1 from study_session s where s.id = ${input.id}::uuid))`;
  const times = sql`${input.mode}, ${input.startedAt.toISOString()}::timestamptz, ${input.endedAt.toISOString()}::timestamptz,
    ${input.activeSeconds}::integer, ${now.toISOString()}::timestamptz`;
  const row =
    input.mode === 'cards'
      ? sql`select ${input.id}::uuid, ${userId}::uuid, null::uuid, null::uuid, ${times} where ${canWrite}`
      : sql`select ${input.id}::uuid, t.user_id, t.id,
          (select v.id from text_variant v where v.id = ${input.variantId}::uuid and v.text_id = t.id), ${times}
        from text t
        where t.id = ${input.textId}::uuid and t.user_id = ${userId}::uuid and ${canWrite}`;
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    await tx.execute(sql`
      insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds, received_at)
      ${row}
      on conflict (id) do update set
        active_seconds = greatest(study_session.active_seconds, excluded.active_seconds),
        ended_at = greatest(study_session.ended_at, excluded.ended_at)
      where study_session.user_id = excluded.user_id and study_session.text_id is not distinct from excluded.text_id
    `);
  });
  return { status: 'recorded' };
}
