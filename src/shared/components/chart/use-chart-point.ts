import { type KeyboardEvent, type PointerEvent, useState } from 'react';

// Quantos pontos cada seta anda. O mapa usa outra tabela: ali a semana é coluna.
export type ChartKeys = Readonly<Record<string, number>>;
const SIDE_ARROWS: ChartKeys = { ArrowLeft: -1, ArrowRight: 1 };

// O ponto escolhido de um gráfico: mouse, toque e teclado. Cada alvo leva `data-index`, então nada precisa medir a tela.
export function useChartPoint(count: number, keys: ChartKeys = SIDE_ARROWS) {
  const [point, setPoint] = useState<{ index: number; byKeyboard: boolean } | null>(null);
  // Os dados podem encolher (troca de período) com um ponto escolhido.
  const current = point !== null && point.index < count ? point : null;

  const choose = (event: PointerEvent) => {
    const target = (event.target as Element).closest('[data-index]');
    if (target) setPoint({ index: Number(target.getAttribute('data-index')), byKeyboard: false });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Alt+seta é o voltar do navegador.
    if (event.altKey || event.ctrlKey || event.metaKey || count === 0) return;
    const step = keys[event.key];
    let index: number;
    if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = count - 1;
    // A primeira seta abre o ponto mais novo.
    else if (step !== undefined) {
      index = current === null ? count - 1 : Math.min(count - 1, Math.max(0, current.index + step));
    } else {
      if (event.key === 'Escape') setPoint(null);
      return;
    }
    event.preventDefault();
    setPoint({ index, byKeyboard: true });
  };

  return {
    active: current?.index ?? null,
    byKeyboard: current?.byKeyboard ?? false,
    handlers: {
      onKeyDown,
      onPointerDown: choose,
      onPointerMove: choose,
      // No toque o ponteiro "sai" quando o dedo levanta: o balão fica até o foco sair.
      onPointerLeave: (event: PointerEvent) => {
        if (event.pointerType === 'mouse') setPoint(null);
      },
      onBlur: () => setPoint(null),
    },
  };
}
