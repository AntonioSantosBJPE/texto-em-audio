import type { Grouping } from '@/domain/progress/search';
import { minutesFromSeconds } from '@/domain/today';

// Dias chegam como "AAAA-MM-DD", já no fuso de Ajustes: aqui só se escreve, sem converter.
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function parts(day: string) {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return { year, month: month - 1, date, weekday: new Date(Date.UTC(year, month - 1, date)).getUTCDay() };
}

export const monthName = (day: string) => MONTHS[parts(day).month] ?? '';
export const dayOfMonth = (day: string) => parts(day).date;

export const dayShort = (day: string) => `${parts(day).date} ${monthName(day)}`;

export const dayWithYear = (day: string) => `${dayShort(day)} ${parts(day).year}`;

export function dayLong(day: string): string {
  const { year, month, date, weekday } = parts(day);
  return `${WEEKDAY_NAMES[weekday]}, ${date} de ${MONTH_NAMES[month]} de ${year}`;
}

export function monthLong(day: string): string {
  const { year, month } = parts(day);
  return `${MONTH_NAMES[month]} de ${year}`;
}

export function dayRange(start: string, end: string): string {
  if (start === end) return dayWithYear(end);
  const first = parts(start).year === parts(end).year ? dayShort(start) : dayWithYear(start);
  return `${first} a ${dayWithYear(end)}`;
}

// "48min", "2h", "9h34".
export function formatStudy(minutes: number): string {
  const whole = Math.floor(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest}min`;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, '0')}`;
}

// Tempo de estudo a partir dos segundos: menos de um minuto conta como estudo, e não pode sair como "0min".
export const studyTime = (seconds: number) =>
  seconds > 0 && seconds < 60 ? 'menos de 1min' : formatStudy(minutesFromSeconds(seconds));

// D5: horas; abaixo de uma hora, minutos.
export function formatAudio(ms: number): string {
  if (ms < 3_600_000) return formatStudy(ms / 60_000);
  return `${(Math.floor(ms / 360_000) / 10).toFixed(1).replace('.', ',')}h`;
}

export const countTexts = (count: number) => (count === 1 ? '1 texto' : `${count} textos`);

// O nome de uma coluna dos gráficos, no balão e na tabela, e o rótulo curto dela no eixo.
export function columnTitle(column: { start: string; end: string }, grouping: Grouping): string {
  if (grouping === 'day') return dayLong(column.start);
  if (grouping === 'week') return `semana de ${dayShort(column.start)} a ${dayShort(column.end)}`;
  return monthLong(column.start);
}

export function columnLabel(start: string, grouping: Grouping): string {
  if (grouping !== 'month') return dayShort(start);
  const month = monthName(start);
  return month === 'jan' ? `jan ${start.slice(2, 4)}` : month;
}
