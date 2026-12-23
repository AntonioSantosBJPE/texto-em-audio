// Os números de cada tag e de cada texto: o que o escopo deles mostraria hoje (spec 2.1c, D3 e D18).
import type { DeckText, ScopedQueue } from '@/domain/review-queue';

export type CountFor = (textIds: readonly string[]) => Pick<ScopedQueue<unknown>, 'cards'>;

export type TagOption = { tag: string; count: number };

// Das que têm mais cards para hoje às que têm menos; no empate, por nome.
export function tagOptions(texts: readonly DeckText[], queueFor: CountFor): TagOption[] {
  const textIds = new Map<string, string[]>();
  for (const text of texts) {
    for (const tag of text.tags) textIds.set(tag, [...(textIds.get(tag) ?? []), text.textId]);
  }
  return [...textIds]
    .map(([tag, ids]) => ({ tag, count: queueFor(ids).cards.length }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'pt-BR'));
}

export function textOptions(texts: readonly DeckText[], queueFor: CountFor) {
  return texts
    .map((text) => ({ ...text, count: queueFor([text.textId]).cards.length }))
    .sort((a, b) => b.count - a.count || a.number - b.number);
}
