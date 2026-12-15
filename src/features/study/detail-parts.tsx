import { Link, useLocation } from '@tanstack/react-router';
import { ChevronDown, ChevronLeft, ExternalLink, Pencil, Play, Volume2 } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import type { StudyListens } from '@/domain/study';
import type { IncompleteReason } from '@/domain/text-list';
import type { Phase } from '@/domain/texts';
import { MarkdownNotes } from '@/shared/components/markdown-notes';
import { formatDuration, formatTenths } from '@/shared/lib/format-duration';
import { originState } from '@/shared/lib/history-state';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { buttonVariants } from '@/shared/ui/button';

// As classes vão por extenso (o Tailwind só gera o que lê) e a cor por classe, não por `style=`: o atributo vindo do HTML
// do servidor é barrado pela CSP (`style-src 'self'`).
const STEPS = [
  {
    label: 'Desvendar',
    dot: 'border-phase-desvendar',
    fill: 'bg-phase-desvendar',
    ring: 'shadow-[0_0_0_5px_color-mix(in_oklab,var(--phase-desvendar)_22%,transparent)]',
  },
  {
    label: 'Praticar',
    dot: 'border-phase-praticar',
    fill: 'bg-phase-praticar',
    ring: 'shadow-[0_0_0_5px_color-mix(in_oklab,var(--phase-praticar)_22%,transparent)]',
  },
  {
    label: 'Dominar',
    dot: 'border-phase-dominar',
    fill: 'bg-phase-dominar',
    ring: 'shadow-[0_0_0_5px_color-mix(in_oklab,var(--phase-dominar)_22%,transparent)]',
  },
  {
    label: 'Concluído',
    dot: 'border-phase-concluido',
    fill: 'bg-phase-concluido',
    ring: 'shadow-[0_0_0_5px_color-mix(in_oklab,var(--phase-concluido)_22%,transparent)]',
  },
] as const;

// A trilha das quatro fases com a atual em destaque; o "Novo" ainda não entrou em nenhuma.
function Stepper({ phase }: { phase: Phase }) {
  const reached = PHASE_INFO[phase].filled;
  return (
    <ol aria-label="Fases do estudo" className="mt-1.5 flex list-none p-0">
      {STEPS.map((step, index) => {
        const done = index + 1 < reached;
        const current = index + 1 === reached;
        return (
          <li
            key={step.label}
            aria-current={current ? 'step' : undefined}
            className={cn(
              'relative flex flex-1 flex-col items-center gap-2 text-center text-xs font-medium text-muted-foreground',
              index > 0 &&
                "before:absolute before:top-[7px] before:right-1/2 before:h-0.5 before:w-full before:bg-border before:content-['']",
              (done || current) && index > 0 && 'before:bg-foreground/50',
              current && 'font-semibold text-foreground',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'relative z-[1] size-4 rounded-full border-2 bg-card',
                step.dot,
                done && step.fill,
                current && step.ring,
              )}
            />
            {step.label}
            {done && <span className="sr-only"> (feito)</span>}
          </li>
        );
      })}
    </ol>
  );
}

const OUTLINE_SM = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:min-h-11');

export type EditSearch = { passo?: 2 | 3; modo?: 'marcar'; variante?: string | undefined };

export type Need = { kind: 'sentences' } | { kind: 'audio' } | { kind: 'marking'; missing: number; total: number };

// O que falta na variante aberta (só o primeiro passo) e o atalho que a completa.
function NeedBox({
  need,
  textId,
  variante,
}: {
  need: Exclude<Need, { kind: 'sentences' }>;
  textId: string;
  variante: string | undefined;
}) {
  const copy =
    need.kind === 'audio'
      ? {
          title: 'Falta o áudio.',
          body: 'Você pode ler e ver as traduções. Para ouvir as frases, envie o áudio.',
          action: 'Enviar áudio',
          search: { passo: 3, variante } satisfies EditSearch,
        }
      : {
          title: `Falta marcar ${need.missing} de ${need.total} frases.`,
          body: 'As frases sem marcação ainda não podem ser ouvidas.',
          action: 'Marcar frases',
          search: { passo: 3, modo: 'marcar', variante } satisfies EditSearch,
        };
  return (
    <div className="mt-4 grid gap-2.5 border-t border-border pt-3.5 text-[13.5px] text-muted-foreground">
      <span>
        <b className="text-foreground">{copy.title}</b> {copy.body}
      </span>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={copy.search}
        className={cn(OUTLINE_SM, 'justify-self-start')}
      >
        {copy.action}
      </Link>
    </div>
  );
}

