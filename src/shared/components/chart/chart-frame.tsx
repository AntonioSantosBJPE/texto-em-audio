import { type ReactNode, useRef } from 'react';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { type ChartKeys, useChartPoint } from './use-chart-point';

export type ChartTip = { title: string; text: string };
export type ChartTable = {
  caption: string;
  headers: readonly string[];
  rows: readonly { key: string; cells: readonly string[] }[];
};

// Onde o balão aponta, em frações da área do gráfico: da esquerda e de baixo.
export type ChartAnchor = { x: number; y: number };

const percent = (fraction: number) => `${Math.round(fraction * 10000) / 100}%`;

// A casca de todo gráfico: um foco só, balão, anúncio do ponto escolhido pelo teclado e a tabela para leitor de tela. O
// desenho é decorativo (`aria-hidden`); o que ele diz está na tabela.
export function ChartFrame({
  label,
  count,
  keys,
  tip,
  anchor,
  table,
  className,
  children,
}: {
  label: string;
  count: number;
  keys?: ChartKeys | undefined;
  tip: (index: number) => ChartTip;
  anchor: (index: number) => ChartAnchor;
  table: ChartTable;
  className?: string | undefined;
  children: (active: number | null) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { active, byKeyboard, handlers } = useChartPoint(count, keys);
  const shown = active === null ? null : tip(active);
  const at = active === null ? null : anchor(active);
  useCssVar(ref, '--tip-x', percent(at?.x ?? 0));
  useCssVar(ref, '--tip-y', percent(at?.y ?? 0));
  return (
    <div className={cn('min-w-0', className)}>
      {/* biome-ignore lint/a11y/useSemanticElements: `fieldset` é de formulário; isto é um gráfico com um foco só. */}
      <div
        ref={ref}
        role="group"
        aria-label={`${label}. Use as setas para ver cada valor.`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: o foco é o que leva as setas aos valores (D18).
        tabIndex={0}
        className="relative touch-manipulation rounded-md"
        {...handlers}
      >
        {children(active)}
        {shown !== null && (
          // Deslocar pela mesma fração da posição mantém o balão dentro do gráfico sem medir a largura dele.
          <div
            aria-hidden="true"
            data-chart-tip
            className="pointer-events-none absolute bottom-[calc(var(--tip-y)_+_10px)] left-(--tip-x) z-10 w-max max-w-full translate-x-[calc(var(--tip-x)_*_-1)] rounded-lg bg-foreground px-2.5 py-[7px] font-mono text-xs leading-[1.45] font-medium text-background"
          >
            <b className="block font-semibold">{shown.title}</b>
            {shown.text}
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {byKeyboard && shown !== null ? `${shown.title}: ${shown.text}` : ''}
      </p>
      {/* `sr-only` na própria `table` não encolhe: a tabela ignora a largura de 1px e estica a página. */}
      <div className="sr-only">
        <table>
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              {table.headers.map((header) => (
                <th key={header} scope="col">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.key}>
                {row.cells.map((cell, column) =>
                  column === 0 ? (
                    <th key={table.headers[column]} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={table.headers[column]}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
