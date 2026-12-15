import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { AUDIO_MAX_BYTES, extensionOf } from '@/domain/audio';
import type { SelfAssessment } from '@/domain/phase';
import { divideText } from '@/domain/sentences';
import type { Phase, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import type { StorageAdapter } from '../storage/storage';
import { type Executor, saveText } from '../texts/texts';
import { audioFile, listen, phaseChange, sentence, textTable, textVariant } from './schema';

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
    // Frases marcadas no áudio, a partir da primeira, pelos blocos do manifest: 'all' ou quantas. Sem isto, com áudio, é
    // o caso "falta marcação".
    marked?: 'all' | number;
  }[];
  archived?: true;
  // Escutas de exemplo por fase do texto na hora da escuta (a mais recente de cada grupo há `hoursAgo` horas, as outras de
  // dia em dia), para a lista, a ordenação e o contador dividido terem o que mostrar.
  listens?: { count: number; hoursAgo: number; phase?: Phase }[];
  // Histórico de fases do mais velho para o mais novo (`daysAgo` dias); a última `to` é a fase do texto.
  phaseChanges?: { from: Phase; to: Phase; assessment: SelfAssessment | null; daysAgo: number }[];
};

// Conteúdo fictício e original, só para desenvolvimento. Cobre os casos da lista: completo (The Corner Bakery), falta a
// marcação (The Lost Key), falta o áudio de uma variante e marcação pela metade na outra (A Rainy Saturday) e sem
// frases (The Night Market).
const SEED_TEXTS: SeedText[] = [
  {
    title: 'The Corner Bakery',
    phase: 'new',
    listens: [{ count: 3, hoursAgo: 30 }],
    tags: ['exemplo', 'rotina'],
    notes:
      '## Sobre o texto\n\nUma **rotina da manhã**: o presente simples (*every morning*, *always*) mostra o que se faz com frequência.\n\n- "Corner" é a esquina.\n- "Roll" é um pãozinho.\n- "By the window" é junto à janela.\n\nMais sobre o tempo verbal: [guia de exemplo](https://example.com/presente-simples).',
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
        marked: 'all',
      },
    ],
  },
  {
    title: 'A Rainy Saturday',
    phase: 'practicing',
    listens: [{ count: 1, hoursAgo: 2 }],
    phaseChanges: [
      { from: 'new', to: 'unraveling', assessment: null, daysAgo: 6 },
      { from: 'unraveling', to: 'practicing', assessment: 60, daysAgo: 3 },
    ],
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
        marked: 2,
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
    // Histórico com ida, volta e escutas em três fases, para o Detalhe mostrar o histórico e o contador dividido.
    listens: [
      { count: 3, hoursAgo: 200, phase: 'unraveling' },
      { count: 5, hoursAgo: 100, phase: 'practicing' },
      { count: 2, hoursAgo: 50, phase: 'mastering' },
    ],
    phaseChanges: [
      { from: 'new', to: 'unraveling', assessment: null, daysAgo: 12 },
      { from: 'unraveling', to: 'practicing', assessment: 60, daysAgo: 9 },
      { from: 'practicing', to: 'mastering', assessment: 80, daysAgo: 6 },
      { from: 'mastering', to: 'practicing', assessment: 60, daysAgo: 4 },
      { from: 'practicing', to: 'mastering', assessment: 80, daysAgo: 2 },
    ],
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
      audioFileId: null,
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

async function firstVariantId(db: Executor, textId: string) {
  const [variant] = await db
    .select({ id: textVariant.id })
    .from(textVariant)
    .where(eq(textVariant.textId, textId))
    .orderBy(asc(textVariant.position))
    .limit(1);
  return variant?.id ?? null;
}

// Só em texto que ainda não tem escuta nenhuma: quem já estudou (ou apagou as escutas de propósito) não é tocado.
async function seedListens(db: Executor, userId: string, seed: SeedText, textId: string) {
  if (seed.listens === undefined) return;
  const [existing] = await db.select({ id: listen.id }).from(listen).where(eq(listen.textId, textId)).limit(1);
  if (existing) return;
  const variantId = await firstVariantId(db, textId);
  if (variantId === null) return;
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  await db.insert(listen).values(
    seed.listens.flatMap((group) =>
      Array.from({ length: group.count }, (_, index) => ({
        id: newId(),
        userId,
        textId,
        variantId,
        phase: group.phase ?? seed.phase,
        source: 'study',
        listenedAt: new Date(now - group.hoursAgo * hour - index * 24 * hour),
      })),
    ),
  );
}

// Só em texto que ainda não tem mudança de fase: o histórico de quem já mudou de fase não é tocado. `received_at` segue a
// ordem das mudanças (o Detalhe ordena por ele).
async function seedPhaseChanges(db: Executor, userId: string, seed: SeedText, textId: string) {
  if (seed.phaseChanges === undefined) return;
  const [existing] = await db
    .select({ id: phaseChange.id })
    .from(phaseChange)
    .where(eq(phaseChange.textId, textId))
    .limit(1);
  if (existing) return;
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  await db.insert(phaseChange).values(
    seed.phaseChanges.map((change) => {
      const at = new Date(now - change.daysAgo * day);
      return {
        id: newId(),
        userId,
        textId,
        fromPhase: change.from,
        toPhase: change.to,
        selfAssessment: change.assessment,
        changedAt: at,
        receivedAt: at,
      };
    }),
  );
}

type SeedAudio = { storage: StorageAdapter; dir: string };
type ManifestTrack = {
  id: string;
  files: string[];
  durationMs: number;
  peaks: number[];
  blocks?: { index: number; startMs: number; endMs: number }[];
};

const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4' } as const;

function readTrack(dir: string, fileName: string): { track: ManifestTrack; bytes: Uint8Array } {
  const manifest: { tracks: ManifestTrack[] } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const track = manifest.tracks.find((candidate) => candidate.files.includes(fileName));
  if (!track) throw new Error(`Áudio de seed ${fileName} não está no manifest`);
  return { track, bytes: readFileSync(join(dir, fileName)) };
}

// Marca as primeiras frases da variante com os fins dos blocos do manifest; cada uma começa onde a anterior acabou.
// Só onde a variante ainda não tem nenhum tempo e o áudio ligado é o do seed (mesmo nome e duração): marcação de quem
// já marcou, ou áudio que a pessoa trocou, não é tocado.
async function seedMarks(
  db: Executor,
  seedVariant: SeedText['variants'][number],
  variantId: string,
  track: ManifestTrack,
) {
  const { marked } = seedVariant;
  if (marked === undefined) return false;
  const [linked] = await db
    .select({ fileName: audioFile.fileName, durationMs: audioFile.durationMs })
    .from(textVariant)
    .innerJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(eq(textVariant.id, variantId));
  if (!linked || linked.fileName !== seedVariant.audio || linked.durationMs !== track.durationMs) return false;
  const rows = await db
    .select({ id: sentence.id, startMs: sentence.startMs })
    .from(sentence)
    .where(eq(sentence.variantId, variantId))
    .orderBy(asc(sentence.position));
  if (rows.some((row) => row.startMs !== null)) return false;
  const count = Math.min(marked === 'all' ? rows.length : marked, rows.length, track.blocks?.length ?? 0);
  let start = 0;
  for (const [position, row] of rows.slice(0, count).entries()) {
    const end = track.blocks?.[position]?.endMs;
    if (end === undefined) break;
    // biome-ignore lint/performance/noAwaitInLoops: poucas frases, uma de cada vez
    await db.update(sentence).set({ startMs: start, endMs: end }).where(eq(sentence.id, row.id));
    start = end;
  }
  return count > 0;
}

// Completa os áudios e as marcações que faltam, inclusive em texto já semeado. Variante que já tem áudio (inclusive um
// que o usuário enviou) não é tocada.
async function seedAudio(db: Executor, userId: string, seed: SeedText, textId: string, audio: SeedAudio) {
  const variants = await db
    .select({ id: textVariant.id, audioFileId: textVariant.audioFileId })
    .from(textVariant)
    .where(eq(textVariant.textId, textId))
    .orderBy(asc(textVariant.position));
  let added = 0;
  let marks = 0;
  for (const [index, variant] of variants.entries()) {
    const seedVariant = seed.variants[index];
    const fileName = seedVariant?.audio;
    if (seedVariant === undefined || fileName === undefined) continue;
    const { track, bytes } = readTrack(audio.dir, fileName);
    if (variant.audioFileId === null) {
      const extension = extensionOf(fileName);
      if (extension === null) throw new Error(`Áudio de seed ${fileName} com extensão inválida`);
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
    if (await seedMarks(db, seedVariant, variant.id, track)) marks++;
  }
  return { added, marks };
}

// Idempotente: texto de mesmo título da conta é pulado, então rodar de novo não duplica nada. Com `audio`, as variantes
// sem áudio recebem o do seed (também nos textos que já existiam).
export async function seedTexts(
  db: Executor,
  userId: string,
  audio?: SeedAudio,
): Promise<{ created: number; existing: number; audios: number; marked: number }> {
  const present = new Map(
    (
      await db.select({ id: textTable.id, title: textTable.title }).from(textTable).where(eq(textTable.userId, userId))
    ).map((row) => [row.title, row.id]),
  );
  let created = 0;
  let audios = 0;
  let marked = 0;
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
    await seedListens(db, userId, seed, textId);
    await seedPhaseChanges(db, userId, seed, textId);
    if (audio) {
      const done = await seedAudio(db, userId, seed, textId, audio);
      audios += done.added;
      marked += done.marks;
    }
  }
  return { created, existing: SEED_TEXTS.length - created, audios, marked };
}
