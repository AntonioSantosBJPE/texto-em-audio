import { ChevronRight, Eye, Info, Pause, Volume2 } from 'lucide-react';
import { useRef } from 'react';
import type { HardKind, HardRow } from '@/domain/hard-sentences';
import { useClip } from '@/shared/audio/use-clip';
import { ClipBar } from '@/shared/components/clip-bar';
import { PlayFailure } from '@/shared/components/play-failure';
import { RetryNotice } from '@/shared/components/retry-notice';
import { numberLabel } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

const META = 'm-0 font-mono text-[11.5px] leading-normal font-medium text-muted-foreground';

// "Escuta 3 · Leitura 1": o tipo já superado também conta aqui (ele só não vai ao treino).
function errorsLabel(kinds: readonly HardKind[]): string {
  return (['listening', 'reading'] as const)
    .flatMap((kind) => kinds.filter((entry) => entry.kind === kind && entry.errors > 0))
    .map((entry) => `${entry.kind === 'listening' ? 'Escuta' : 'Leitura'} ${entry.errors}`)
    .join(' · ');
}

function Missing({ children }: { children: string }) {
  return (
    <p className="m-0 flex items-start gap-2 rounded-[10px] bg-muted px-3 py-2 text-[13px] text-muted-foreground">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

export function HardSentence({
  row,
  active,
  revealed,
  onListen,
  onStop,
  onReveal,
  onOpen,
}: {
  row: HardRow;
  // Só a linha que pediu o som o mostra: duas frases do mesmo áudio apareceriam tocando.
  active: boolean;
  revealed: boolean;
  onListen: () => void;
  onStop: () => void;
  onReveal: () => void;
  onOpen: () => void;
}) {
  const box = useRef<HTMLLIElement>(null);
  const justRevealed = useRef(false);
  const clip = useClip({ id: row.sentenceId, variantId: row.variantId, startMs: row.startMs, endMs: row.endMs });
  const { startMs, endMs } = row;
  const playable = row.hasAudio && startMs !== null && endMs !== null && endMs > startMs;
  const playing = active && clip.playing;
  const translated = row.translation.trim() !== '';
  return (
    <li
      ref={box}
      data-sentence={row.sentenceId}
      tabIndex={-1}
      className="grid min-w-0 grid-cols-1 justify-items-start gap-1.5 rounded-[14px] border border-border bg-card p-4 wrap-anywhere shadow-card"
    >
      <p lang={row.language} className="m-0 font-read text-[19px] leading-[1.4] font-medium">
        {row.original}
      </p>
      {translated &&
        (revealed ? (
          // O botão some: o foco vai para a tradução que ele pediu.
          <p
            ref={(node) => {
              if (!node || !justRevealed.current) return;
              justRevealed.current = false;
              node.focus();
            }}
            tabIndex={-1}
            lang={row.translationLanguage}
            className="m-0 flex min-h-11 items-center font-read text-base leading-normal text-muted-foreground italic"
          >
            {row.translation}
          </p>
        ) : (
          <Button
            variant="ghost"
            className="-ml-2.5 min-h-11 px-2.5 text-muted-foreground"
            onClick={() => {
              justRevealed.current = true;
              onReveal();
            }}
          >
            <Eye aria-hidden="true" />
            Ver tradução
          </Button>
        ))}
      {!translated && <Missing>Falta a tradução; fica fora do treino</Missing>}
      {!playable && <Missing>Falta marcar o áudio; fica fora do treino</Missing>}
      <p className={META}>
        #{numberLabel(row.textNumber)} · {row.textTitle} · frase {String(row.sentencePosition + 1).padStart(2, '0')}
      </p>
      <p className={META}>
        Dias com erro: <b className="text-foreground">{errorsLabel(row.kinds)}</b>
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        {playable && (
          <Button
            variant="outline"
            data-listen
            aria-busy={active && clip.busy}
            aria-label={playing ? 'Parar a frase' : undefined}
            className={cn('min-h-11', playing && 'border-foreground bg-muted')}
            onClick={() => {
              if (playing) {
                clip.stop();
                onStop();
                return;
              }
              onListen();
              clip.listen();
            }}
          >
            {playing ? <Pause aria-hidden="true" className="fill-current" /> : <Volume2 aria-hidden="true" />}
            {playing ? 'Parar' : 'Ouvir'}
          </Button>
        )}
        {/* Botão com cara de link: em outra aba o histórico se perderia, e a consulta gravaria a posição (spec 4.5). */}
        <Button type="button" variant="ghost" data-open className="min-h-11" onClick={onOpen}>
          Abrir no texto
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {playing && startMs !== null && endMs !== null && (
        <ClipBar playing startMs={startMs} endMs={endMs} className="w-full" />
      )}
      {active && clip.missing && (
        <PlayFailure missing onRetry={() => clip.retry(box.current)} className="mb-0 justify-self-stretch" />
      )}
      {active && clip.failed && (
        <RetryNotice role="status" className="mb-0 justify-self-stretch">
          <span>Não foi possível tocar esta frase.</span>
          <Button variant="ghost" className="min-h-11" onClick={() => clip.retry(box.current)}>
            Tentar de novo
          </Button>
        </RetryNotice>
      )}
    </li>
  );
}
