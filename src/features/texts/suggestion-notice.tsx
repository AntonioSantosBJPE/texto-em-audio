import { Flag } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { MESSAGE } from './form-parts';
import type { SuggestionNotice } from './use-timing-suggestion';

const BOX = 'grid justify-items-start gap-2.5 max-desk:justify-items-stretch';

function Failure({ title, detail, action }: { title: string; detail: string; action: ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(BOX, 'rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm')}
    >
      <b>{title}</b>
      <span>{detail}</span>
      {action}
    </div>
  );
}

// O que o último cálculo não conseguiu fazer. "Poucas pausas" é anunciado pela região de estado do bloco.
export function SuggestionNoticeBox({
  kind,
  uploading,
  onMark,
  onRetry,
  onDismiss,
}: {
  kind: SuggestionNotice['kind'];
  uploading: boolean;
  onMark: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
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
          title="Não foi possível ler este áudio."
          detail="Nada foi preenchido. Os tempos podem ser marcados tocando."
          action={mark}
        />
      );
    case 'discarded':
      return (
        <div role="alert" className={cn(MESSAGE, BOX)}>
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
