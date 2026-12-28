// O que a Hoje já fez hoje neste aparelho (spec 3.2, D5 e D7): a faixa mostrada e o "Hoje não". Uma chave por conta e
// por coisa, com o dia, sobrescrita no dia seguinte.
import { browserStorage } from '@/shared/lib/browser-storage';

export type DeviceDayMark = 'goal-banner' | 'risk-hidden';

const PREFIX: Record<DeviceDayMark, string> = { 'goal-banner': 'hoje:meta-batida', 'risk-hidden': 'hoje:risco-oculto' };

export const deviceDayKey = (mark: DeviceDayMark, userId: string) => `${PREFIX[mark]}:${userId}`;

// Armazenamento indisponível ou cheio: vale até recarregar a página.
const memory = new Map<string, string>();

export function isDayMarked(mark: DeviceDayMark, userId: string, day: string): boolean {
  const key = deviceDayKey(mark, userId);
  if (memory.get(key) === day) return true;
  try {
    return browserStorage()?.getItem(key) === day;
  } catch {
    return false;
  }
}

export function markDay(mark: DeviceDayMark, userId: string, day: string): void {
  const key = deviceDayKey(mark, userId);
  memory.set(key, day);
  try {
    browserStorage()?.setItem(key, day);
  } catch {
    // A memória já guardou.
  }
}
