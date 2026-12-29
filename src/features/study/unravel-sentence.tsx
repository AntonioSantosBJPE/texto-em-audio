import { Eye, Volume2 } from 'lucide-react';
import { type ReactNode, useId, useRef } from 'react';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { MarkdownNotes } from '@/shared/components/markdown-notes';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

// A barra fina sob a frase: acompanha o trecho que toca. A cor e a largura vão por classe e variável CSS, nunca por `style=`
// (a CSP `style-src 'self'` barra o atributo vindo do HTML do servidor).
function ClipBar({ clip }: { clip: ClipView }) {
  const position = usePlayerPosition(100);
  const length = clip.endMs - clip.startMs;
  const percent =
    clip.playing && length > 0 ? Math.min(100, Math.max(0, ((position - clip.startMs) / length) * 100)) : 0;
  const ref = useRef<HTMLElement>(null);
  useCssVar(ref, '--clip', `${percent}%`);
  return (
    <span aria-hidden className="my-2.5 mb-3.5 block h-0.5 overflow-hidden rounded-sm bg-muted">
      <i ref={ref} className="block h-full w-[var(--clip,0%)] bg-phase-desvendar" />
    </span>
  );
}

const WHY = 'mb-3.5 text-[13.5px] text-muted-foreground';

export type ListenView = {
  // Por que "Ouvir" está desligado (aparece escrito, não só em dica).
  blockedReason: string | null;
  busy: boolean;
  onListen: () => void;
  // O aviso de falha ou de áudio apagado, quando houver.
  alert: ReactNode;
  clip: ClipView;
};

// O trecho da frase e se ele está tocando: a barra sob a frase acompanha.
export type ClipView = { startMs: number; endMs: number; playing: boolean };

export type SentenceView = {
  original: string;
  translation: string;
  note: string;
  language: string;
  translationLanguage: string;
};

// A frase atual: o texto, "Ouvir", a tradução escondida e a nota. Só mostra; quem decide é a tela.
export function SentencePanel({
  sentence,
  listen,
  revealed,
  onToggleReveal,
  onReveal,
  cards,
  words,
}: {
  sentence: SentenceView;
  listen: ListenView;
  revealed: boolean;
  onToggleReveal: () => void;
  onReveal: () => void;
  cards: ReactNode;
  // A frase com as palavras coloridas; sem isto, o texto puro.
  words?: ReactNode;
}) {
  const whyId = useId();
  const hasTranslation = sentence.translation.trim() !== '';
  const hasNote = sentence.note.trim() !== '';
  const blocked = listen.blockedReason !== null;
  return (
    <div className="flex min-w-0 flex-col">
      <p
        data-unravel-sentence=""
        lang={sentence.language}
        className="mt-[18px] mb-1 font-read text-[27px] leading-[1.35] font-medium tracking-[-0.01em] [overflow-wrap:anywhere] desk:mt-[18px] desk:text-4xl"
      >
        {words ?? sentence.original}
      </p>
      <ClipBar clip={listen.clip} />
      <div className="mb-3.5 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-listen=""
          aria-disabled={blocked || undefined}
          aria-busy={listen.busy || undefined}
          aria-describedby={blocked ? whyId : undefined}
          className="max-desk:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
          onClick={blocked ? undefined : listen.onListen}
        >
          <Volume2 aria-hidden />
          {listen.busy ? 'Carregando…' : 'Ouvir'}
        </Button>
        {hasTranslation && (
          <Button type="button" variant="outline" size="sm" className="max-desk:min-h-11" onClick={onToggleReveal}>
            <Eye aria-hidden />
            {revealed ? 'Esconder tradução' : 'Mostrar tradução'}
          </Button>
        )}
      </div>
      {listen.blockedReason !== null && (
        <p id={whyId} className={WHY}>
          {listen.blockedReason}
        </p>
      )}
      {listen.alert}
      {hasTranslation ? (
        // Escondida, a tradução fica borrada, fora da leitura de tela e da seleção; o clique é um atalho do mouse (o teclado
        // tem o botão e a tecla T).
        <p
          lang={sentence.translationLanguage}
          aria-hidden={revealed ? undefined : true}
          data-translation={revealed ? 'shown' : 'hidden'}
          onClick={revealed ? undefined : onReveal}
          className={cn(
            'min-h-[27px] font-read text-lg leading-normal text-muted-foreground italic [overflow-wrap:anywhere] desk:text-[21px]',
            !revealed && 'cursor-pointer blur-[7px] select-none',
          )}
        >
          {sentence.translation}
        </p>
      ) : (
        <p className={WHY}>Esta frase ainda não tem tradução.</p>
      )}
      {cards}
      {hasNote && (
        <section className="mt-3.5 rounded-r-lg border-l-[3px] border-phase-desvendar bg-[color-mix(in_oklab,var(--phase-desvendar)_8%,transparent)] px-3 py-2.5">
          <h2 className="mb-0.5 font-mono text-[11px] font-semibold tracking-[0.07em] text-[color-mix(in_oklab,var(--phase-desvendar)_70%,var(--foreground))] uppercase">
            Nota
          </h2>
          <MarkdownNotes firstHeadingLevel={3} className="text-foreground">
            {sentence.note}
          </MarkdownNotes>
        </section>
      )}
    </div>
  );
}
