import { PHASES, type Phase } from './texts';

export const SELF_ASSESSMENTS = [60, 80, 95] as const;
export type SelfAssessment = (typeof SELF_ASSESSMENTS)[number];

export type StudyMode = 'unravel' | 'practice' | 'dominate';

const STUDY_MODES: readonly StudyMode[] = ['unravel', 'practice', 'dominate'];

// De "Novo" só se sai para "Desvendando", sem avaliação (nada a avaliar ainda); de volta a "Novo" não se vai.
// Nas outras mudanças a avaliação é obrigatória, inclusive ao voltar de fase.
export function isValidPhaseChange(from: Phase, to: Phase, assessment: SelfAssessment | null): boolean {
  if (from === to || to === 'new') return false;
  if (from === 'new') return to === 'unraveling' && assessment === null;
  return assessment !== null;
}

export function nextPhase(phase: Phase): Phase | null {
  return PHASES[PHASES.indexOf(phase) + 1] ?? null;
}

// Pergunta pela fase de onde se sai (D13); de "Novo" não há o que avaliar.
export function assessmentQuestion(from: Phase): string | null {
  switch (from) {
    case 'new':
      return null;
    case 'unraveling':
      return 'Quanto você entende lendo?';
    case 'practicing':
      return 'Quanto você entende lendo e ouvindo?';
    case 'mastering':
    case 'done':
      return 'Quanto você entende só ouvindo?';
  }
}

export function primaryMode(phase: Phase): StudyMode {
  switch (phase) {
    case 'new':
    case 'unraveling':
      return 'unravel';
    case 'practicing':
      return 'practice';
    case 'mastering':
    case 'done':
      return 'dominate';
  }
}

export function otherModes(phase: Phase): [StudyMode, StudyMode] {
  const primary = primaryMode(phase);
  const [first, second] = STUDY_MODES.filter((mode) => mode !== primary);
  // Sempre sobram dois dos três modos.
  return [first as StudyMode, second as StudyMode];
}

export function primaryActionLabel(phase: Phase): string {
  switch (phase) {
    case 'new':
      return 'Começar a desvendar';
    case 'unraveling':
      return 'Continuar desvendando';
    case 'practicing':
      return 'Continuar praticando';
    case 'mastering':
      return 'Continuar dominando';
    case 'done':
      return 'Ouvir no Dominar';
  }
}

export type PhaseChangeLike = {
  id: string;
  fromPhase: Phase;
  toPhase: Phase;
  selfAssessment: SelfAssessment | null;
  changedAt: string;
};

// `started`: "Desvendar iniciado" (new → unraveling); `back`: "Voltou para X"; `moved`: "X"; `created`: "Cadastrado".
export type HistoryEntry =
  | { key: string; kind: 'started' | 'moved' | 'back'; phase: Phase; assessment: SelfAssessment | null; at: string }
  | { key: string; kind: 'created'; phase: null; assessment: null; at: string };

// As mudanças já vêm do mais novo para o mais velho; "Cadastrado" fecha a lista (D17).
export function historyEntries(changes: readonly PhaseChangeLike[], createdAt: string): HistoryEntry[] {
  const entries: HistoryEntry[] = changes.map((change) => ({
    key: change.id,
    kind:
      change.fromPhase === 'new' && change.toPhase === 'unraveling'
        ? 'started'
        : PHASES.indexOf(change.toPhase) < PHASES.indexOf(change.fromPhase)
          ? 'back'
          : 'moved',
    phase: change.toPhase,
    assessment: change.selfAssessment,
    at: change.changedAt,
  }));
  entries.push({ key: 'created', kind: 'created', phase: null, assessment: null, at: createdAt });
  return entries;
}

// O histórico mostra o dia no fuso padrão do app até a 1.9 trazer o do usuário; o mesmo no servidor e no navegador, para a
// hidratação não divergir. O ano só aparece quando difere do atual.
export const HISTORY_TIMEZONE = 'America/Recife';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

function dayParts(iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HISTORY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { year: get('year'), month: Number(get('month')), day: get('day') };
}

// "05 dez" ou "05 dez 2025".
export function formatHistoryDate(iso: string, nowIso: string): string {
  const at = dayParts(iso);
  const sameYear = at.year === dayParts(nowIso).year;
  return `${at.day} ${MONTHS[at.month - 1]}${sameYear ? '' : ` ${at.year}`}`;
}
