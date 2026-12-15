// Regra da escuta (spec 1.7, D2 e D3): uma passada conta quando o áudio que de fato tocou nela, cada trecho contado uma
// vez, cobre pelo menos 80% da duração. Pular para a frente deixa buraco, voltar e repetir não soma de novo, e o laço
// numa frase nunca passa de cobrir aquela frase.

export const LISTEN_COVERAGE_PERCENT = 80;

// O horário da escuta vem do aparelho; o servidor recusa o que passa disto no futuro (arquitetura §5).
export const LISTEN_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

// Trecho do áudio que tocou, em ms do áudio (não do relógio). `endMs` é exclusivo.
export type PlayedSpan = { startMs: number; endMs: number };

// A passada guarda só a união dos trechos, ordenada e sem sobreposição: cresce com os buracos, não com o tempo tocado.
export type ListenPass = readonly PlayedSpan[];

export const EMPTY_PASS: ListenPass = [];

// Soma um trecho à passada. Trecho vazio, invertido ou não finito é ignorado; o que passa de `durationMs` é cortado.
// Trechos que se tocam ou se sobrepõem viram um só. Fora de ordem não importa.
export function addPlayedSpan(pass: ListenPass, span: PlayedSpan, durationMs: number): ListenPass {
  if (!Number.isFinite(span.startMs) || !Number.isFinite(span.endMs)) return pass;
  const startMs = Math.max(0, span.startMs);
  const endMs = Math.min(durationMs, span.endMs);
  if (endMs <= startMs) return pass;

  const merged: PlayedSpan[] = [];
  let current: PlayedSpan = { startMs, endMs };
  let placed = false;
  for (const existing of pass) {
    if (existing.endMs < current.startMs) {
      merged.push(existing);
    } else if (existing.startMs > current.endMs) {
      if (!placed) {
        merged.push(current);
        placed = true;
      }
      merged.push(existing);
    } else {
      current = {
        startMs: Math.min(existing.startMs, current.startMs),
        endMs: Math.max(existing.endMs, current.endMs),
      };
    }
  }
  if (!placed) merged.push(current);
  return merged;
}

// Quanto do áudio a passada cobriu, em ms.
export function coveredMs(pass: ListenPass, durationMs: number): number {
  let total = 0;
  for (const span of pass) {
    const startMs = Math.max(0, span.startMs);
    const endMs = Math.min(durationMs, span.endMs);
    if (endMs > startMs) total += endMs - startMs;
  }
  return total;
}

// Conta como escuta? Com 80% exatos conta. Comparação em inteiros (cobertura × 100 contra duração × 80) para não
// depender de arredondamento de ponto flutuante na fronteira. Duração inválida nunca conta.
export function passCounts(pass: ListenPass, durationMs: number): boolean {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return false;
  return coveredMs(pass, durationMs) * 100 >= durationMs * LISTEN_COVERAGE_PERCENT;
}
