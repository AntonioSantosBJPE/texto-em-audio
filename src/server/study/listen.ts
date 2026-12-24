import { sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { lockUser } from '../texts/lock';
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

// A fase é a que o texto tinha quando foi ouvido, não quando a escuta chegou (spec 1.11b, D3): o destino da última
// mudança até `listened_at`; antes da primeira, a origem dela; sem mudança registrada, a fase atual. No mesmo instante
// vale a fase nova. Uma instrução só, para tudo ser lido no mesmo instante da gravação (D4) e o texto de outra conta, apagado ou
// inexistente simplesmente não gerar linha (D14): quem envia não descobre se o ID existe. A variante só vale se for do texto;
// senão grava sem variante, como se ela tivesse sumido. `ON CONFLICT DO NOTHING` torna o reenvio inofensivo (arquitetura §5).
// A trava do usuário é a mesma de salvar e apagar: sem ela a instrução ainda enxerga o texto (ou a variante) que está
// saindo, e a chave estrangeira recusa a escuta depois do commit.
export async function recordListen(
  db: Executor,
  userId: string,
  input: RecordListenInput,
  now: Date = new Date(),
): Promise<RecordListenResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (input.listenedAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  const listenedAt = sql`${input.listenedAt.toISOString()}::timestamptz`;
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    await tx.execute(sql`
      insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at, received_at)
      select ${input.id}::uuid, t.user_id, t.id,
        (select v.id from text_variant v where v.id = ${input.variantId}::uuid and v.text_id = t.id),
        coalesce(
          (select p.to_phase from phase_change p where p.text_id = t.id and p.user_id = t.user_id and p.changed_at <= ${listenedAt}
            order by p.changed_at desc, p.received_at desc, p.id desc limit 1),
          (select p.from_phase from phase_change p where p.text_id = t.id and p.user_id = t.user_id and p.changed_at > ${listenedAt}
            order by p.changed_at asc, p.received_at asc, p.id asc limit 1),
          t.phase),
        ${input.source ?? 'study'}, ${listenedAt}, ${now.toISOString()}::timestamptz
      from text t
      where t.id = ${input.textId}::uuid and t.user_id = ${userId}::uuid
      on conflict (id) do nothing
    `);
  });
  return { status: 'recorded' };
}
