import { getReviewQueue } from '@/shared/review/review-queue';
import { dropHeldList, restoreList } from './held-list';
import type { CardsLoad } from './held-session';
import { hardSentencesQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// O que a lista das frases difíceis precisa antes de aparecer (a rota importa isto sob demanda). No navegador, o que este
// aparelho respondeu vai primeiro, para a lista já contar com isso; na abertura direta o servidor só lê, e a tela envia.
export async function loadHard({ context, location, preload }: CardsLoad): Promise<void> {
  const { queryClient, user } = context;
  if (typeof window !== 'undefined') {
    // Voltando do texto, a lista é a que estava: nada se envia nem se relê, também sem rede.
    const kept = restoreList(user.id, location?.state.__TSR_key);
    if (kept) {
      queryClient.setQueryData(hardSentencesQueryOptions().queryKey, kept.data);
      return;
    }
    if (!preload) dropHeldList();
    prepareReviewDelivery(user.id);
    await getReviewQueue()?.flush();
  }
  await queryClient.fetchQuery({ ...hardSentencesQueryOptions(), staleTime: 0 });
}
