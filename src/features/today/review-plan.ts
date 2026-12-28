import { planPlaylist, summarize } from '@/domain/playlist';
import { REVIEW_CRITERION, type TodayReviewItem } from '@/domain/today';

// Semente da primeira prévia: fixa, para o servidor e o navegador desenharem o mesmo cartão. Cada toque sorteia outra.
export const FIRST_SEED = 1;

// A fila da revisão pela mesma função de Ouvir (design 3.4): os itens da leitura já são os concluídos tocáveis, então
// a fase fixa só os faz passar pelo critério. Embaralhado ligado e repetir desligado, sem edição.
export function reviewPlan(items: readonly TodayReviewItem[], seed: number, rate: number) {
  const plan = planPlaylist(
    items.map((item) => ({ ...item, phase: 'done' as const, tags: [] as string[] })),
    {
      criterion: REVIEW_CRITERION,
      edit: { removed: [], order: null },
      shuffle: true,
      repeat: false,
      order: 'number',
      seed,
      rate,
    },
  );
  const byVariant = new Map(items.map((item) => [item.variantId, item]));
  const queued = plan.variantIds.flatMap((id) => byVariant.get(id) ?? []);
  return { plan, summary: summarize(queued) };
}
