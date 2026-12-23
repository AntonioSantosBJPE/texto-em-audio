import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { card, cardReview, studySession, textTable, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { deleteText, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { addCards } from './cards';

const NOW = new Date('2026-12-23T12:00:00.000Z');
type Tx = Parameters<Parameters<TestDb['transaction']>[0]>[0];

// O que o banco recusa, mesmo que o código erre.
describe('2.1b: esquema dos cards e das respostas (banco)', () => {
  const getDb = useTestDb();

  async function seed(db: TestDb) {
    const userId = newId();
    await db.insert(user).values({ id: userId, name: 'eu', email: `${userId}@exemplo.com` });
    const saved = await saveText(db, userId, draft());
    if (saved.status !== 'saved') throw new Error('salvar falhou');
    await addCards(db, userId, saved.text.variants[0]?.sentences[0]?.id ?? '');
    const [first] = await db.select().from(card).where(eq(card.userId, userId));
    if (!first) throw new Error('sem card');
    return { userId, textId: saved.text.id, card: first };
  }
  // A recusa aborta a transação do teste: cada tentativa vai no seu savepoint.
  const attempt = (run: (db: Tx) => PromiseLike<unknown>) =>
    getDb().transaction(async (tx) => {
      await run(tx);
    });
  const refusedBy = (constraint: string) => ({ cause: expect.objectContaining({ constraint }) });

  const answer = (seeded: { userId: string; textId: string; card: { id: string } }, round: number | null) => ({
    id: newId(),
    userId: seeded.userId,
    cardId: seeded.card.id,
    textId: seeded.textId,
    kind: 'reading',
    rating: 3,
    round,
    reviewedAt: NOW,
  });

  it('card novo nasce sem agendamento, e data sem resposta é recusada', async () => {
    const { card: created } = await seed(getDb());
    expect(created).toMatchObject({ reps: 0, state: 0, stability: 0, dueAt: null, lastReviewAt: null });
    await expect(attempt((db) => db.update(card).set({ dueAt: NOW }))).rejects.toMatchObject(
      refusedBy('card_schedule_check'),
    );
    await expect(attempt((db) => db.update(card).set({ reps: 1 }))).rejects.toMatchObject(
      refusedBy('card_schedule_check'),
    );
  });

  it('a mesma rodada do card entra uma vez; sem rodada não colide; a nota vai de 1 a 4', async () => {
    const seeded = await seed(getDb());
    await getDb().insert(cardReview).values(answer(seeded, 0));
    await expect(attempt((db) => db.insert(cardReview).values(answer(seeded, 0)))).rejects.toMatchObject(
      refusedBy('card_review_card_id_round_unique'),
    );
    await getDb()
      .insert(cardReview)
      .values([answer(seeded, null), answer(seeded, null)]);
    await expect(
      attempt((db) => db.insert(cardReview).values({ ...answer(seeded, 1), rating: 5 })),
    ).rejects.toMatchObject(refusedBy('card_review_rating_check'));
  });

  it('a resposta fica quando o card sai e impede apagar o texto', async () => {
    const seeded = await seed(getDb());
    await getDb().insert(cardReview).values(answer(seeded, 0));
    await getDb().delete(card).where(eq(card.id, seeded.card.id));
    expect(await getDb().select().from(cardReview)).toMatchObject([{ cardId: null, textId: seeded.textId }]);
    expect(await deleteText(getDb(), seeded.userId, seeded.textId)).toEqual({ status: 'has_history' });
    expect(await getDb().select().from(textTable).where(eq(textTable.id, seeded.textId))).toHaveLength(1);
  });

  it('sessão sem texto só no modo cards, e sessão de cards sem texto', async () => {
    const { userId, textId } = await seed(getDb());
    const session = { userId, startedAt: NOW, endedAt: NOW, activeSeconds: 30 };
    await expect(
      attempt((db) => db.insert(studySession).values({ ...session, id: newId(), textId: null, mode: 'practice' })),
    ).rejects.toMatchObject(refusedBy('study_session_cards_text_check'));
    await expect(
      attempt((db) => db.insert(studySession).values({ ...session, id: newId(), textId, mode: 'cards' })),
    ).rejects.toMatchObject(refusedBy('study_session_cards_text_check'));
  });
});
