import { Link } from '@tanstack/react-router';
import { Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { memo, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { isTimed, type PlaybackRate, paragraphsOf, untimedCount } from '@/domain/practice';
import type { StudySentence } from '@/domain/study';
import type { ExtractedWord } from '@/domain/words/extract';
import type { Word } from '@/domain/words/ops';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { formatDuration } from '@/shared/lib/format-duration';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { SpeedMenu } from './listen-parts';
import { marksOf } from './reading-words';
import { pickedWord, type WordPick, WordText, type WordTextProps } from './word-text';

// A frase que toca vai enchendo, pelo CSSOM e nunca por `style=` (a CSP barra o atributo vindo do HTML do servidor).
function KaraokeFill({
  root,
  active,
  sentence,
}: {
  root: RefObject<HTMLElement | null>;
  active: number | null;
  sentence: StudySentence | undefined;
}) {
  useEffect(() => {
    const player = getPlayer();
    const container = root.current?.closest('[data-practice]');
    if (player === null || !container || active === null || sentence === undefined || !isTimed(sentence)) return;
    const { startMs, endMs } = sentence;
    const targets = [...container.querySelectorAll<HTMLElement>(`[data-sentence="${active}"],[data-fill="${active}"]`)];
    const paint = () => {
      const done = String(Math.min(1, Math.max(0, (player.getPositionMs() - startMs) / (endMs - startMs))));
      for (const target of targets) target.style.setProperty('--p', done);
    };
    paint();
    const stop = player.subscribePosition(paint);
    return () => {
      stop();
      for (const target of targets) target.style.removeProperty('--p');
    };
  }, [root, active, sentence]);
  return null;
}

const SENTENCE =
  'inline cursor-pointer scroll-my-24 rounded-[4px] bg-[linear-gradient(var(--highlight),var(--highlight))] bg-no-repeat bg-[length:0_100%] p-0 text-left align-baseline [overflow-wrap:anywhere] box-decoration-clone transition-colors hover:underline hover:decoration-muted-foreground hover:decoration-dotted hover:underline-offset-[5px]';

export type ReadingProps = {
  sentences: readonly StudySentence[];
  language: string;
  // A frase que toca (acesa) e a que se repete.
  litIndex: number | null;
  loopIndex: number | null;
  onPick: (index: number) => void;
  scroller: RefObject<HTMLDivElement | null>;
  // Cores ligadas (D19 a D22). Sem elas a leitura é a de sempre.
  colors?: ReadingColors | undefined;
  // Ao lado do texto no computador e abaixo dele no celular.
  legend?: ReactNode;
  // Folga no fim para a última frase passar acima de um aviso que flutua.
  roomForNotice?: boolean;
};

export type ReadingColors = {
  tokens: readonly (readonly ExtractedWord[])[];
  words: ReadonlyMap<string, Word>;
  // A frase do rodapé: só as palavras dela recebem Tab.
  shownIndex: number;
  open: { sentence: number; at: number } | null;
  onWord: (pick: WordPick) => void;
};

const PAST = 'text-[color-mix(in_oklab,var(--foreground)_62%,var(--background))]';
const LOOP = 'outline-[1.5px] outline-offset-[3px] outline-phase-praticar outline-dashed';

// Com cores, o amarelo é de "aprendendo": a frase que toca ganha contorno e um fundo neutro que avança.
const COLORED_SENTENCE =
  'inline cursor-pointer scroll-my-24 rounded-[4px] box-decoration-clone bg-[linear-gradient(color-mix(in_srgb,var(--foreground)_11%,transparent),color-mix(in_srgb,var(--foreground)_11%,transparent))] bg-no-repeat bg-[length:0_100%] [overflow-wrap:anywhere] transition-colors';

// Só aparece com o foco do teclado: mantém o Tab e o "tocar esta frase" sem pôr botão em volta de botões.
const PLAY_SENTENCE =
  'sr-only focus-visible:not-sr-only focus-visible:mr-1 focus-visible:inline-flex focus-visible:size-6 focus-visible:items-center focus-visible:justify-center focus-visible:rounded-full focus-visible:bg-foreground focus-visible:text-background focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

type LineProps = {
  sentence: StudySentence;
  index: number;
  lit: boolean;
  past: boolean;
  loop: boolean;
};

// Uma frase por componente memoizado, só com props que mudam com ela: na troca de frase só a que sai e a que entra
// redesenham (e, num pulo, as que passam a ser lidas ou deixam de ser).
const PlainLine = memo(function PlainLine({
  sentence,
  index,
  lit,
  past,
  loop,
  onPick,
}: LineProps & { onPick: (index: number) => void }) {
  if (!isTimed(sentence)) {
    return <span className="text-muted-foreground [overflow-wrap:anywhere]">{sentence.original} </span>;
  }
  return (
    <span>
      <button
        type="button"
        data-sentence={index}
        data-loop={loop ? '' : undefined}
        aria-current={lit ? 'true' : undefined}
        onClick={() => onPick(index)}
        className={cn(
          SENTENCE,
          past && PAST,
          lit && 'bg-highlight-soft bg-[length:calc(var(--p,0)*100%)_100%]',
          loop && LOOP,
        )}
      >
        {sentence.original}
      </button>{' '}
    </span>
  );
});

const ColoredLine = memo(function ColoredLine({
  sentence,
  index,
  lit,
  past,
  loop,
  tokens,
  marks,
  tabbable,
  openAt,
}: LineProps & Omit<WordTextProps, 'text'>) {
  const words = <WordText text={sentence.original} tokens={tokens} marks={marks} tabbable={tabbable} openAt={openAt} />;
  if (!isTimed(sentence)) {
    return (
      <span data-line={index} className="text-muted-foreground [overflow-wrap:anywhere]">
        {words}{' '}
      </span>
    );
  }
  return (
    <span data-line={index}>
      <span
        data-sentence={index}
        data-loop={loop ? '' : undefined}
        className={cn(
          COLORED_SENTENCE,
          past && PAST,
          lit && 'bg-[length:calc(var(--p,0)*100%)_100%] outline-2 outline-offset-1 outline-foreground outline-solid',
          loop && LOOP,
        )}
      >
        <button
          type="button"
          aria-label={sentence.original}
          aria-current={lit ? 'true' : undefined}
          className={PLAY_SENTENCE}
        >
          <Play aria-hidden className="size-3 fill-current" />
        </button>
        {words}
      </span>{' '}
    </span>
  );
});

const NO_TOKENS: readonly ExtractedWord[] = [];

// O texto inteiro em parágrafos. Frase com tempo é botão; sem tempo, texto comum e apagado (D11).
export function Reading({
  sentences,
  language,
  litIndex,
  loopIndex,
  onPick,
  scroller,
  colors,
  legend,
  roomForNotice,
}: ReadingProps) {
  const paragraphs = paragraphsOf(sentences);
  // Um ouvinte só para as palavras e frases coloridas; o teclado das frases é o botão de cada uma.
  const body = (
    // biome-ignore lint/a11y/noStaticElementInteractions: idem
    <div
      lang={language}
      className="mx-auto max-w-[62ch] font-read text-[19px] leading-[1.85] desk:text-[22px]"
      onClick={
        colors &&
        ((event) => {
          const word = pickedWord(event.target);
          if (word !== null) return colors.onWord(word);
          const sentence = (event.target as Element).closest<HTMLElement>('[data-sentence]');
          if (sentence !== null) onPick(Number(sentence.dataset.sentence));
        })
      }
      onKeyDown={
        colors &&
        ((event) => {
          const word = event.key === 'Enter' ? pickedWord(event.target) : null;
          if (word === null) return;
          event.preventDefault();
          colors.onWord(word);
        })
      }
    >
      {paragraphs.map((indexes) => (
        <p key={indexes[0]} className="mb-[0.75em]">
          {indexes.map((index) => {
            const sentence = sentences[index] as StudySentence;
            const line = {
              sentence,
              index,
              lit: litIndex === index,
              past: litIndex !== null && index < litIndex,
              loop: loopIndex === index,
            };
            if (colors === undefined) return <PlainLine key={sentence.id} {...line} onPick={onPick} />;
            const tokens = colors.tokens[index] ?? NO_TOKENS;
            return (
              <ColoredLine
                key={sentence.id}
                {...line}
                tokens={tokens}
                marks={marksOf(tokens, colors.words)}
                tabbable={colors.shownIndex === index}
                openAt={colors.open?.sentence === index ? colors.open.at : null}
              />
            );
          })}
        </p>
      ))}
    </div>
  );
  return (
    <div
      ref={scroller}
      className={cn(
        'min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-8 [overscroll-behavior:contain] desk:px-6 desk:pt-11 desk:pb-6',
        roomForNotice && 'scroll-pb-48 pb-48 desk:pb-48',
      )}
    >
      {/* Ligar ou desligar as cores troca os elementos das frases: o preenchimento recomeça nos novos. */}
      <KaraokeFill
        key={colors === undefined ? 'off' : 'on'}
        root={scroller}
        active={litIndex}
        sentence={litIndex === null ? undefined : sentences[litIndex]}
      />
      {legend === undefined ? (
        body
      ) : (
        <div className="mx-auto desk:grid desk:max-w-[1040px] desk:grid-cols-[minmax(0,1fr)_260px] desk:items-start desk:gap-11">
          {body}
          <div className="mx-auto mt-4 max-w-[62ch] font-sans desk:sticky desk:top-0 desk:m-0 desk:w-full">
            {legend}
          </div>
        </div>
      )}
    </div>
  );
}

const SEGMENT = 'flex h-11 min-w-0 shrink grow-[var(--d,1)] basis-0 items-center desk:h-[30px]';

const Segment = memo(function Segment({
  sentence,
  index,
  state,
  looping,
  onPick,
}: {
  sentence: StudySentence;
  index: number;
  state: 'past' | 'current' | 'future';
  looping: boolean;
  onPick: (index: number) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const timed = isTimed(sentence);
  useCssVar(ref, '--d', String(isTimed(sentence) ? (sentence.endMs - sentence.startMs) / 1000 : 1));
  const bar = (
    <i
      data-fill={timed ? index : undefined}
      className={cn(
        'relative block h-2 w-full overflow-hidden rounded-[2px] bg-muted transition-[height] duration-150 after:absolute after:inset-0 after:origin-left after:scale-x-[var(--p,0)] after:bg-phase-praticar after:content-[""]',
        state === 'past' && '[--p:1]',
        state === 'current' && 'h-[18px]',
        !timed && 'bg-[repeating-linear-gradient(135deg,var(--muted)_0_4px,transparent_4px_7px)] after:hidden',
        looping && 'outline-[1.5px] outline-offset-1 outline-phase-praticar outline-dashed',
      )}
    />
  );
  if (!timed) {
    return (
      <span ref={ref} className={SEGMENT}>
        {bar}
      </span>
    );
  }
  return (
    // A barra repete as frases do texto, que já são botões lidos em ordem: aqui só o toque e o mouse.
    <button
      ref={ref}
      type="button"
      tabIndex={-1}
      title={sentence.original}
      data-track={index}
      onClick={() => onPick(index)}
      className={cn(SEGMENT, 'cursor-pointer')}
    >
      {bar}
    </button>
  );
});

// A trilha do protótipo: um segmento por frase, largura pela duração, progresso na atual. Também pula.
export function SentenceTrack({
  sentences,
  litIndex,
  loopIndex,
  onPick,
}: Pick<ReadingProps, 'sentences' | 'litIndex' | 'loopIndex' | 'onPick'>) {
  return (
    <div aria-hidden className="mt-1 mb-0.5 flex gap-0.5">
      {sentences.map((sentence, index) => (
        <Segment
          key={sentence.id}
          sentence={sentence}
          index={index}
          state={litIndex === null || index > litIndex ? 'future' : index === litIndex ? 'current' : 'past'}
          looping={loopIndex === index}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

// "0:05 / 0:36": a posição andando de segundo em segundo, sem redesenhar o resto da tela.
function TimeMeta({
  durationMs,
  shownIndex,
  total,
  children,
}: {
  durationMs: number;
  shownIndex: number;
  total: number;
  children: ReactNode;
}) {
  const position = usePlayerPosition(1000);
  return (
    // Colunas laterais iguais: o botão do meio não anda quando o número da frase ganha um algarismo.
    <div className="grid grid-cols-[1fr_auto_1fr] items-center font-mono text-xs font-medium text-muted-foreground max-[23.5rem]:grid-cols-2">
      <span className="whitespace-nowrap">
        {formatDuration(position)} / {formatDuration(durationMs)}
      </span>
      {children}
      <span className="justify-self-end whitespace-nowrap">
        frase {shownIndex + 1}/{total}
      </span>
    </div>
  );
}

export type DockProps = {
  sentences: readonly StudySentence[];
  translationLanguage: string;
  litIndex: number | null;
  shownIndex: number;
  loopIndex: number | null;
  durationMs: number;
  playing: boolean;
  busy: boolean;
  rate: PlaybackRate;
  onPick: (index: number) => void;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onLoop: () => void;
  onRate: (rate: PlaybackRate) => void;
  translated: boolean;
  onTranslated: () => void;
};

// A tradução da frase atual, numa faixa de altura fixa (duas linhas, rola por dentro): trocar de frase não move nada.
function TranslationStrip({
  sentence,
  language,
  toggle,
}: {
  sentence: StudySentence;
  language: string;
  toggle: RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLElement>(null);
  // Fechada pela tecla T com o foco nela, o foco iria para o `body`: vai para o botão que a reabre.
  useLayoutEffect(() => {
    const strip = ref.current;
    return () => {
      if (strip?.contains(document.activeElement)) toggle.current?.focus();
    };
  }, [toggle]);
  const missing = sentence.translation.trim() === '';
  // Cada frase começa do alto, mesmo que a anterior tenha sido rolada.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a troca de frase é o que dispara
  useEffect(() => {
    if (ref.current !== null) ref.current.scrollTop = 0;
  }, [sentence.id]);
  return (
    <section
      ref={ref}
      aria-label="Tradução da frase"
      // Rola por dentro: o teclado precisa alcançá-la.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: idem
      tabIndex={0}
      lang={missing ? undefined : language}
      // A altura sai da fonte da faixa, igual com ou sem tradução; o aviso só muda a fonte do texto dele.
      className="mt-2.5 grid h-[calc(2*1.45em+20px)] items-center overflow-y-auto border-b border-border px-1 py-2.5 text-center font-read text-[17px] leading-[1.45] [overflow-wrap:anywhere] [overscroll-behavior:contain] desk:text-[19px]"
    >
      {missing ? (
        <span className="font-sans text-sm text-muted-foreground">Esta frase não tem tradução.</span>
      ) : (
        <span className="italic">{sentence.translation}</span>
      )}
    </section>
  );
}

// A base da tela: trilha, tempo, controles e, no computador, as teclas.
export function Dock(props: DockProps) {
  const { sentences, litIndex, shownIndex, loopIndex, durationMs, playing, busy, rate, translated } = props;
  const shown = sentences[shownIndex];
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div className="border-t border-border bg-card px-4 pt-0.5 pb-5 max-desk:rounded-t-[22px] desk:pt-1.5 desk:pb-[18px]">
      <div className="mx-auto max-w-[760px] desk:px-6">
        {translated && shown !== undefined && (
          <TranslationStrip sentence={shown} language={props.translationLanguage} toggle={toggle} />
        )}
        <SentenceTrack sentences={sentences} litIndex={litIndex} loopIndex={loopIndex} onPick={props.onPick} />
        <TimeMeta durationMs={durationMs} shownIndex={shownIndex} total={sentences.length}>
          <button
            ref={toggle}
            type="button"
            aria-expanded={translated}
            aria-keyshortcuts="t"
            className="min-h-11 cursor-pointer whitespace-nowrap rounded-[10px] px-3 font-sans text-[13px] font-semibold text-foreground underline decoration-border underline-offset-4 hover:bg-muted max-[23.5rem]:order-last max-[23.5rem]:col-span-2 max-[23.5rem]:justify-self-center"
            onClick={props.onTranslated}
          >
            {translated ? 'Esconder tradução' : 'Mostrar tradução'}
          </button>
        </TimeMeta>
        <div className="mt-2.5 flex items-center justify-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Repetir a frase"
            aria-pressed={loopIndex !== null}
            className={cn(
              'size-11',
              loopIndex !== null &&
                'bg-[color-mix(in_oklab,var(--phase-praticar)_16%,transparent)] text-phase-praticar',
            )}
            onClick={props.onLoop}
          >
            <Repeat aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Frase anterior"
            className="size-11"
            onClick={props.onPrevious}
          >
            <SkipBack aria-hidden />
          </Button>
          <Button
            type="button"
            data-play=""
            aria-label={busy ? 'Carregando' : playing ? 'Pausar' : 'Tocar'}
            aria-busy={busy || undefined}
            className="size-14 rounded-full bg-foreground p-0 text-background hover:bg-foreground/90"
            onClick={props.onToggle}
          >
            {busy ? (
              <span className="size-[18px] animate-spin rounded-full border-2 border-background/40 border-t-background motion-reduce:animate-none" />
            ) : playing ? (
              <Pause aria-hidden className="size-[22px] fill-current" />
            ) : (
              <Play aria-hidden className="size-[22px] fill-current" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Próxima frase"
            className="size-11"
            onClick={props.onNext}
          >
            <SkipForward aria-hidden />
          </Button>
          <SpeedMenu rate={rate} onChange={props.onRate} />
        </div>
        <p className="mt-3 flex flex-wrap justify-center gap-3.5 text-[12.5px] text-muted-foreground max-desk:hidden">
          <span>
            <Kbd>espaço</Kbd> tocar
          </span>
          <span>
            <Kbd>←</Kbd> <Kbd>→</Kbd> frase
          </span>
          <span>
            <Kbd>R</Kbd> repetir a frase
          </span>
          <span>
            <Kbd>-</Kbd> <Kbd>+</Kbd> velocidade
          </span>
          <span>
            <Kbd>T</Kbd> tradução
          </span>
        </p>
      </div>
    </div>
  );
}

// Marcação pela metade (D11): toca e conta, mas as frases sem tempo não acendem nem pulam.
export function PartialNotice({
  sentences,
  textId,
  variante,
}: {
  sentences: readonly StudySentence[];
  textId: string;
  variante: string | undefined;
}) {
  const missing = untimedCount(sentences);
  if (missing === 0) return null;
  return (
    <div
      role="note"
      className="mx-5 mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-dashed border-phase-praticar/60 bg-card px-3 py-2 text-[13.5px] desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
    >
      <span>
        Falta marcar {missing} de {sentences.length} frases. Elas não acendem nem pulam.
      </span>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={{ passo: 3, modo: 'marcar', variante }}
        className="font-medium text-foreground underline underline-offset-[3px] max-desk:flex max-desk:min-h-11 max-desk:items-center"
      >
        Marcar frases
      </Link>
    </div>
  );
}
