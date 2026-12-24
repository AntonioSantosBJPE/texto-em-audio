import { Check } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useMobileMiniVisible } from '@/shared/audio/use-mini-player-visible';
import { RetryButton } from '@/shared/components/retry-button';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';
import { cn } from '@/shared/lib/utils';

export type Notice = {
  // Muda a cada aviso: o novo substitui o anterior e reinicia a contagem dos 3 s.
  key: number;
  kind: 'ok' | 'info' | 'bad';
  message: string;
  // Só nas falhas: refaz a ação que falhou.
  retry?: () => unknown;
};

export const NOTICE_MS = 3000;

export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const counter = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setNotice(null);
  }, []);

  const show = useCallback((next: Omit<Notice, 'key'>) => {
    clearTimeout(timer.current);
    counter.current += 1;
    const key = counter.current;
    setNotice({ ...next, key });
    // Falha fica até a pessoa agir ou outro aviso chegar.
    if (next.kind !== 'bad') {
      timer.current = setTimeout(() => setNotice((current) => (current?.key === key ? null : current)), NOTICE_MS);
    }
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { notice, show, clear };
}

// Região viva sempre montada (o leitor de tela só anuncia o que muda dentro dela). No celular fica acima da barra
// de baixo; no desktop, no canto da tela.
// `layout`: a do layout autenticado (avisos que valem em qualquer tela). Sem `role="status"`, só `aria-live`, para a tela
// seguir com uma única região de status própria (os testes e o leitor de tela a encontram sem ambiguidade).
export function NoticeRegion({ notice, layout = false }: { notice: Notice | null; layout?: boolean }) {
  // O mini-player fica acima da barra de baixo: o aviso sobe junto para não ficar atrás dele.
  const miniOn = useMobileMiniVisible();
  // Por região: a tela pode ter outra, com o "Tentar de novo" de outra ação.
  const retryId = `notice-${useId()}`;
  return (
    <div
      role={layout ? undefined : 'status'}
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        'pointer-events-none fixed inset-x-3 z-40 grid desk:inset-x-auto desk:right-8 desk:bottom-6 desk:w-[380px]',
        miniOn ? 'bottom-[172px]' : 'bottom-[84px]',
      )}
    >
      {notice !== null && (
        <div
          key={notice.key}
          className={cn(
            'pointer-events-auto flex min-h-11 items-center justify-between gap-3 rounded-[11px] border border-border bg-card px-3.5 py-2.5 text-[13.5px] font-medium shadow-card',
            notice.kind === 'ok' && 'justify-start gap-2',
            notice.kind === 'bad' && 'border-destructive/40 pr-2 text-destructive',
          )}
        >
          {notice.kind === 'ok' && <Check aria-hidden className="size-[15px] shrink-0 text-phase-dominar" />}
          <span>{notice.message}</span>
          {notice.kind === 'bad' && notice.retry !== undefined && (
            <RetryButton
              className="shrink-0 max-desk:h-11"
              data-retry={retryId}
              onClick={(event) =>
                void retryKeepingFocus(event.currentTarget, notice.retry ?? (() => {}), `[data-retry="${retryId}"]`)
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
