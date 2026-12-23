import { Volume2 } from 'lucide-react';
import { useEffect } from 'react';
import type { DeckCard } from '@/domain/review-queue';
import { useClip } from '@/shared/audio/use-clip';
import { RetryNotice } from '@/shared/components/retry-notice';
import { numberLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';

// Um card na sua vez. Quem monta troca a `key` a cada vez, e o som do anterior para.
export function ReviewCard({ card, turn, revealed }: { card: DeckCard; turn: number; revealed: boolean }) {
  const listening = card.kind === 'listening';
  const clip = useClip({
    id: `${card.cardId}:${turn}`,
    variantId: card.variantId,
    startMs: card.startMs,
    endMs: card.endMs,
  });
  const playable = card.hasAudio && card.startMs !== null && card.endMs !== null;
  const { listen } = clip;
  useEffect(() => {
    if (listening && playable) listen();
  }, [listening, playable, listen]);
  useFocusKeys({
    p: () => {
      if (playable && (listening || revealed)) listen();
    },
  });
  const phase = PHASE_INFO[card.phase];
  const listenButton = (
    <Button data-listen variant="outline" className="min-h-11" aria-busy={clip.busy} onClick={listen}>
      <Volume2 aria-hidden="true" />
      {listening ? 'Ouvir frase' : 'Ouvir'}
    </Button>
  );
  return (
    <div className="rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-6">
      <p className="m-0 mb-3 flex items-center gap-2 font-mono text-[11.5px] tracking-[0.05em] text-muted-foreground uppercase">
        {listening ? 'Escuta' : 'Leitura'}
        {card.reps === 0 && <span className="rounded-full border border-border px-2 py-0.5">NOVO</span>}
      </p>
      {listening ? (
        <div className="grid justify-items-center gap-3 py-3">
          {playable && listenButton}
          {!revealed && (
            <p className="m-0 text-center text-[13px] text-muted-foreground">Ouça e tente entender antes de revelar.</p>
          )}
        </div>
      ) : (
        <p className="m-0 font-read text-2xl leading-[1.35]">{card.original}</p>
      )}
      {(clip.failed || clip.missing) && (
        <RetryNotice role="status" className="mt-3">
          <span>Não foi possível tocar esta frase.</span>
          <Button variant="ghost" onClick={clip.retry}>
            Tentar de novo
          </Button>
        </RetryNotice>
      )}
      {revealed && (
        <div className="mt-4 border-t border-border pt-4">
          {listening && <p className="m-0 mb-2 font-read text-2xl leading-[1.35]">{card.original}</p>}
          <p className="m-0 text-base text-muted-foreground">{card.translation}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
            <Badge variant={phase.variant}>{phase.label}</Badge>
            <span>
              #{numberLabel(card.textNumber)} · {card.textTitle} · frase{' '}
              {String(card.sentencePosition + 1).padStart(2, '0')}
            </span>
            {!listening && playable && listenButton}
          </div>
        </div>
      )}
    </div>
  );
}
