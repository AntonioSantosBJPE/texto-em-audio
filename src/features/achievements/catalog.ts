// Os textos dos carimbos, os do protótipo (spec 3.2, D19), e como o número de cada um é escrito.
import type { Achievement, AchievementCategory, AchievementProgress, EarnedAchievement } from '@/domain/achievements';

export type StampText = { name: string; center: string; ring: string; unit: string; description: string };

export const STAMPS: Record<Achievement['key'], StampText> = {
  'texts-1': {
    name: 'Primeiro texto concluído',
    center: '1º',
    ring: 'PRIMEIRO TEXTO · CONCLUÍDO ·',
    unit: 'textos concluídos',
    description:
      'Você levou um texto de novo até concluído: desvendou linha a linha, praticou lendo e ouvindo e dominou só com o áudio.',
  },
  'texts-10': {
    name: 'Dez textos',
    center: '10',
    ring: 'DEZ TEXTOS · CONCLUÍDOS ·',
    unit: 'textos concluídos',
    description: 'Dez textos concluídos. É aqui que as palavras começam a se repetir de um texto para o outro.',
  },
  'texts-50': {
    name: 'Cinquenta textos',
    center: '50',
    ring: 'CINQUENTA · TEXTOS · CONCLUÍDOS ·',
    unit: 'textos concluídos',
    description: 'Cinquenta textos concluídos. O que era estranho nos primeiros agora passa com bem menos esforço.',
  },
  'texts-100': {
    name: 'Cem textos',
    center: '100',
    ring: 'CEM TEXTOS · CONCLUÍDOS ·',
    unit: 'textos concluídos',
    description: 'Cem textos concluídos. São cem histórias que você já entende só de ouvir.',
  },
  'listens-100': {
    name: 'Cem escutas',
    center: '100',
    ring: 'CEM ESCUTAS · ÁUDIO ATÉ O FIM ·',
    unit: 'escutas',
    description: 'Cem vezes um áudio tocou até o fim, em qualquer modo ou na playlist.',
  },
  'hours-10': {
    name: 'Dez horas de áudio',
    center: '10h',
    ring: 'DEZ HORAS · DE ÁUDIO · OUVIDAS ·',
    unit: 'horas',
    description:
      'Dez horas de áudio ouvidas. No método, é o tempo de escuta que transforma texto entendido em fala entendida de ouvido.',
  },
  'hours-100': {
    name: 'Cem horas de áudio',
    center: '100h',
    ring: 'CEM HORAS · DE ÁUDIO · OUVIDAS ·',
    unit: 'horas',
    description: 'Cem horas de áudio ouvidas. Com tanto tempo de escuta, o som do idioma já é de casa.',
  },
  'words-100': {
    name: 'Cem palavras',
    center: '100',
    ring: 'CEM PALAVRAS · CONHECIDAS ·',
    unit: 'palavras conhecidas',
    description: 'Cem palavras marcadas como conhecidas no dicionário.',
  },
  'words-500': {
    name: 'Quinhentas palavras',
    center: '500',
    ring: 'QUINHENTAS · PALAVRAS · CONHECIDAS ·',
    unit: 'palavras conhecidas',
    description: 'Quinhentas palavras conhecidas. Muita coisa de um texto novo você já reconhece.',
  },
  'words-1000': {
    name: 'Mil palavras',
    center: '1k',
    ring: 'MIL PALAVRAS · CONHECIDAS ·',
    unit: 'palavras conhecidas',
    description: 'Mil palavras conhecidas. Ignoradas não contam; formas agrupadas contam como uma.',
  },
  'streak-7': {
    name: 'Sete dias de ofensiva',
    center: '7',
    ring: 'SETE DIAS · DE OFENSIVA · SEGUIDOS ·',
    unit: 'dias seguidos',
    description: 'Sete dias seguidos batendo a meta diária. A constância pesa mais que a duração de cada sessão.',
  },
  'streak-30': {
    name: 'Trinta dias',
    center: '30',
    ring: 'TRINTA DIAS · DE OFENSIVA ·',
    unit: 'dias seguidos',
    description: 'Trinta dias seguidos batendo a meta. O estudo já tem lugar no seu dia.',
  },
  'streak-100': {
    name: 'Cem dias',
    center: '100',
    ring: 'CEM DIAS · DE OFENSIVA ·',
    unit: 'dias seguidos',
    description: 'Cem dias seguidos batendo a meta. Um dia de cada vez, e olha onde você chegou.',
  },
  'cards-1': {
    name: 'Primeira revisão',
    center: '1ª',
    ring: 'PRIMEIRA · REVISÃO · DE CARDS ·',
    unit: 'respostas',
    description: 'Você respondeu o primeiro card da revisão.',
  },
  'cards-500': {
    name: 'Quinhentas revisões',
    center: '500',
    ring: 'QUINHENTAS · REVISÕES · DE CARDS ·',
    unit: 'respostas',
    description: 'Quinhentas respostas na revisão de cards. Rever no tempo certo é o que faz a frase ficar.',
  },
  'cards-days-30': {
    name: 'Trinta dias de cards',
    center: '30d',
    ring: 'TRINTA DIAS · REVISANDO CARDS ·',
    unit: 'dias com resposta',
    description: 'Cards respondidos em trinta dias diferentes. Não precisam ser seguidos.',
  },
};

// `color` põe em `--c` a cor da categoria.
export const CATEGORIES: readonly { id: AchievementCategory; label: string; color: string }[] = [
  { id: 'texts', label: 'Textos', color: '[--c:var(--phase-concluido)]' },
  { id: 'listening', label: 'Escuta', color: '[--c:var(--primary)]' },
  { id: 'words', label: 'Palavras', color: '[--c:var(--phase-desvendar)]' },
  { id: 'streak', label: 'Ofensiva', color: '[--c:var(--phase-dominar)]' },
  { id: 'cards', label: 'Cards', color: '[--c:var(--phase-praticar)]' },
];

export const categoryOf = (item: Achievement) => CATEGORIES.find((category) => category.id === item.category);

const HOUR_MS = 3_600_000;
const number = new Intl.NumberFormat('pt-BR');
export const formatCount = (value: number) => number.format(value);

// O número de hoje e o alvo, na unidade mostrada (as horas inteiras), sem passar do alvo.
export function stampProgress(item: Achievement, progress: AchievementProgress): { value: number; goal: number } {
  const per = item.metric === 'audioMs' ? HOUR_MS : 1;
  const goal = item.target / per;
  return { value: Math.min(goal, Math.floor(progress[item.metric] / per)), goal };
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// "05 mar 2027"; `short` tira o ano quando é o corrente (a grade).
export function formatStampDay(day: string, short?: { year: number }): string {
  const [year = '', month = '', date = ''] = day.split('-');
  const label = `${date} ${MONTHS[Number(month) - 1] ?? ''}`;
  return short?.year === Number(year) ? label : `${label} ${year}`;
}

export const earnedDays = (earned: readonly EarnedAchievement[]) => new Map(earned.map((item) => [item.key, item.day]));
