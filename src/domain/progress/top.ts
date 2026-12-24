import type { TopText } from './contract';

export const TOP_LIMIT = 7;

export type TopCandidate = TopText & { lastListenedAt: string };

// D14: por escutas no período; empate pelo ouvido mais recentemente.
export function rankTopTexts(rows: readonly TopCandidate[]): TopText[] {
  return rows
    .filter((row) => row.listens > 0)
    .toSorted(
      (a, b) =>
        b.listens - a.listens || Date.parse(b.lastListenedAt) - Date.parse(a.lastListenedAt) || a.number - b.number,
    )
    .slice(0, TOP_LIMIT)
    .map(({ lastListenedAt: _, ...text }) => text);
}
