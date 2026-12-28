import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { ChevronDown, ExternalLink, Pencil, Play, Volume2 } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { IncompleteReason } from '@/domain/text-list';
import { MarkdownNotes } from '@/shared/components/markdown-notes';
import { formatDuration, formatTenths } from '@/shared/lib/format-duration';
import { asksTitleFocus } from '@/shared/lib/history-state';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { buttonVariants } from '@/shared/ui/button';

export const OUTLINE_SM = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:min-h-11');

export function Stats({
  sentenceCount,
  audioDurationMs,
  listens,
}: {
  sentenceCount: number;
  audioDurationMs: number | null;
  listens: { total: number; split: string | null };
}) {
  const items = [
    { value: String(listens.total), label: listens.total === 1 ? 'escuta' : 'escutas' },
    { value: String(sentenceCount), label: 'frases' },
    { value: audioDurationMs === null ? '–' : formatDuration(audioDurationMs), label: 'de áudio' },
  ];
  return (
    <div className="grid gap-1.5">
      <dl className="m-0 grid grid-cols-3 gap-2">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex flex-col-reverse rounded-xl border border-border bg-card px-2.5 pt-2.5 pb-[9px]"
          >
            <dt className="font-mono text-[10.5px] font-medium text-muted-foreground">{item.label}</dt>
            <dd className="m-0 font-read text-xl leading-[1.1] font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
      {listens.split !== null && (
        <p className="m-0 px-0.5 font-mono text-[11.5px] font-medium text-muted-foreground">{listens.split}</p>
      )}
    </div>
  );
}

// Fechadas, as notas mostram só o começo; abertas, o texto inteiro, no mesmo lugar.
export function NotesCard({ notes }: { notes: string }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <section className="rounded-[14px] border border-border bg-card px-3.5 py-3 shadow-card">
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-md text-sm font-semibold desk:min-h-8"
        >
          Notas do texto
          <ChevronDown
            aria-hidden
            className={cn('size-[18px] transition-transform duration-150', open && 'rotate-180')}
          />
        </button>
      </h2>
      <div
        id={bodyId}
        // Fechado, só o começo aparece, e o que está cortado não recebe foco.
        inert={!open}
        className={cn(!open && 'max-h-[42px] overflow-hidden [mask-image:linear-gradient(#000_50%,transparent)]')}
      >
        <MarkdownNotes firstHeadingLevel={2}>{notes}</MarkdownNotes>
      </div>
    </section>
  );
}

// Só endereço http(s) vira link (defesa na leitura: o que veio do banco não é confiável); o resto não aparece.
function safeHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

