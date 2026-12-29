import { useId, useState } from 'react';
import { assessmentQuestion, nextPhase, type SelfAssessment } from '@/domain/phase';
import { PHASES, type Phase } from '@/domain/texts';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { AssessmentChoice, PhaseFailure } from './assessment-choice';
import type { PhaseChangeOutcome } from './use-phase-change';

const DOT: Record<Phase, string> = {
  new: 'bg-muted-foreground',
  unraveling: 'bg-phase-desvendar',
  practicing: 'bg-phase-praticar',
  mastering: 'bg-phase-dominar',
  done: 'bg-phase-concluido',
};

// No celular o painel sobe da borda de baixo; no computador é um diálogo no centro (o mesmo `Dialog`, sem editar `shared/ui`).
const SHEET =
  'max-desk:top-auto max-desk:bottom-0 max-desk:left-0 max-desk:w-full max-desk:max-w-none max-desk:translate-x-0 max-desk:translate-y-0 max-desk:rounded-t-[22px] max-desk:rounded-b-none max-desk:px-5 max-desk:pb-6';

function submitLabel(from: Phase, to: Phase | null): string {
  if (to === null) return 'Mudar de fase';
  if (to === 'done') return 'Concluir texto';
  const activity = PHASE_INFO[to].activity;
  return PHASES.indexOf(to) < PHASES.indexOf(from) ? `Voltar para ${activity}` : `Mudar para ${activity}`;
}

function Panel({
  from,
  pending,
  setPending,
  change,
  onDone,
  onCancel,
}: {
  from: Phase;
  pending: boolean;
  setPending: (pending: boolean) => void;
  change: (from: Phase, to: Phase, assessment: SelfAssessment) => Promise<PhaseChangeOutcome | null>;
  onDone: (outcome: PhaseChangeOutcome) => void;
  onCancel: () => void;
}) {
  const questionId = useId();
  const whyId = useId();
  // Abre com a próxima fase marcada; de Concluído não há próxima e nada vem marcado.
  const [to, setTo] = useState<Phase | null>(nextPhase(from));
  const [assessment, setAssessment] = useState<SelfAssessment | null>(null);
  const [failed, setFailed] = useState(false);
  const choices = PHASES.filter((phase) => phase !== 'new' && phase !== from);
  const question = assessmentQuestion(from);
  const returning = to !== null && PHASES.indexOf(to) < PHASES.indexOf(from);
  const ready = to !== null && assessment !== null;
  const reason = to === null ? 'Escolha a fase e quanto você entende.' : 'Escolha quanto você entende.';

  async function submit() {
    if (pending || to === null || assessment === null) return;
    setPending(true);
    const outcome = await change(from, to, assessment);
    setPending(false);
    // O aviso só sai com outro resultado: o "Tentar de novo" fica, com o foco, durante a tentativa.
    if (outcome === null) return;
    if (outcome.status === 'failed') setFailed(true);
    else onDone(outcome);
  }

  return (
    <>
      <DialogTitle className="sr-only">Mudar de fase</DialogTitle>
      <span className="mb-2 block font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Mudar para
      </span>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {choices.map((phase) => (
          <button
            key={phase}
            type="button"
            aria-pressed={to === phase}
            onClick={() => setTo(phase)}
            className={cn(
              'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] font-semibold text-muted-foreground max-desk:min-h-11',
              to === phase && 'border-foreground text-foreground',
            )}
          >
            <span aria-hidden className={cn('size-[9px] rounded-full', DOT[phase])} />
            {PHASE_INFO[phase].activity}
          </button>
        ))}
      </div>
      <h3 id={questionId} className="m-0 font-read text-[21px] leading-[1.2] font-medium">
        {question}
      </h3>
      <p className="m-0 text-[13px] text-muted-foreground">
        Fica no histórico do texto.{returning || from === 'done' ? ' As escutas continuam.' : ''}
      </p>
      <AssessmentChoice
        labelledBy={questionId}
        name="self-assessment"
        value={assessment}
        onChange={setAssessment}
        className="my-4"
      />
      {failed && <PhaseFailure pending={pending} onRetry={() => void submit()} className="mb-2.5" />}
      <Button
        type="button"
        aria-disabled={!ready || pending}
        aria-describedby={ready ? undefined : whyId}
        onClick={() => void submit()}
        className={cn(
          'h-[46px] w-full text-[15px] max-desk:min-h-11',
          (!ready || pending) && 'cursor-not-allowed opacity-55',
        )}
      >
        {submitLabel(from, to)}
      </Button>
      {!ready && (
        <p id={whyId} className="m-0 mt-2 text-center text-[13px] text-muted-foreground">
          {reason}
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        aria-disabled={pending}
        onClick={() => {
          if (!pending) onCancel();
        }}
        className="mt-1.5 h-[46px] w-full max-desk:min-h-11"
      >
        Cancelar
      </Button>
    </>
  );
}

// Painel (celular) ou diálogo (computador) de "Mudar de fase" (D10, D13, D18). Enquanto grava não fecha, nem por Esc. O corpo
// só existe aberto, então a escolha recomeça a cada abertura.
export function PhaseDialog({
  open,
  from,
  change,
  onDone,
  onClose,
  returnFocusTo,
}: {
  open: boolean;
  from: Phase;
  change: (from: Phase, to: Phase, assessment: SelfAssessment) => Promise<PhaseChangeOutcome | null>;
  onDone: (outcome: PhaseChangeOutcome) => void;
  onClose: () => void;
  returnFocusTo: string;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <DialogContent className={SHEET} finalFocus={() => document.getElementById(returnFocusTo) ?? true}>
        <Panel
          from={from}
          pending={pending}
          setPending={setPending}
          change={change}
          onDone={onDone}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
