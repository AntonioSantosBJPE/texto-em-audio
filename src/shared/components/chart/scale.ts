// Passo do eixo: o primeiro que cobre o maior valor em até quatro passos; além da lista, múltiplos do último.
export function niceTop(max: number, steps: readonly number[]): number {
  const last = steps.at(-1) ?? 1;
  const step = steps.find((candidate) => max <= candidate * 4) ?? last * Math.ceil(max / (last * 4));
  return Math.max(1, Math.ceil(max / step)) * step;
}

export const COUNT_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000] as const;

// Um rótulo a cada N, contando do fim: o mais novo sempre aparece.
export function labelled(index: number, count: number, most: number): boolean {
  return (count - 1 - index) % Math.max(1, Math.ceil(count / most)) === 0;
}
