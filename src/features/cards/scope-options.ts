// Os números de cada tag e de cada texto. Quem usa diz o que conta, e devolve em `cards` o que conta: em Cards, o que há para
// hoje (spec 2.1c, D3 e D18); nas frases difíceis, as frases (4.4).
import type { DeckText, ScopedQueue } from '@/domain/review-queue';

export type ScopeOptionText = Pick<DeckText, 'textId' | 'number' | 'title' | 'tags'>;
export type CountFor = (textIds: readonly string[]) => Pick<ScopedQueue<unknown>, 'cards'>;

export type TagOption = { tag: string; count: number };

// Das que têm mais cards para hoje às que têm menos; no empate, por nome.
export function tagOptions(texts: readonly ScopeOptionText[], queueFor: CountFor): TagOption[] {
  const textIds = new Map<string, string[]>();
  for (const text of texts) {
    for (const tag of text.tags) textIds.set(tag, [...(textIds.get(tag) ?? []), text.textId]);
  }
  return [...textIds]
    .map(([tag, ids]) => ({ tag, count: queueFor(ids).cards.length }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'pt-BR'));
}

export function textOptions(texts: readonly ScopeOptionText[], queueFor: CountFor) {
  return texts
    .map((text) => ({ ...text, count: queueFor([text.textId]).cards.length }))
    .sort((a, b) => b.count - a.count || a.number - b.number);
}
