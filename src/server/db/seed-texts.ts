import { eq } from 'drizzle-orm';
import { divideText } from '@/domain/sentences';
import type { Phase, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { type Executor, saveText } from '../texts/texts';
import { textTable } from './schema';

type SeedText = {
  title: string;
  phase: Phase;
  tags: string[];
  notes: string;
  // `translations` e `notes` seguem a ordem das frases ('' onde não há); sem eles, a variante fica sem tradução.
  variants: {
    label: string;
    text: string;
    translations?: string[];
    notes?: string[];
    fullTranslation?: string;
  }[];
  archived?: true;
};

// Conteúdo fictício e original, só para desenvolvimento (sem áudio até a 1.3).
const SEED_TEXTS: SeedText[] = [
  {
    title: 'The Corner Bakery',
    phase: 'new',
    tags: ['exemplo', 'rotina'],
    notes: 'Texto de exemplo para testar o cadastro.',
    variants: [
      {
        label: '',
        text: 'Every morning, Nina walks to the corner bakery. The baker, Mr. Alves, always smiles at her.\n\nShe buys two rolls and a small coffee. Then she sits by the window and watches the street wake up.',
        translations: [
          'Toda manhã, Nina vai a pé até a padaria da esquina.',
          'O padeiro, o Sr. Alves, sempre sorri para ela.',
          'Ela compra dois pãezinhos e um café pequeno.',
          'Depois se senta junto à janela e vê a rua acordar.',
        ],
        notes: ['', '"Mr." é o tratamento antes do sobrenome.\nEm português: "Sr."', '', '"Wake up" é acordar.'],
        fullTranslation:
          'Toda manhã, Nina vai a pé até a padaria da esquina. O padeiro, o Sr. Alves, sempre sorri para ela.\n\nEla compra dois pãezinhos e um café pequeno. Depois se senta junto à janela e vê a rua acordar.',
      },
    ],
  },
  {
    title: 'A Rainy Saturday',
    phase: 'practicing',
    tags: ['exemplo', 'casa'],
    notes: '',
    variants: [
      {
        label: 'Sem contrações',
        text: 'It is raining, so we are staying home. I am reading a book and my brother is playing chess.\n\nWe do not mind the weather. It is a good day for soup!',
        translations: [
          'Está chovendo, então ficamos em casa.',
          'Eu estou lendo um livro e meu irmão está jogando xadrez.',
          '',
          '',
        ],
        fullTranslation:
          'Está chovendo, então ficamos em casa. Eu estou lendo um livro e meu irmão está jogando xadrez.\n\nNão nos importamos com o tempo. É um bom dia para tomar sopa!',
      },
      {
        label: 'Com contrações',
        text: "It's raining, so we're staying home. I'm reading a book and my brother's playing chess.\n\nWe don't mind the weather. It's a good day for soup!",
      },
    ],
  },
  {
    title: 'The Lost Key',
    phase: 'mastering',
    tags: ['exemplo', 'iniciante'],
    notes: 'Frases curtas, bom para revisar o passado simples.',
    variants: [
      {
        label: '',
        text: 'Last night, Omar lost his key. He looked in his bag, but it was not there. "Where is it?" he asked.\n\nHis neighbor found it on the stairs. Omar thanked her and bought her a cake.',
      },
    ],
  },
  {
    title: 'The Night Market',
    phase: 'new',
    tags: ['exemplo', 'passeio'],
    notes: 'Rascunho: ainda faltam as frases.',
    variants: [{ label: '', text: '' }],
  },
  {
    title: 'A Quiet Harbor',
    phase: 'mastering',
    tags: ['exemplo', 'viagem'],
    notes: 'Texto já estudado, guardado em Arquivados.',
    archived: true,
    variants: [
      {
        label: '',
        text: 'At dawn, the fishing boats leave the harbor. The water is calm and the gulls follow them.\n\nBy noon, the boats return. The fishermen sell their catch on the pier.',
      },
    ],
  },
];

function toInput(seed: SeedText): TextInput {
  return {
    id: newId(),
    revision: 0,
    title: seed.title,
    sourceUrl: null,
    language: 'en',
    translationLanguage: 'pt-BR',
    notes: seed.notes,
    tags: seed.tags,
    variants: seed.variants.map((variant) => ({
      label: variant.label,
      fullTranslation: variant.fullTranslation ?? '',
      sentences: divideText(variant.text).map((sentence, index) => ({
        ...sentence,
        translation: variant.translations?.[index] ?? '',
        note: variant.notes?.[index] ?? '',
      })),
    })),
  };
}

// Idempotente: texto de mesmo título da conta é pulado, então rodar de novo não duplica nada.
export async function seedTexts(db: Executor, userId: string): Promise<{ created: number; existing: number }> {
  const present = new Set(
    (await db.select({ title: textTable.title }).from(textTable).where(eq(textTable.userId, userId))).map(
      (row) => row.title,
    ),
  );
  let created = 0;
  // Em sequência: cada texto recebe o número seguinte.
  await SEED_TEXTS.filter((seed) => !present.has(seed.title)).reduce(async (previous, seed) => {
    await previous;
    const input = toInput(seed);
    const result = await saveText(db, userId, input);
    if (result.status !== 'saved') throw new Error(`Seed de "${seed.title}" não foi gravado (${result.status})`);
    await db
      .update(textTable)
      .set({ phase: seed.phase, ...(seed.archived ? { archivedAt: new Date() } : {}) })
      .where(eq(textTable.id, input.id));
    created++;
  }, Promise.resolve());
  return { created, existing: SEED_TEXTS.length - created };
}