// A fase, a ação principal (a única com a cor de ação) e o que falta na variante aberta.
export function PhaseCard({
  phase,
  textId,
  variante,
  need,
  canPractice,
}: {
  phase: Phase;
  textId: string;
  variante: string | undefined;
  need: Need | null;
  // A variante aberta tem áudio: sem ele o Praticar fica desligado, com o motivo (D11).
  canPractice: boolean;
}) {
  const whyId = useId();
  const info = PHASE_INFO[phase];
  const origin = originState(useLocation({ select: (location) => location.state }));
  const cta = cn(buttonVariants(), 'h-[46px] w-full text-[15px] max-desk:min-h-11');
  const practice = cn(buttonVariants({ variant: 'outline' }), 'h-[46px] px-4 text-[15px] max-desk:min-h-11');
  return (
    <section aria-label="Fase do texto" className="rounded-[14px] border border-border bg-card p-4 shadow-card">
      <Badge variant={info.variant} className="mb-2.5">
        {info.label}
      </Badge>
      <Stepper phase={phase} />
      {need?.kind === 'sentences' ? (
        <>
          <p className="mt-2 text-[13.5px] text-muted-foreground">
            <b className="text-foreground">Este texto ainda não tem frases.</b> Adicione as frases para começar a
            estudar.
          </p>
          <Link to="/textos/$textId/editar" params={{ textId }} search={{ variante }} className={cn(cta, 'mt-1')}>
            Adicionar frases
          </Link>
        </>
      ) : (
        <div className="mt-4 grid gap-2 desk:grid-cols-[minmax(0,1fr)_auto]">
          <Link to="/textos/$textId/desvendar" params={{ textId }} search={{ variante }} state={origin} className={cta}>
            {phase === 'new' ? 'Começar a desvendar' : 'Desvendar'}
          </Link>
          {canPractice ? (
            <Link to="/textos/$textId/praticar" params={{ textId }} search={{ variante }} className={practice}>
              <Play aria-hidden className="fill-current" />
              Praticar
            </Link>
          ) : (
            // Desligado de verdade para o leitor de tela e o teclado, mas na ordem de foco, para o motivo ser lido.
            <button
              type="button"
              aria-disabled="true"
              aria-describedby={whyId}
              className={cn(practice, 'cursor-not-allowed opacity-55')}
            >
              <Play aria-hidden className="fill-current" />
              Praticar
            </button>
          )}
          {!canPractice && (
            <p id={whyId} className="m-0 text-[13px] text-muted-foreground desk:col-span-2">
              Para praticar, envie o áudio.
            </p>
          )}
        </div>
      )}
      {need !== null && need.kind !== 'sentences' && <NeedBox need={need} textId={textId} variante={variante} />}
    </section>
  );
}

const PHASE_ACTIVITY: Record<Phase, string> = {
  new: 'Novo',
  unraveling: 'Desvendar',
  practicing: 'Praticar',
  mastering: 'Dominar',
  done: 'Concluído',
};

// "Praticar: 23 · Dominar: 41": só com escuta em mais de uma fase (D7).
export function listenSplit(listens: StudyListens): string | null {
  if (listens.byPhase.length < 2) return null;
  return listens.byPhase.map((item) => `${PHASE_ACTIVITY[item.phase]}: ${item.count}`).join(' · ');
}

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
        lang={text.language}
        className="mt-1.5 mb-2.5 font-read text-[32px] leading-[1.1] font-medium tracking-[-0.02em] [overflow-wrap:anywhere] desk:text-[40px]"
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

export function BackLink({ onClick }: { onClick: (event: React.MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <Link
      to="/textos"
      onClick={onClick}
      className="-ml-1 flex w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground max-desk:min-h-11"
    >
      <ChevronLeft aria-hidden className="size-4" />
      Textos
    </Link>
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
