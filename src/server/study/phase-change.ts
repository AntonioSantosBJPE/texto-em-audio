import { and, eq, sql } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { SelfAssessment } from '@/domain/phase';
import { PHASES, type Phase } from '@/domain/texts';
import { phaseChange, textTable } from '../db/schema';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

export type ChangePhaseInput = {
  id: string;
  textId: string;
  fromPhase: Phase;
  toPhase: Phase;
  selfAssessment: SelfAssessment | null;
  changedAt: Date;
};

// `recorded`: gravada, ou o ID já estava gravado neste texto (reenvio com a resposta perdida). `conflict`: o texto já está
// noutra fase (outra aba mudou antes). `not-found`: texto inexistente, apagado, de outra conta, ou ID usado em outro lugar.
// `rejected`: o horário do aparelho está mais de 5 min à frente do servidor.
export type ChangePhaseResult =
  | { status: 'recorded' }
  | { status: 'conflict'; currentPhase: Phase }
  | { status: 'not-found' }
  | { status: 'rejected' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `text.phase` e o evento entram na mesma transação, sob a trava do usuário (a mesma de salvar e apagar). O reenvio é
// reconhecido antes de comparar fases: senão a resposta perdida viraria um conflito falso. A combinação de fases e a
// avaliação são conferidas na entrada (Zod) e de novo pelos CHECKs do banco, que desfazem o `update` se recusarem.
export async function changePhase(
  db: Executor,
  userId: string,
  input: ChangePhaseInput,
  now: Date = new Date(),
): Promise<ChangePhaseResult> {
  if (input.changedAt.getTime() > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  if (!UUID.test(input.textId)) return { status: 'not-found' };
  return db
    .transaction(async (tx): Promise<ChangePhaseResult> => {
      await lockUser(tx, userId);
      const [row] = await tx
        .select({ phase: textTable.phase })
        .from(textTable)
        .where(and(eq(textTable.id, input.textId), eq(textTable.userId, userId)));
      if (!row) return { status: 'not-found' };
      const [known] = await tx
        .select({ textId: phaseChange.textId })
        .from(phaseChange)
        .where(and(eq(phaseChange.id, input.id), eq(phaseChange.userId, userId)));
      if (known) return known.textId === input.textId ? { status: 'recorded' } : { status: 'not-found' };
      const currentPhase = PHASES.find((candidate) => candidate === row.phase);
      if (currentPhase === undefined) throw new Error('Fase desconhecida em text');
      if (currentPhase !== input.fromPhase) return { status: 'conflict', currentPhase };
      // A fase não é do documento editável: `revision` e `updated_at` ficam, e salvar em outra aba não vira conflito.
      // O `update` vem primeiro para o CHECK do evento provar que a falha de um desfaz o outro.
      await tx
        .update(textTable)
        .set({ phase: input.toPhase, updatedAt: sql`${textTable.updatedAt}` })
        .where(and(eq(textTable.id, input.textId), eq(textTable.userId, userId)));
      const inserted = await tx
        .insert(phaseChange)
        .values({
          id: input.id,
          userId,
          textId: input.textId,
          fromPhase: input.fromPhase,
          toPhase: input.toPhase,
          selfAssessment: input.selfAssessment,
          changedAt: input.changedAt,
          receivedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: phaseChange.id });
      // ID de outra conta: a consulta acima não o enxerga, e o conflito na chave primária não grava. Desfaz o `update`
      // lançando, sem revelar que o ID existe.
      if (inserted.length === 0) throw new IdTakenElsewhere();
      return { status: 'recorded' };
    })
    .catch((error: unknown) => {
      if (error instanceof IdTakenElsewhere) return { status: 'not-found' };
      throw error;
    });
}

class IdTakenElsewhere extends Error {}
