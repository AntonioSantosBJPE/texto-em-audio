import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { AUDIO_MAX_BYTES, extensionOf } from '@/domain/audio';
import { divideText } from '@/domain/sentences';
import type { Phase, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import type { StorageAdapter } from '../storage/storage';
import { type Executor, saveText } from '../texts/texts';
import { audioFile, textTable, textVariant } from './schema';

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
    // Arquivo de seed/audio; sem ele a variante fica sem áudio (é o caso "falta áudio").
    audio?: string;
  }[];
  archived?: true;
};

// Conteúdo fictício e original, só para desenvolvimento. Cobre os casos da lista: completo (The Corner Bakery e
// The Lost Key), falta o áudio de uma variante (A Rainy Saturday) e sem frases (The Night Market).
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
        audio: 'exemplo-1.mp3',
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
        audio: 'exemplo-2.m4a',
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
        audio: 'exemplo-3.mp3',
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

type SeedAudio = { storage: StorageAdapter; dir: string };
type ManifestTrack = { id: string; files: string[]; durationMs: number; peaks: number[] };

const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4' } as const;

function readTrack(dir: string, fileName: string): { track: ManifestTrack; bytes: Uint8Array } {
  const manifest: { tracks: ManifestTrack[] } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const track = manifest.tracks.find((candidate) => candidate.files.includes(fileName));
  if (!track) throw new Error(`Áudio de seed ${fileName} não está no manifest`);
  return { track, bytes: readFileSync(join(dir, fileName)) };
}

// Completa os áudios que faltam, inclusive em texto já semeado. Variante que já tem áudio (inclusive um que o usuário
// enviou) não é tocada.
async function seedAudio(db: Executor, userId: string, seed: SeedText, textId: string, audio: SeedAudio) {
  const variants = await db
    .select({ id: textVariant.id, audioFileId: textVariant.audioFileId })
    .from(textVariant)
    .where(eq(textVariant.textId, textId))
    .orderBy(asc(textVariant.position));
  let added = 0;
  for (const [index, variant] of variants.entries()) {
    const fileName = seed.variants[index]?.audio;
    if (fileName === undefined || variant.audioFileId !== null) continue;
    const extension = extensionOf(fileName);
    if (extension === null) throw new Error(`Áudio de seed ${fileName} com extensão inválida`);
    const { track, bytes } = readTrack(audio.dir, fileName);
    if (bytes.byteLength > AUDIO_MAX_BYTES) throw new Error(`Áudio de seed ${fileName} passa de 50 MB`);
    const id = newId();
    const storageKey = `audio/${userId}/${id}.${extension}`;
    // biome-ignore lint/performance/noAwaitInLoops: poucos arquivos, um de cada vez
    await audio.storage.put(storageKey, bytes, MIME[extension]);
    await db.transaction(async (tx) => {
      await tx.insert(audioFile).values({
        id,
        userId,
        storageKey,
        fileName,
        mimeType: MIME[extension],
        sizeBytes: bytes.byteLength,
        durationMs: track.durationMs,
        status: 'ready',
        peaks: track.peaks,
      });
      await tx.update(textVariant).set({ audioFileId: id }).where(eq(textVariant.id, variant.id));
    });
    added++;
  }
  return added;
}

// Idempotente: texto de mesmo título da conta é pulado, então rodar de novo não duplica nada. Com `audio`, as variantes
// sem áudio recebem o do seed (também nos textos que já existiam).
export async function seedTexts(
  db: Executor,
  userId: string,
  audio?: SeedAudio,
): Promise<{ created: number; existing: number; audios: number }> {
  const present = new Map(
    (
      await db.select({ id: textTable.id, title: textTable.title }).from(textTable).where(eq(textTable.userId, userId))
    ).map((row) => [row.title, row.id]),
  );
  let created = 0;
  let audios = 0;
  // Em sequência: cada texto recebe o número seguinte.
  for (const seed of SEED_TEXTS) {
    let textId = present.get(seed.title);
    if (textId === undefined) {
      const input = toInput(seed);
      // biome-ignore lint/performance/noAwaitInLoops: cada texto recebe o número seguinte
      const result = await saveText(db, userId, input);
      if (result.status !== 'saved') throw new Error(`Seed de "${seed.title}" não foi gravado (${result.status})`);
      await db
        .update(textTable)
        .set({ phase: seed.phase, ...(seed.archived ? { archivedAt: new Date() } : {}) })
        .where(eq(textTable.id, input.id));
      textId = input.id;
      created++;
    }
    if (audio) audios += await seedAudio(db, userId, seed, textId, audio);
  }
  return { created, existing: SEED_TEXTS.length - created, audios };
}
