import { Check, ChevronDown, Flag, Undo2 } from 'lucide-react';
import { type ReactNode, type Ref, useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { MESSAGE } from './form-parts';
import { readyMessage, type SuggestionCounts, suggestedMessage } from './suggestion-counts';
import type { SuggestionNotice } from './use-timing-suggestion';

const BOX = 'grid justify-items-start gap-2.5 max-desk:justify-items-stretch';

function Failure({
  role,
  title,
  detail,
  action,
}: {
  role: 'alert' | undefined;
  title: string;
  detail: string;
  action: ReactNode;
}) {
  return (
    <div
      role={role}
      className={cn(BOX, 'rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm')}
    >
      <b>{title}</b>
      <span>{detail}</span>
      {action}
    </div>
  );
}

// Depois de sugerir: quantas frases ganharam tempo, quantas pedem conferência e o desfazer. Os totais mudam ao ouvir ou
// ajustar e não são anunciados (a região de estado do bloco diz só o que valia ao terminar).
export function ReadyNotice({
  ref,
  counts,
  fresh,
  unsaved,
  onNext,
  onUndo,
}: {
  ref: Ref<HTMLDivElement>;
  counts: SuggestionCounts;
  // O último resultado é esta sugestão; depois de falha, recusa ou descarte o aviso não a chama de pronta.
  fresh: boolean;
  unsaved: boolean;
  onNext: () => void;
  onUndo: () => void;
}) {
  const [title, rest] = fresh ? readyMessage(counts) : suggestedMessage(counts);
  const done = counts.check === 0;
  const undo = (
    <Button variant="ghost" className="min-h-11" onClick={onUndo}>
      <Undo2 aria-hidden />
      Desfazer sugestão
    </Button>
  );
  return (
    <div ref={ref} tabIndex={-1} className={cn(MESSAGE, BOX, done && 'grid-cols-[auto_minmax(0,1fr)] items-center')}>
      {done && <Check aria-hidden className="size-[18px] shrink-0 text-phase-dominar" />}
      <span>
        {done && counts.confirmed ? (
          <>
            <b>Tudo conferido.</b>
            {unsaved && ' Salve para guardar os tempos.'}
          </>
        ) : (
          <>
            <b>{title}</b> {rest}
          </>
        )}
      </span>
      <div className={cn('flex flex-wrap gap-2 max-desk:grid', done && 'col-start-2 max-desk:col-span-full')}>
        {!done && (
          <Button variant="outline" className="min-h-11" onClick={onNext}>
            <ChevronDown aria-hidden />
            Próxima para conferir
          </Button>
        )}
        {undo}
      </div>
    </div>
  );
}

// O que o último cálculo não conseguiu fazer. "Poucas pausas" é anunciado pela região de estado do bloco.
export function SuggestionNoticeBox({
  kind,
  announce,
  uploading,
  onMark,
  onRetry,
  onDismiss,
}: {
  kind: Exclude<SuggestionNotice['kind'], 'ready'>;
  // Já ouvido: voltar à tela não o anuncia de novo.
  announce: boolean;
  uploading: boolean;
  onMark: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const [role] = useState(announce ? ('alert' as const) : undefined);
  const mark = (
    <Button variant="outline" className="min-h-11" disabled={uploading} onClick={onMark}>
      <Flag aria-hidden />
      Marcar tocando
    </Button>
  );
  switch (kind) {
    case 'too-few-pauses':
      return (
        <div className={cn(MESSAGE, BOX)}>
          <span>
            <b>Há poucas pausas neste áudio para sugerir os tempos.</b> Nada foi preenchido.
          </span>
          {mark}
        </div>
      );
    case 'not-downloaded':
      return (
        <Failure
          role={role}
          title="Não foi possível baixar o áudio."
          detail="Nada mudou. Confira a conexão."
          action={
            <Button variant="outline" className="min-h-11" disabled={uploading} onClick={onRetry}>
              Tentar de novo
            </Button>
          }
        />
      );
    case 'unreadable':
      return (
        <Failure
          role={role}
          title="Não foi possível ler este áudio."
          detail="Nada foi preenchido. Os tempos podem ser marcados tocando."
          action={mark}
        />
      );
    case 'discarded':
      return (
        <div role={role} className={cn(MESSAGE, BOX)}>
          <span>
            <b>A sugestão foi descartada.</b> As frases, os tempos ou o áudio mudaram durante o cálculo.
          </span>
          <Button variant="outline" className="min-h-11" onClick={onDismiss}>
            Entendi
          </Button>
        </div>
      );
  }
}
