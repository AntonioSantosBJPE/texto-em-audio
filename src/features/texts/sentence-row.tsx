import { Edit3, GitMerge, Scissors, X } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Textarea } from '@/shared/ui/textarea';
import type { SentenceItem } from './editor-model';

export type RowOp = 'menu' | 'cut' | 'edit';

// Ações da linha: identidade fixa, recebem a chave da frase (a lista muda, a função não).
export type RowActions = {
  toggle: (key: string) => void;
  setOp: (key: string, op: RowOp) => void;
  close: (key: string) => void;
  merge: (key: string) => void;
  cut: (key: string, afterWord: number) => void;
  apply: (key: string, text: string) => void;
  draft: (text: string) => void;
  draftText: () => string | undefined;
  takeFocus: (key: string) => boolean;
  remove: (key: string) => void;
};

type Props = {
  item: SentenceItem;
  index: number;
  // Linha dupla depois do fim de parágrafo (menos na última frase).
  paragraphBreak: boolean;
  // `null`: a frase não está aberta.
  op: RowOp | null;
  actions: RowActions;
};

const ACTION = 'max-desk:min-h-11';

export const SentenceRow = memo(function SentenceRow({ item, index, paragraphBreak, op, actions }: Props) {
  const { key } = item;
  const open = op !== null;
  const firstCut = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);

  // Ao abrir "Dividir" ou "Editar", o foco vai para o primeiro controle dele.
  useEffect(() => {
    if (op === 'cut') firstCut.current?.focus();
    if (op === 'edit' && actions.takeFocus(key)) {
      editor.current?.focus();
      editor.current?.select();
    }
  }, [op, actions, key]);

  const words = item.original.split(' ');

  return (
    <li
      className={cn('border-b border-border last:border-b-0', paragraphBreak && 'border-b-[3px] border-double')}
      data-open={open}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          actions.close(key);
        }
      }}
    >
      <button
        type="button"
        data-line={key}
        aria-expanded={open}
        onClick={() => actions.toggle(key)}
        className={cn(
          'grid w-full grid-cols-[28px_minmax(0,1fr)] items-baseline [overflow-wrap:anywhere] gap-2 px-3.5 py-[11px] text-left font-read text-[16.5px] leading-[1.45] hover:bg-muted/45',
          open && 'bg-muted/60',
        )}
      >
        <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span>
          {op === 'cut' || op === 'edit' ? (
            <small className="font-mono text-[11.5px] font-medium text-muted-foreground">
              {op === 'cut' ? 'Onde a frase termina?' : 'Editar frase'}
            </small>
          ) : (
            item.original
          )}
        </span>
      </button>

      {op === 'menu' && (
        <div className="flex flex-wrap gap-1.5 px-3.5 pb-3 desk:pl-[50px]">
          {index > 0 && (
            <Button variant="outline" size="sm" className={ACTION} onClick={() => actions.merge(key)}>
              <GitMerge aria-hidden />
              Juntar com a anterior
            </Button>
          )}
          {words.length > 1 && (
            <Button variant="outline" size="sm" className={ACTION} onClick={() => actions.setOp(key, 'cut')}>
              <Scissors aria-hidden />
              Dividir
            </Button>
          )}
          <Button variant="outline" size="sm" className={ACTION} onClick={() => actions.setOp(key, 'edit')}>
            <Edit3 aria-hidden />
            Editar
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={cn(ACTION, 'text-destructive')}
            onClick={() => actions.remove(key)}
          >
            <X aria-hidden />
            Apagar
          </Button>
        </div>
      )}

      {op === 'cut' && (
        <div className="px-3.5 pb-3 font-read text-[17px] leading-[2.1] [overflow-wrap:anywhere] desk:pl-[50px]">
          {words.map((word, position) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a posição identifica a palavra (pode repetir)
            <span key={position}>
              {word}
              {position < words.length - 1 && (
                <button
                  type="button"
                  ref={position === 0 ? firstCut : undefined}
                  aria-label={`Dividir depois de ${word}`}
                  onClick={() => actions.cut(key, position)}
                  className="mx-0.5 h-7 w-5 rounded-[5px] bg-primary/15 p-0 align-middle font-mono text-sm font-semibold text-[color-mix(in_oklab,var(--primary)_70%,var(--foreground))] hover:bg-primary hover:text-primary-foreground max-desk:h-11 max-desk:w-9"
                >
                  |
                </button>
              )}{' '}
            </span>
          ))}
          <div>
            <Button variant="ghost" size="sm" className={cn(ACTION, 'font-sans')} onClick={() => actions.close(key)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {op === 'edit' && (
        <div className="grid gap-2 px-3.5 pb-3 desk:pl-[50px]">
          <Textarea
            ref={editor}
            aria-label={`Frase ${index + 1}`}
            defaultValue={actions.draftText() ?? item.original}
            onChange={(event) => actions.draft(event.target.value)}
            className="min-h-16 px-3 py-2 text-base"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                actions.apply(key, event.currentTarget.value);
              }
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className={ACTION}
              onClick={() => actions.apply(key, editor.current?.value ?? item.original)}
            >
              Aplicar
            </Button>
            <Button variant="ghost" size="sm" className={ACTION} onClick={() => actions.close(key)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </li>
  );
});
