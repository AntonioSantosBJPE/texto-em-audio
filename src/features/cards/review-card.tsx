import { ChevronRight, Eye, Headphones, Play, Volume2 } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { DeckCard } from '@/domain/review-queue';
import { useClip } from '@/shared/audio/use-clip';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { ProgressBar } from '@/shared/components/progress-bar';
import { RetryNotice } from '@/shared/components/retry-notice';
import { numberLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';

// Quanto do trecho já tocou, como no protótipo: vazia parada.
function ClipBar({ playing, startMs, endMs }: { playing: boolean; startMs: number; endMs: number }) {
  const position = usePlayerPosition(100);
  const length = endMs - startMs;
  return (
    <ProgressBar
      aria-hidden
      max={length}
      value={playing ? Math.min(length, Math.max(0, position - startMs)) : 0}
      className="h-[3px] w-40 [&::-moz-progress-bar]:bg-[var(--phase-praticar)] [&::-webkit-progress-value]:bg-[var(--phase-praticar)]"
    />
  );
}

export function NewBadge() {
  return (
    <span className="rounded-[5px] bg-[color-mix(in_oklab,var(--phase-desvendar)_13%,transparent)] px-[7px] py-[3px] text-[10.5px] font-semibold text-[var(--phase-desvendar)]">
      NOVO
    </span>
  );
}

// Um card na sua vez. Quem monta troca a `key` a cada vez, e o som do anterior para.
export function ReviewCard({
  card,
  turn,
  position,
  revealed,
  badge,
  onOpen,
}: {
  card: DeckCard;
  turn: number;
  // Onde o card está na sessão ("card 2 de 5"), para quem ouve a tela.
  position: string;
  revealed: boolean;
  // O selo do card ("NOVO" na revisão).
  badge?: ReactNode;
  // Abre a frase no texto (spec 4.5, D7).
  onOpen: () => void;
}) {
  const listening = card.kind === 'listening';
  const clip = useClip({
    id: `${card.cardId}:${turn}`,
    variantId: card.variantId,
    startMs: card.startMs,
    endMs: card.endMs,
  });
  const start = useRef<HTMLHeadingElement>(null);
  const answer = useRef<HTMLElement>(null);
  const originalId = useId();
  const translationId = useId();
  // Só as trocas da própria sessão movem o foco (o card novo e a revelação): a releitura do baralho não remonta nada.
  useEffect(() => start.current?.focus(), []);
  useEffect(() => {
    if (revealed) answer.current?.focus();
  }, [revealed]);
  const playable = card.hasAudio && card.startMs !== null && card.endMs !== null;
  const { listen } = clip;
  // Card que já monta revelado é o que voltou pelo desfazer: não toca sozinho (spec 4.5, D3).
  const [silent] = useState(() => revealed);
  useEffect(() => {
    if (listening && playable && !silent) listen();
  }, [listening, playable, silent, listen]);
  useFocusKeys({
    p: () => {
      if (playable && (listening || revealed)) listen();
    },
  });
  const phase = PHASE_INFO[card.phase];
  const listenButton = (
    <Button
      data-listen
      variant="ghost"
      className="min-h-11 gap-1.5 px-0 font-sans text-[12.5px] font-semibold text-muted-foreground"
      aria-busy={clip.busy}
      onClick={listen}
    >
      <Volume2 aria-hidden="true" />
      Ouvir
    </Button>
  );
  return (
    <div className="rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-6">
      <div className="mb-3 flex items-center justify-between gap-2 font-mono text-[11.5px] tracking-[0.05em] text-muted-foreground uppercase">
        <h2 ref={start} tabIndex={-1} className="m-0 flex items-center gap-1.5 font-mono font-semibold outline-none">
          {listening ? (
            <Headphones aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
          {listening ? 'Escuta' : 'Leitura'}
          <span className="sr-only">, {position}</span>
        </h2>
        {badge}
      </div>
      {listening ? (
        <div className="grid justify-items-center gap-3 py-3">
          {playable && (
            <>
              <button
                type="button"
                data-listen
                data-playing={clip.playing || undefined}
                aria-label="Ouvir frase"
                aria-busy={clip.busy}
                onClick={listen}
                className="grid size-[84px] place-items-center rounded-full bg-foreground text-background outline-offset-4 data-playing:ring-2 data-playing:ring-[var(--phase-praticar)] data-playing:ring-offset-4 data-playing:ring-offset-card focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Play aria-hidden="true" className="size-[30px] fill-current" />
              </button>
              <ClipBar playing={clip.playing} startMs={card.startMs ?? 0} endMs={card.endMs ?? 0} />
            </>
          )}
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
        // O foco vem para cá ao revelar (não para uma nota, que a tecla ainda segurada acionaria), e o nome lê a resposta.
        <section
          ref={answer}
          tabIndex={-1}
          aria-labelledby={listening ? `${originalId} ${translationId}` : translationId}
          className="mt-3.5 grid gap-1.5 border-t border-dashed border-border pt-3.5 outline-none"
        >
          {listening && (
            <p id={originalId} className="m-0 font-read text-[23px] leading-[1.35] font-medium">
              {card.original}
            </p>
          )}
          <p id={translationId} className="m-0 font-read text-[17px] leading-[1.5] text-muted-foreground italic">
            {card.translation}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11.5px] font-medium text-muted-foreground">
            <Badge variant={phase.variant}>{phase.label}</Badge>
            {/* Botão com cara de link: em outra aba o histórico se perderia, e a consulta gravaria a posição. A margem negativa
                dá os 32 px de toque sem crescer o card (o aviso tem de caber em 320×568). */}
            <button
              type="button"
              onClick={onOpen}
              className="-my-1.5 inline-flex min-h-8 items-center gap-0.5 text-left underline decoration-border underline-offset-[3px] hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {/* O nome contém o texto visível (WCAG 2.5.3): por isso um prefixo, e não `aria-label`. */}
              <span className="sr-only">Abrir no texto: </span>#{numberLabel(card.textNumber)} · {card.textTitle} ·
              frase {String(card.sentencePosition + 1).padStart(2, '0')}
              <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
            </button>
            {!listening && playable && (
              <>
                <span aria-hidden="true">·</span>
                {listenButton}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
