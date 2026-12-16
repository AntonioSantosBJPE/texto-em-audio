import { ChevronDown } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PlayableText } from '@/domain/playlist';
import { useRegisterCard } from '@/shared/audio/card-presence';
import { usePlayerState } from '@/shared/audio/use-player';
import { Button } from '@/shared/ui/button';
import { TrackBody, type TrackControls } from './now-playing';

// Com a vista aberta o cartão da faixa já controla o áudio: o mini-player do celular some enquanto ela está na tela.
function CardPresence({ variantId }: { variantId: string }) {
  useRegisterCard(variantId);
  return null;
}

type Props = TrackControls & {
  idle: PlayableText | undefined;
  byVariant: ReadonlyMap<string, PlayableText>;
  // O que montou a fila ("Concluídos + Dominando"); vazio quando a fila que toca não é a da tela.
  criterion: string;
  onBack: () => void;
};

// A vista "Tocando" do celular (D14): tela cheia dentro de Ouvir. "Minimizar" volta à montagem; a fila segue tocando.
export function PlayingView({ criterion, onBack, ...rest }: Props) {
  const state = usePlayerState();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  const position =
    state.playlist !== null && state.queue.length > 0 ? `${state.index + 1} de ${state.queue.length}` : '';
  return (
    <section
      aria-label="Tocando"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background px-[22px] pb-6"
    >
      {state.variantId !== null && <CardPresence variantId={state.variantId} />}
      <div className="flex items-center justify-between py-1.5 pt-3">
        <Button variant="ghost" size="icon" aria-label="Minimizar" className="size-11 cursor-pointer" onClick={onBack}>
          <ChevronDown aria-hidden />
        </Button>
        <p className="m-0 text-center font-mono text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          {criterion}
          {criterion !== '' && position !== '' && <br />}
          {position}
        </p>
        <span aria-hidden className="w-11" />
      </div>
      <TrackBody {...rest} size="full" titleRef={title} />
    </section>
  );
}
