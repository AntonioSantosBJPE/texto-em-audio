import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { phaseCounts, quickLists, summarize, tagCounts } from '@/domain/playlist';
import { usePlayer, usePlayerState } from '@/shared/audio/use-player';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { textsLabel, totalLabel } from '@/shared/lib/labels';
import { useIsPhone } from '@/shared/lib/use-phone';
import { cn } from '@/shared/lib/utils';
import { useOnListenDelivered } from '@/shared/listen/use-listen-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { CriterionPicker, PlayOptions } from './criterion-picker';
import { criterionLabel } from './labels';
import { NowPlaying } from './now-playing';
import { PlayingView } from './playing-view';
import { playableTextsQueryOptions, playlistKeys } from './queries';
import { QueueList, ReorderHint } from './queue-list';
import { QuickLists } from './quick-lists';
import { useOuvirSearch } from './use-ouvir-search';
import { usePlaylistQueue } from './use-playlist-queue';

export const OUVIR_TITLE_ID = 'ouvir-title';
export const EMPTY_MESSAGE = 'Nenhum texto nessa seleção. Escolha uma fase, tag ou textos acima.';
export const TRUNCATED_MESSAGE = 'Fila limitada a 500 textos';

function SectionLabel({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mt-[22px] mb-2.5 flex items-baseline justify-between gap-2 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
      <h2 className="m-0 font-[inherit] text-[length:inherit] tracking-[inherit] uppercase">{children}</h2>
      {aside}
    </div>
  );
}

function Empty({ withLink }: { withLink: boolean }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border p-[18px] text-center text-sm text-muted-foreground">
      <p className="m-0">{EMPTY_MESSAGE}</p>
      {withLink && (
        <Link to="/textos" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:h-11')}>
          Ir para Textos
        </Link>
      )}
    </div>
  );
}

