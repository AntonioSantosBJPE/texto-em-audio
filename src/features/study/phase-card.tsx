import { Link, useLocation } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import { useId } from 'react';
import { otherModes, primaryActionLabel, primaryMode, type StudyMode } from '@/domain/phase';
import type { Phase } from '@/domain/texts';
import { originState } from '@/shared/lib/history-state';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { buttonVariants } from '@/shared/ui/button';
import { OUTLINE_SM } from './detail-parts';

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

const MODE_LABEL: Record<StudyMode, string> = { unravel: 'Desvendar', practice: 'Praticar', dominate: 'Dominar' };
const NO_AUDIO_REASON = 'Para praticar ou dominar, envie o áudio.';

const CTA = cn(buttonVariants(), 'mt-4 h-[46px] w-full text-[15px] max-desk:min-h-11');
const ALT = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'flex-1 max-desk:min-h-11');
const DISABLED = 'cursor-not-allowed opacity-55';

type ModeLinkProps = {
  mode: StudyMode;
  textId: string;
  variante: string | undefined;
  className: string;
  // Desvendar leva de onde se veio; os outros modos não.
  origin: ReturnType<typeof originState>;
  children: string;
  playIcon?: boolean;
};

// O modo é um link; sem áudio, Praticar e Dominar viram botões desligados de verdade para o leitor de tela e o teclado, mas na
// ordem de foco, para o motivo ser lido.
function ModeLink({ mode, textId, variante, className, origin, children, playIcon }: ModeLinkProps) {
  const icon = playIcon === true && <Play aria-hidden className="fill-current" />;
  if (mode === 'unravel') {
    return (
      <Link
        to="/textos/$textId/desvendar"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={className}
      >
        {icon}
        {children}
      </Link>
    );
  }
  if (mode === 'practice') {
    return (
      <Link to="/textos/$textId/praticar" params={{ textId }} search={{ variante }} className={className}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <Link
      // A rota do Dominar chega na fase 2 (T07); até lá o link só existe aqui, e o cast sai com ela.
      to={'/textos/$textId/dominar' as '/textos/$textId/praticar'}
      params={{ textId }}
      search={{ variante }}
      className={className}
    >
      {icon}
      {children}
    </Link>
  );
}

function DisabledMode({
  label,
  whyId,
  className,
  playIcon,
}: {
  label: string;
  whyId: string;
  className: string;
  playIcon?: boolean;
}) {
  return (
    <button type="button" aria-disabled="true" aria-describedby={whyId} className={cn(className, DISABLED)}>
      {playIcon === true && <Play aria-hidden className="fill-current" />}
      {label}
    </button>
  );
}

// A fase, a ação principal pelo modo da fase (a única com a cor de ação), os outros modos e o que falta na variante aberta.
export function PhaseCard({
  phase,
  textId,
  variante,
  need,
  hasAudio,
  starting,
  onStart,
  onChangePhase,
  changeLinkId,
}: {
  phase: Phase;
  textId: string;
  variante: string | undefined;
  need: Need | null;
  // A variante aberta tem áudio: sem ele Praticar e Dominar ficam desligados, com o motivo.
  hasAudio: boolean;
  // "Começar a desvendar" grava a mudança antes de abrir o Desvendar.
  starting: boolean;
  onStart: () => void;
  onChangePhase: () => void;
  changeLinkId: string;
}) {
  const whyId = useId();
  const info = PHASE_INFO[phase];
  const origin = originState(useLocation({ select: (location) => location.state }));
  const primary = primaryMode(phase);
  const needsAudio = (mode: StudyMode) => mode !== 'unravel' && !hasAudio;
  const showWhy = !hasAudio && (needsAudio(primary) || otherModes(phase).some(needsAudio));
  const changeLink = phase !== 'new' && (
    <button
      type="button"
      id={changeLinkId}
      onClick={onChangePhase}
      className="mt-2.5 block min-h-9 w-full cursor-pointer rounded-md text-center text-[13px] font-semibold text-muted-foreground underline underline-offset-3 hover:text-foreground max-desk:min-h-11"
    >
      Mudar de fase
    </button>
  );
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
          <Link to="/textos/$textId/editar" params={{ textId }} search={{ variante }} className={cn(CTA, 'mt-1')}>
            Adicionar frases
          </Link>
          {changeLink}
        </>
      ) : (
        <>
          {phase === 'new' ? (
            <button type="button" aria-disabled={starting} onClick={onStart} className={CTA}>
              <Play aria-hidden className="fill-current" />
              {primaryActionLabel(phase)}
            </button>
          ) : needsAudio(primary) ? (
            <DisabledMode label={primaryActionLabel(phase)} whyId={whyId} className={CTA} playIcon />
          ) : (
            <ModeLink mode={primary} textId={textId} variante={variante} origin={origin} className={CTA} playIcon>
              {primaryActionLabel(phase)}
            </ModeLink>
          )}
          <div className="mt-2 flex gap-1.5">
            {otherModes(phase).map((mode) =>
              needsAudio(mode) ? (
                <DisabledMode key={mode} label={MODE_LABEL[mode]} whyId={whyId} className={ALT} />
              ) : (
                <ModeLink key={mode} mode={mode} textId={textId} variante={variante} origin={origin} className={ALT}>
                  {MODE_LABEL[mode]}
                </ModeLink>
              ),
            )}
          </div>
          {showWhy && (
            <p id={whyId} className="m-0 mt-2 text-[13px] text-muted-foreground">
              {NO_AUDIO_REASON}
            </p>
          )}
          {changeLink}
        </>
      )}
      {need !== null && need.kind !== 'sentences' && <NeedBox need={need} textId={textId} variante={variante} />}
    </section>
  );
}
