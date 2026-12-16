// Fusos do Brasil (spec 1.9, D9): só os quatro oficiais, por cidade, ordenados pelo deslocamento. Lista fixa: o nome vai
// ao banco (com CHECK nos mesmos quatro valores) e ao Zod; outros países entram quando o dono pedir.
export const TIMEZONE_NAMES = ['America/Noronha', 'America/Recife', 'America/Manaus', 'America/Rio_Branco'] as const;
export type Timezone = (typeof TIMEZONE_NAMES)[number];

// O padrão de quem nunca abriu Ajustes.
export const DEFAULT_TIMEZONE: Timezone = 'America/Recife';

const CITY: Record<Timezone, string> = {
  'America/Noronha': 'Fernando de Noronha',
  'America/Recife': 'Recife',
  'America/Manaus': 'Manaus',
  'America/Rio_Branco': 'Rio Branco',
};

export const TIMEZONES: readonly { name: Timezone; city: string }[] = TIMEZONE_NAMES.map((name) => ({
  name,
  city: CITY[name],
}));

export function isTimezone(name: unknown): name is Timezone {
  return TIMEZONE_NAMES.some((candidate) => candidate === name);
}

// Deslocamento em minutos (negativo a oeste de Greenwich) do fuso no instante dado, lido do `Intl`.
export function timezoneOffsetMinutes(name: Timezone, atMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: name, timeZoneName: 'longOffset' }).formatToParts(
    new Date(atMs),
  );
  const value = parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
  // "GMT-03:00", "GMT-3" ou só "GMT" (zero).
  const match = /^GMT(?:([+\-−])(\d{1,2})(?::(\d{2}))?)?$/.exec(value);
  if (!match) throw new Error(`Deslocamento ilegível para ${name}: ${value}`);
  if (match[1] === undefined) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === '+' ? minutes : -minutes;
}

// "UTC−3", "UTC+5:30", "UTC±0" (com o sinal de menos tipográfico do protótipo).
export function formatUtcOffset(minutes: number): string {
  if (minutes === 0) return 'UTC±0';
  const sign = minutes < 0 ? '−' : '+';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return `UTC${sign}${hours}${rest === 0 ? '' : `:${String(rest).padStart(2, '0')}`}`;
}

// "Recife (UTC−3)": o texto do botão fechado e das opções.
export function timezoneLabel(name: Timezone, nowMs: number): string {
  return `${CITY[name]} (${formatUtcOffset(timezoneOffsetMinutes(name, nowMs))})`;
}

// O fuso do aparelho, só se for um dos quatro.
export function deviceTimezone(): Timezone | null {
  const name = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isTimezone(name) ? name : null;
}

// Dia (AAAA-MM-DD) que o instante cai naquele fuso. É por aqui que a 1.11 e a 3.1 acham o dia de cada sessão (D10).
export function localDay(iso: string, timezone: Timezone): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}
