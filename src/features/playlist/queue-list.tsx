import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PlayableText } from '@/domain/playlist';
import { formatDuration } from '@/shared/lib/format-duration';
import { numberLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { Kbd } from '@/shared/ui/kbd';

export const REORDER_HINT = 'Desligue Embaralhar para reordenar';

type Props = {
  items: readonly PlayableText[];
  // Posição da faixa que toca (a fila é a do motor); -1 na prévia.
  currentIndex: number;
  // Falso com Embaralhar ligado e nada tocando (decisão 2): a alça fica desligada, o × continua.
  reorderable: boolean;
  // Celular: sem arrastar; "editar" liga ×, subir e descer.
  phone: boolean;
  editing: boolean;
  // Na playlist "Há mais tempo sem ouvir", cada linha diz há quanto tempo.
  showIdle?: boolean;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  // Tirou o último que dava para tirar: não sobrou "×" para receber o foco.
  onNoNeighbor: () => void;
};

function idleLabel(days: number | null): string {
  if (days === null) return 'nunca ouvido';
  if (days === 0) return 'ouvido hoje';
  return days === 1 ? 'ouvido ontem' : `ouvido há ${days} dias`;
}

const ICON_BUTTON =
  'grid size-7 shrink-0 cursor-pointer place-items-center rounded-[7px] border-0 bg-transparent text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent max-desk:size-11';

// A lista da fila (design 3.2). Arrastar nativo com o mouse, Alt+↑/↓ na alça e, no celular, subir e descer.
export function QueueList(props: Props) {
  const { items, currentIndex, reorderable, phone, editing, showIdle, onRemove, onMove, onNoNeighbor } = props;
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // Depois de mover pelo teclado o foco volta ao mesmo item, que mudou de lugar; depois de tirar, vai ao vizinho.
  const focusId = useRef<string | null>(null);
  const root = useRef<HTMLUListElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a mudança da lista é o gatilho
  useEffect(() => {
    if (focusId.current === null) return;
    const [id, kind] = focusId.current.split('|');
    if (kind === 'remove') {
      focusId.current = null;
      root.current?.querySelector<HTMLElement>(`[data-remove="${id}"]`)?.focus();
      return;
    }
    const handles = [...(root.current?.querySelectorAll<HTMLElement>(`[data-move-handle="${id}"]`) ?? [])];
    focusId.current = null;
    // O mesmo botão que foi usado; se ele ficou desligado (chegou à ponta), o outro do mesmo item.
    const usable = handles.filter((handle) => !(handle as HTMLButtonElement).disabled);
    (usable.find((handle) => handle.dataset.moveKind === kind) ?? usable[0])?.focus();
  }, [items]);

  function moveBy(index: number, delta: -1 | 1, kind: 'grip' | 'up' | 'down') {
    const to = index + delta;
    const item = items[index];
    if (item === undefined || to < 0 || to >= items.length) return;
    focusId.current = `${item.variantId}|${kind}`;
    onMove(index, to);
    setAnnouncement(`Texto ${numberLabel(item.number)} na posição ${to + 1} de ${items.length}`);
  }

  function remove(index: number) {
    // O que toca não tem "×": o foco pula para o outro lado dele.
    const removable = (_: PlayableText, at: number) => at !== currentIndex && at !== index;
    const neighbor =
      items.find((item, at) => at > index && removable(item, at)) ?? items.findLast((item, at) => removable(item, at));
    if (neighbor === undefined) onNoNeighbor();
    else focusId.current = `${neighbor.variantId}|remove`;
    onRemove(index);
  }

  return (
    <>
      <ul ref={root} aria-label="Fila" className="m-0 grid list-none gap-1.5 p-0">
        {items.map((item, index) => {
          const current = index === currentIndex;
          const label = numberLabel(item.number);
          return (
            <li
              key={item.variantId}
              aria-current={current ? 'true' : undefined}
              draggable={reorderable && !phone}
              onDragStart={(event) => {
                dragFrom.current = index;
                event.dataTransfer?.setData('text/plain', String(index));
                if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(event) => {
                if (dragFrom.current === null) return;
                event.preventDefault();
                setOver(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const from = dragFrom.current;
                dragFrom.current = null;
                setOver(null);
                if (from !== null && from !== index) {
                  onMove(from, index);
                  setAnnouncement(`Texto ${label} na posição ${index + 1} de ${items.length}`);
                }
              }}
              onDragEnd={() => {
                dragFrom.current = null;
                setOver(null);
              }}
              className={cn(
                'grid items-center gap-2.5 rounded-xl border border-border bg-card py-[9px] pr-2 pl-1.5',
                !phone
                  ? 'grid-cols-[16px_34px_minmax(0,1fr)_auto_auto]'
                  : editing
                    ? 'grid-cols-[34px_minmax(0,1fr)_auto_auto] pl-3'
                    : 'grid-cols-[34px_minmax(0,1fr)_auto] pl-3',
                current && 'border-foreground',
                over === index && 'border-primary',
              )}
            >
              {!phone && (
                <Grip
                  id={item.variantId}
                  label={label}
                  enabled={reorderable}
                  onMove={(delta) => moveBy(index, delta, 'grip')}
                />
              )}
              <span
                className={cn('font-mono text-xs font-semibold', current ? 'text-primary' : 'text-muted-foreground')}
              >
                {label}
              </span>
              <div className="min-w-0">
                <h3 className="m-0 truncate font-read text-[15.5px]/[1.25] font-medium">{item.title}</h3>
                {!phone && (
                  <Badge
                    variant={PHASE_INFO[item.phase].variant}
                    className="mt-[3px] px-[7px] py-0.5 pl-1.5 text-[10.5px]"
                  >
                    {PHASE_INFO[item.phase].label}
                  </Badge>
                )}
                {showIdle && (
                  <span className="block text-xs text-muted-foreground desk:ml-1.5 desk:inline">
                    {idleLabel(item.idleDays)}
                  </span>
                )}
              </div>
              <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
                {formatDuration(item.durationMs)}
              </span>
              {(!phone || editing) &&
                (current ? (
                  <span aria-hidden className={cn(ICON_BUTTON, 'invisible')} />
                ) : (
                  <span className="flex">
                    {phone && (
                      <>
                        <button
                          type="button"
                          data-move-handle={item.variantId}
                          data-move-kind="up"
                          aria-label={`Subir o texto ${label}`}
                          disabled={index === 0 || !reorderable}
                          className={ICON_BUTTON}
                          onClick={() => moveBy(index, -1, 'up')}
                        >
                          <ArrowUp aria-hidden className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          data-move-handle={item.variantId}
                          data-move-kind="down"
                          aria-label={`Descer o texto ${label}`}
                          disabled={index === items.length - 1 || !reorderable}
                          className={ICON_BUTTON}
                          onClick={() => moveBy(index, 1, 'down')}
                        >
                          <ArrowDown aria-hidden className="size-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      data-remove={item.variantId}
                      aria-label={`Tirar o texto ${label} da fila`}
                      className={ICON_BUTTON}
                      onClick={() => remove(index)}
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </span>
                ))}
            </li>
          );
        })}
      </ul>
      <div role="status" className="sr-only">
        {announcement}
      </div>
    </>
  );
}

function Grip({
  id,
  label,
  enabled,
  onMove,
}: {
  id: string;
  label: string;
  enabled: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  return (
    <button
      type="button"
      data-move-handle={id}
      data-move-kind="grip"
      aria-label={`Reordenar o texto ${label}`}
      aria-roledescription="item reordenável"
      aria-disabled={!enabled}
      title={enabled ? 'Arraste para reordenar, ou use Alt+↑ e Alt+↓' : REORDER_HINT}
      className={cn(
        'grid h-7 w-4 place-items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-ring',
        enabled ? 'cursor-grab opacity-60' : 'cursor-not-allowed opacity-30',
      )}
      onKeyDown={(event) => {
        if (!enabled || !event.altKey) return;
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          onMove(event.key === 'ArrowUp' ? -1 : 1);
        }
      }}
    >
      <GripVertical aria-hidden className="size-4" />
    </button>
  );
}

// A dica do teclado, mostrada acima da lista no computador.
export function ReorderHint({ reorderable }: { reorderable: boolean }) {
  if (!reorderable) return <p className="m-0 text-xs text-muted-foreground">{REORDER_HINT}.</p>;
  return (
    <p className="m-0 text-xs text-muted-foreground">
      Arraste, ou use <Kbd>Alt</Kbd> + <Kbd>↑</Kbd> <Kbd>↓</Kbd> na alça.
    </p>
  );
}