export function OuvirPage() {
  const { data } = useSuspenseQuery(playableTextsQueryOptions());
  const { search, change } = useOuvirSearch();
  const queryClient = useQueryClient();
  const player = usePlayer();
  const phone = useIsPhone();
  const [editing, setEditing] = useState(false);
  const playerState = usePlayerState();
  // D14: no celular "Tocar" abre a vista cheia; "Minimizar" volta à montagem, com o foco no botão que a abriu. Entrar em
  // Ouvir com a playlist na fila do motor já abre a vista cheia (ajuste de 16/12/2026); só vale na entrada, não a cada troca.
  const [view, setView] = useState<'assemble' | 'playing'>(() =>
    phone && playerState.playlist !== null && playerState.status !== 'empty' ? 'playing' : 'assemble',
  );
  const playButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (view !== 'assemble' || !restoreFocus.current) return;
    restoreFocus.current = false;
    playButton.current?.focus();
  }, [view]);
  const queue = usePlaylistQueue({ texts: data.texts, playbackRate: data.playbackRate, search, change });
  const { criterion } = search;

  // Uma escuta chegou ao servidor: o total do texto na lista de tocáveis é outro.
  useOnListenDelivered(() => {
    void queryClient.invalidateQueries({ queryKey: playlistKeys.texts() });
  });

  const quicks = useMemo(() => quickLists(data.texts), [data.texts]);
  const phases = useMemo(() => phaseCounts(data.texts), [data.texts]);
  const tags = useMemo(() => tagCounts(data.texts), [data.texts]);
  const summary = summarize(queue.items);

  // A URL do primeiro áudio já em mãos: o toque em "Tocar fila" a encontra pronta (o Safari recusa tocar depois de uma espera).
  const firstVariant = queue.linked ? null : (queue.items[0]?.variantId ?? null);
  useEffect(() => {
    if (firstVariant !== null) player?.prepare(firstVariant);
  }, [player, firstVariant]);

  const summaryBar = (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <div>
        <b className="block font-read text-[22px] font-medium max-desk:text-lg">{totalLabel(summary.durationMs)}</b>
        <span className="block font-mono text-[11.5px] font-medium text-muted-foreground">
          {textsLabel(summary.count)}
          {queue.shuffleOn ? ' · embaralhado' : ''}
          {queue.repeatOn ? ' · repetindo' : ''}
        </span>
      </div>
      <Button
        ref={playButton}
        disabled={summary.count === 0}
        className="h-[46px] px-[22px] text-[15px] max-desk:h-11 max-desk:px-4"
        onClick={() => {
          queue.play();
          if (phone) setView('playing');
        }}
      >
        <Play aria-hidden className="fill-current" />
        {phone ? 'Tocar' : 'Tocar fila'}
      </Button>
    </div>
  );

  const track = {
    idle: queue.items[0],
    idleNext: queue.items.slice(1),
    byVariant: queue.byVariant,
    shuffleOn: queue.shuffleOn,
    repeatOn: queue.repeatOn,
    onShuffle: queue.toggleShuffle,
    onRepeat: queue.toggleRepeat,
    onPlay: queue.play,
  };

  if (phone && view === 'playing') {
    return (
      <PlayingView
        {...track}
        criterion={queue.linked ? criterionLabel(criterion) : ''}
        onBack={() => {
          restoreFocus.current = true;
          setView('assemble');
        }}
      />
    );
  }

  return (
    <div className="grid gap-8 desk:grid-cols-[minmax(0,1fr)_360px] desk:items-start">
      <div className="min-w-0">
        <h1 id={OUVIR_TITLE_ID} tabIndex={-1} className="t-page outline-none">
          Ouvir
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Monte uma fila com os áudios dos seus textos. Cada áudio que chega ao fim conta uma escuta.
        </p>

        {quicks.length > 0 && (
          <>
            <SectionLabel>Playlists rápidas</SectionLabel>
            <QuickLists quicks={quicks} onPick={(next) => change({ criterion: next })} />
          </>
        )}

        <SectionLabel>Montar a fila</SectionLabel>
        <CriterionPicker
          criterion={criterion}
          texts={data.texts}
          phaseCounts={phases}
          tagCounts={tags}
          onChange={(next) => change({ criterion: next })}
        />
        <PlayOptions
          shuffle={queue.shuffleOn}
          repeat={queue.repeatOn}
          onShuffle={queue.toggleShuffle}
          onRepeat={queue.toggleRepeat}
        />
        {phone && summary.count > 0 && summaryBar}

        <SectionLabel
          aside={
            phone && queue.items.length > 0 ? (
              <button
                type="button"
                aria-pressed={editing}
                className="min-h-11 cursor-pointer px-1 font-mono text-[11px] font-semibold tracking-[0.08em] text-foreground uppercase underline underline-offset-4"
                onClick={() => setEditing((on) => !on)}
              >
                {editing ? 'concluir' : 'editar'}
              </button>
            ) : (
              <span>{textsLabel(queue.items.length)}</span>
            )
          }
        >
          {phone ? `Fila · ${queue.items.length}` : 'Fila'}
        </SectionLabel>
        {queue.items.length === 0 ? (
          <Empty withLink={data.texts.length === 0} />
        ) : (
          <div className="grid gap-2">
            {!phone && queue.items.length > 1 && <ReorderHint reorderable={queue.reorderable} />}
            <QueueList
              items={queue.items}
              currentIndex={queue.currentIndex}
              reorderable={queue.reorderable}
              phone={phone}
              editing={editing}
              onRemove={queue.remove}
              onMove={queue.move}
            />
            {queue.truncated && (
              <p role="status" className="m-0 text-center text-[13px] text-muted-foreground">
                {TRUNCATED_MESSAGE}
              </p>
            )}
          </div>
        )}
        {!phone && summaryBar}
      </div>
      {!phone && <NowPlaying {...track} />}
    </div>
  );
}

export function OuvirSkeleton() {
  return (
    <div aria-busy="true">
      <h1 className="t-page">Ouvir</h1>
      <SkeletonStatus label="Carregando os textos">
        <SkeletonBlock size="h-14 w-full" />
        <SkeletonBlock size="h-10 w-2/5" />
        <SkeletonBlock size="h-[60px] w-full" />
        <SkeletonBlock size="h-[60px] w-full" />
      </SkeletonStatus>
    </div>
  );
}

export function OuvirError() {
  const router = useRouter();
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={() => void router.invalidate()}>
      <h1 className="t-page">Ouvir</h1>
    </LoadFailure>
  );
}