export function DetailHeader({
  text,
  languages,
  variante,
  back,
}: {
  text: {
    id: string;
    number: number;
    title: string;
    language: string;
    sourceUrl: string | null;
    tags: string[];
    archived: boolean;
  };
  // "Inglês → Português", já escrito pela tela.
  languages: string;
  variante: string | undefined;
  back: ReactNode;
}) {
  const sourceHost = text.sourceUrl === null ? null : safeHost(text.sourceUrl);
  const title = useRef<HTMLHeadingElement>(null);
  const wantsFocus = useLocation({ select: (location) => asksTitleFocus(location.state) });
  const router = useRouter();
  useEffect(() => {
    if (!wantsFocus) return;
    title.current?.focus();
    // O pedido vale uma vez: se ficasse na entrada, voltar ou recarregar roubaria o foco e a rolagem.
    const { href, state } = router.state.location;
    router.history.replace(href, { ...state, focusTitle: undefined });
  }, [wantsFocus, router]);
  return (
    <header className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2.5">
        {back}
        <Link to="/textos/$textId/editar" params={{ textId: text.id }} search={{ variante }} className={OUTLINE_SM}>
          <Pencil aria-hidden />
          Editar
        </Link>
      </div>
      <p className="m-0 flex flex-wrap items-center gap-1.5 font-mono text-[11.5px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
        <span>
          #{String(text.number).padStart(3, '0')} · {languages}
          {text.archived ? ' · arquivado' : ''}
        </span>
        {text.sourceUrl !== null && sourceHost !== null && (
          <>
            <span aria-hidden>·</span>
            <a
              href={text.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-sm normal-case underline underline-offset-[3px] max-desk:min-h-11"
            >
              <ExternalLink aria-hidden className="size-[13px]" />
              {sourceHost}
              <span className="sr-only"> (abre em outra aba)</span>
            </a>
          </>
        )}
      </p>
      <h1
        ref={title}
        tabIndex={-1}
        lang={text.language}
        className="outline-none mt-1.5 mb-2.5 font-read text-[32px] leading-[1.1] font-medium tracking-[-0.02em] [overflow-wrap:anywhere] desk:text-[40px]"
      >
        {text.title}
      </h1>
      {text.tags.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {text.tags.map((tag) => (
            <li key={tag}>
              <Badge>{tag}</Badge>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}

const MISSING_LABEL: Record<IncompleteReason, string> = {
  sentences: 'sem frases',
  audio: 'falta áudio',
  marking: 'falta marcação',
};

export type TabVariant = { id: string; label: string; reason: IncompleteReason | null };

// Uma variante só: sem abas. Com mais, a de cada aba que está incompleta diz o que falta nela.
export function VariantTabs({
  variants,
  currentId,
  onSelect,
}: {
  variants: readonly TabVariant[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <fieldset
      className={cn(
        'm-0 mt-3.5 grid min-w-0 gap-[3px] rounded-[10px] border-0 bg-muted p-[3px] desk:max-w-[380px]',
        variants.length === 3 ? 'grid-cols-[minmax(0,1fr)]' : 'grid-cols-[repeat(2,minmax(0,1fr))]',
      )}
    >
      <legend className="sr-only">Variante</legend>
      {variants.map((variant) => {
        const current = variant.id === currentId;
        return (
          <button
            key={variant.id}
            type="button"
            aria-pressed={current}
            onClick={() => onSelect(variant.id)}
            className={cn(
              'min-h-11 cursor-pointer rounded-[7px] px-2 py-1.5 text-[12.5px] leading-[1.25] font-semibold [overflow-wrap:anywhere] text-muted-foreground',
              current && 'bg-card text-foreground shadow-card',
            )}
          >
            {variant.label}
            {!current && variant.reason !== null && (
              <small className="mt-0.5 block font-mono text-[10.5px] font-medium">
                {MISSING_LABEL[variant.reason]}
              </small>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}

export type SentenceView = {
  id: string;
  index: number;
  original: string;
  translation: string;
  hasNote: boolean;
  startMs: number | null;
  playable: boolean;
};

export const sentenceButtonId = (id: string) => `study-sentence-${id}`;

const ROW =
  'grid min-h-11 w-full grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-2.5 border-0 border-b border-border bg-transparent px-1.5 py-[11px] text-left text-inherit';

function RowBody({
  sentence,
  language,
  translationLanguage,
  playing,
  hasAudio,
}: {
  sentence: SentenceView;
  language: string;
  translationLanguage: string;
  playing: boolean;
  hasAudio: boolean;
}) {
  const Icon = playing ? Volume2 : Play;
  return (
    <>
      <span aria-hidden className="pt-[5px] font-mono text-[11.5px] font-medium text-muted-foreground">
        {String(sentence.index + 1).padStart(2, '0')}
      </span>
      <span className="min-w-0">
        <span lang={language} className="block font-read text-[16.5px] leading-[1.4] [overflow-wrap:anywhere]">
          {sentence.original}
          {sentence.hasNote && (
            <span
              role="img"
              aria-label="tem nota"
              title="tem nota"
              className="ml-1.5 inline-block size-1.5 rounded-full bg-phase-desvendar align-middle"
            />
          )}
        </span>
        {sentence.translation !== '' && (
          <span
            lang={translationLanguage}
            className="mt-0.5 block font-read text-[13.5px] leading-[1.4] text-muted-foreground italic [overflow-wrap:anywhere]"
          >
            {sentence.translation}
          </span>
        )}
      </span>
      <span className="flex items-center gap-[5px] pt-[5px] font-mono text-[11.5px] font-medium text-muted-foreground">
        {sentence.playable && sentence.startMs !== null ? (
          <>
            <Icon aria-hidden className="size-[13px]" />
            {formatTenths(sentence.startMs)}
          </>
        ) : (
          hasAudio && 'sem tempo'
        )}
      </span>
    </>
  );
}

// Tocar numa frase ouve só ela. Sem tempo (ou sem áudio) a linha é só texto, nunca um botão.
export function SentenceList({
  sentences,
  language,
  translationLanguage,
  hasAudio,
  playingId,
  onPlay,
  error,
}: {
  sentences: readonly SentenceView[];
  language: string;
  translationLanguage: string;
  hasAudio: boolean;
  playingId: string | null;
  onPlay: (id: string) => void;
  error: ReactNode;
}) {
  const anyPlayable = sentences.some((sentence) => sentence.playable);
  return (
    <section className="mt-[22px] min-w-0 desk:mt-0">
      <h2 className="mb-2 flex justify-between font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        <span>Frases · {sentences.length}</span>
        {anyPlayable && <span className="font-medium">toque para ouvir</span>}
      </h2>
      {error}
      <ul className="m-0 grid list-none p-0">
        {sentences.map((sentence) => {
          const playing = playingId === sentence.id;
          const body = (
            <RowBody
              sentence={sentence}
              language={language}
              translationLanguage={translationLanguage}
              playing={playing}
              hasAudio={hasAudio}
            />
          );
          return (
            <li key={sentence.id} className="contents">
              {sentence.playable ? (
                <button
                  type="button"
                  id={sentenceButtonId(sentence.id)}
                  onClick={() => onPlay(sentence.id)}
                  className={cn(ROW, 'cursor-pointer hover:bg-muted', playing && 'bg-highlight-soft')}
                >
                  {body}
                </button>
              ) : (
                <div className={ROW}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
