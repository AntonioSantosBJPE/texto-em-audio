import type { SelfAssessment } from './phase';
import type { PlaybackRate } from './practice';
import type { Language } from './settings';
import { type IncompleteReason, incompleteReason } from './text-list';
import type { Phase } from './texts';
import type { Timezone } from './timezones';

type VariantProgress = { audioFileId: string | null; sentences: readonly { startMs: number | null }[] };

// O primeiro passo que falta numa variante só. É a mesma regra da lista, aplicada a uma variante (a lista olha todas).
export function variantIncompleteReason(variant: VariantProgress): IncompleteReason | null {
  return incompleteReason([
    {
      sentenceCount: variant.sentences.length,
      hasAudio: variant.audioFileId !== null,
      markedCount: variant.sentences.filter((sentence) => sentence.startMs !== null).length,
    },
  ]);
}

// Posição de uma lista a partir do valor da URL (`undefined` quando a URL não traz): o id que não existe, ou ausente,
// cai na primeira. `null` só quando não há variante.
export function resolveVariantIndex(variantIds: readonly string[], requested: string | undefined): number | null {
  if (variantIds.length === 0) return null;
  const index = requested === undefined ? -1 : variantIds.indexOf(requested);
  return index === -1 ? 0 : index;
}

// `frase` da URL é o número da frase (1 é a primeira). Inteiro de 1 em diante, senão a primeira; além do fim, a última.
// `null` só quando não há frases.
export function resolveSentenceIndex(sentenceCount: number, requested: unknown): number | null {
  if (sentenceCount <= 0) return null;
  if (typeof requested !== 'number' || !Number.isInteger(requested) || requested < 1) return 0;
  return Math.min(requested, sentenceCount) - 1;
}

export type StudyPosition = { variantIndex: number; sentenceIndex: number | null };

// Variante e frase da URL juntas. Variante que não existe abre a primeira variante na primeira frase: o número da frase
// era de outra variante e não vale aqui. `null` quando o texto não tem variante.
export function resolveStudyPosition(
  variants: readonly { id: string; sentenceCount: number }[],
  requested: { variant: string | undefined; sentence: unknown },
): StudyPosition | null {
  const variantIndex = resolveVariantIndex(
    variants.map((variant) => variant.id),
    requested.variant,
  );
  const variant = variantIndex === null ? undefined : variants[variantIndex];
  if (variantIndex === null || variant === undefined) return null;
  const unknown = requested.variant !== undefined && variant.id !== requested.variant;
  return {
    variantIndex,
    sentenceIndex: resolveSentenceIndex(variant.sentenceCount, unknown ? undefined : requested.sentence),
  };
}

// A frase seguinte, ou `null` depois da última (a tela mostra o aviso de fim).
export function nextSentenceIndex(index: number, sentenceCount: number): number | null {
  return index + 1 < sentenceCount ? index + 1 : null;
}

// A anterior, ou `null` na primeira.
export function previousSentenceIndex(index: number): number | null {
  return index > 0 ? index - 1 : null;
}

// Para escrever a URL: a primeira variante fica de fora. A frase vai sempre, inclusive a primeira: sem ela, o Desvendar
// retoma a posição salva.
export function variantParam(variantIds: readonly string[], variantId: string): string | undefined {
  return variantIds[0] === variantId ? undefined : variantId;
}

export type StudySentence = {
  id: string;
  original: string;
  endsParagraph: boolean;
  translation: string;
  note: string;
  startMs: number | null;
  endMs: number | null;
  inCards: boolean;
};

export type SavedPosition = { sentenceId: string | null; seenAt: string };

// Entre duas posições da mesma variante vale a vista por último.
export function newerPosition(a: SavedPosition | null, b: SavedPosition | null): SavedPosition | null {
  if (a === null || b === null) return a ?? b;
  return Date.parse(b.seenAt) > Date.parse(a.seenAt) ? b : a;
}

// A frase em que o Desvendar retoma: a da posição mais nova entre a do servidor e a do aparelho. Sem posição, no fim do
// texto ou com a frase apagada, a primeira.
export function resumeSentenceIndex(
  sentenceIds: readonly string[],
  saved: SavedPosition | null,
  local: SavedPosition | null,
): number {
  const sentenceId = newerPosition(local, saved)?.sentenceId;
  return sentenceId == null ? 0 : Math.max(sentenceIds.indexOf(sentenceId), 0);
}

export type StudyVariant = {
  id: string;
  label: string;
  // O áudio ligado à variante, só quando já está pronto; a duração vem junto para a tela não esperar outra consulta.
  audioFileId: string | null;
  audioDurationMs: number | null;
  // Última frase vista no Desvendar; `sentenceId` vazio é o fim do texto (ou a frase apagada).
  savedPosition: SavedPosition | null;
  sentences: StudySentence[];
};

// As escutas do texto, somando as variantes (ideia §2): o total e a divisão por fase, na ordem das fases, só com as que têm escuta.
export type StudyListens = { total: number; byPhase: { phase: Phase; count: number }[] };

// Uma mudança de fase gravada; a lista vem do mais novo para o mais velho (ordem de gravação).
export type StudyPhaseChange = {
  id: string;
  fromPhase: Phase;
  toPhase: Phase;
  selfAssessment: SelfAssessment | null;
  // ISO 8601, horário do aparelho.
  changedAt: string;
};

// Tudo o que o Detalhe e o Desvendar mostram de um texto, de uma vez só.
export type StudyText = {
  id: string;
  number: number;
  title: string;
  sourceUrl: string | null;
  language: Language;
  translationLanguage: Language;
  phase: Phase;
  notes: string;
  tags: string[];
  archived: boolean;
  listens: StudyListens;
  // ISO 8601.
  createdAt: string;
  phaseChanges: StudyPhaseChange[];
  // A velocidade com que o Praticar abre (Ajustes; D10 da 1.7).
  defaultPlaybackRate: PlaybackRate;
  // O fuso de Ajustes: o histórico mostra o dia nele (spec 1.9, D11).
  timezone: Timezone;
  variants: StudyVariant[];
};

export type StudyTextResult = { status: 'found'; text: StudyText } | { status: 'not-found' };
