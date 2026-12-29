import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { SelfAssessment } from '@/domain/phase';
import type { Phase } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { changeStudyPhase } from './study.server';

// `failed`: sem rede, erro do servidor ou horário do aparelho recusado; nada foi gravado que a tela saiba, e reenviar é seguro.
export type PhaseChangeOutcome = { status: 'recorded' | 'conflict' | 'not-found' | 'failed' };

// Mudança de fase direto no servidor, sem fila (D18). O ID é do aparelho e fica preso ao conteúdo da tentativa: reenviar o
// mesmo conteúdo depois de uma falha usa o mesmo ID (a resposta perdida volta como gravada); outro conteúdo, ID novo. Uma
// tentativa por vez; `null` quando a tela já saiu (a resposta é de uma tentativa que ninguém mais espera).
export function usePhaseChange(textId: string) {
  const queryClient = useQueryClient();
  const attempt = useRef<{ key: string; id: string; unraveling: { id: string } | undefined } | null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function change(
    from: Phase,
    to: Phase,
    selfAssessment: SelfAssessment | null,
    // De "Novo" direto para "Praticando" (spec 4.2, D9): o servidor grava também a passagem por "Desvendando".
    { throughUnraveling = false }: { throughUnraveling?: boolean } = {},
  ): Promise<PhaseChangeOutcome | null> {
    if (inFlight.current) return null;
    const key = `${from}>${to}:${selfAssessment ?? ''}`;
    if (attempt.current?.key !== key)
      attempt.current = { key, id: newId(), unraveling: throughUnraveling ? { id: newId() } : undefined };
    const { id, unraveling } = attempt.current;
    inFlight.current = true;
    try {
      const result = await changeStudyPhase({
        data: {
          id,
          textId,
          fromPhase: from,
          toPhase: to,
          selfAssessment,
          changedAt: new Date().toISOString(),
          ...(unraveling && { unraveling }),
        },
      });
      if (result.status === 'rejected') return alive.current ? { status: 'failed' } : null;
      // Gravou, outra aba chegou antes ou o texto sumiu: o Detalhe precisa da versão atual. O cliente é o do app, então a
      // invalidação vale mesmo se a tela já saiu.
      attempt.current = null;
      await queryClient.invalidateQueries({ queryKey: textEntityKeys.text(textId) });
      return alive.current ? { status: result.status } : null;
    } catch {
      return alive.current ? { status: 'failed' } : null;
    } finally {
      inFlight.current = false;
    }
  }

  return change;
}
