import { Check } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { CardsSummary } from '@/domain/cards';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { Button } from '@/shared/ui/button';

function summaryText({ total, inCards, waiting }: CardsSummary): string {
  const sentences = total === 1 ? '1 frase' : `${total} frases`;
  if (inCards < total) return `${inCards} de ${sentences}`;
  if (waiting > 0) return `${sentences} · ${waiting} ${waiting === 1 ? 'espera' : 'esperam'} tradução ou marcação`;
  return total === 1 ? 'a única frase' : `todas as ${sentences}`;
}

// A linha "Cards" do Detalhe, da variante aberta.
export function CardsRow({
  summary,
  busy,
  failed,
  onAddAll,
}: {
  summary: CardsSummary;
  busy: boolean;
  failed: boolean;
  onAddAll: () => void;
}) {
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const asked = useRef(false);
  const complete = summary.inCards === summary.total;
  // O botão (ou o "Tentar de novo") sai quando tudo entra: o foco que era dele fica na linha.
  useEffect(() => {
    if (!complete || !asked.current) return;
    asked.current = false;
    if (document.activeElement === document.body) section.current?.focus();
  }, [complete]);
  const addAll = busy
    ? undefined
    : () => {
        asked.current = true;
        onAddAll();
      };
  return (
    <div className="grid gap-2">
      <section
        ref={section}
        tabIndex={-1}
        aria-labelledby={headingId}
        className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-card px-4 py-3.5 shadow-card"
      >
        <div>
          <h2 id={headingId} className="m-0 text-[14.5px] font-semibold">
            Cards
          </h2>
          <p role="status" className="m-0 text-[12.5px] text-muted-foreground">
            {summaryText(summary)}
          </p>
        </div>
        {!complete ? (
          <Button
            type="button"
            variant="outline"
            aria-busy={busy || undefined}
            aria-disabled={busy || undefined}
            className="max-desk:min-h-11 aria-disabled:cursor-progress aria-disabled:opacity-55"
            onClick={addAll}
          >
            Adicionar todas
          </Button>
        ) : (
          summary.waiting === 0 && <Check aria-hidden className="size-4 text-phase-dominar" />
        )}
      </section>
      {failed && !complete && (
        <RetryNotice role="status" className="mb-0">
          <span>Não foi possível adicionar.</span>
          <RetryButton
            variant="ghost"
            className="max-desk:min-h-11"
            aria-disabled={busy || undefined}
            onClick={addAll}
          />
        </RetryNotice>
      )}
    </div>
  );
}
