import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { Check, Play } from 'lucide-react';
import { type Ref, useEffect, useId, useState } from 'react';
import { assessmentQuestion, type SelfAssessment } from '@/domain/phase';
import type { Phase } from '@/domain/texts';
import { originState } from '@/shared/lib/history-state';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { AssessmentChoice, PhaseFailure } from './assessment-choice';
import { usePhaseChange } from './use-phase-change';

const MAIN = 'h-[46px] w-full text-[15px]';
const DISABLED = 'cursor-not-allowed opacity-55';

// Depois da última frase (spec 4.2, D8 a D12): muda a fase com a autoavaliação e vai para o Praticar ali mesmo.
export function EndPanel({
  total,
  textId,
  variante,
  phase,
  hasAudio,
  onAgain,
  headingRef,
}: {
  total: number;
  textId: string;
  variante: string | undefined;
  phase: Phase;
  hasAudio: boolean;
  onAgain: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  const navigate = useNavigate();
  const questionId = useId();
  const whyId = useId();
  const change = usePhaseChange(textId);
  const [assessment, setAssessment] = useState<SelfAssessment | null>(null);
  const [failed, setFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  // A fase de quando se tocou: a releitura traz a nova antes de a tela sair, e o painel não se refaz no caminho.
  const [sentFrom, setSentFrom] = useState<Phase | null>(null);
  const pending = sentFrom !== null;
  const shown = sentFrom ?? phase;
  const assessing = shown === 'new' || shown === 'unraveling';
  const headingId = `${questionId}-end`;
  const conflictId = `${questionId}-conflict`;
  // O foco vai ao título depois de o aviso estar na tela e ligado a ele: o leitor lê os dois de uma vez.
  useEffect(() => {
    if (conflict) document.getElementById(headingId)?.focus();
  }, [conflict, headingId]);
  // Como o seletor de modos: substitui a entrada e guarda a origem, e o Voltar segue saindo para o Detalhe.
  const practice = { to: '/textos/$textId/praticar', params: { textId }, search: { variante } } as const;

  async function submit() {
    if (pending || assessment === null) return;
    setSentFrom(phase);
    setConflict(false);
    const outcome = await change(phase, 'practicing', assessment, { throughUnraveling: phase === 'new' });
    // A tela já saiu do fim: a resposta não navega sozinha.
    if (outcome === null) return;
    if (outcome.status === 'recorded') {
      await navigate({ ...practice, replace: true, state: true });
      return;
    }
    setSentFrom(null);
    setFailed(outcome.status === 'failed');
    if (outcome.status === 'conflict') setConflict(true);
  }

  return (
    <div className="m-auto w-full max-w-[380px] py-[18px] text-center">
      <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-[color-mix(in_oklab,var(--phase-desvendar)_14%,transparent)] text-phase-desvendar">
        <Check aria-hidden className="size-6" />
      </div>
      <h2
        id={headingId}
        aria-describedby={conflict ? conflictId : undefined}
        ref={headingRef}
        tabIndex={-1}
        className="mb-[18px] font-read text-2xl leading-tight font-medium outline-none"
      >
        {total === 1 ? 'Você chegou ao fim da única frase' : `Você chegou ao fim das ${total} frases`}
      </h2>
      {conflict && (
        <p id={conflictId} className="mb-3 rounded-[10px] border border-border px-3 py-[9px] text-left text-[13.5px]">
          A fase mudou em outra aba.
        </p>
      )}
      {!hasAudio ? (
        <>
          <Button type="button" aria-disabled="true" aria-describedby={whyId} className={cn(MAIN, DISABLED)}>
            <Play aria-hidden />
            Ir para Praticar
          </Button>
          <p id={whyId} className="mt-2 text-[13px] text-muted-foreground">
            Para praticar, envie o áudio.
          </p>
          <Link
            to="/textos/$textId/editar"
            params={{ textId }}
            search={{ passo: 3, variante }}
            className={cn(buttonVariants({ variant: 'outline' }), 'mt-3 h-11 w-full')}
          >
            Enviar áudio
          </Link>
        </>
      ) : assessing ? (
        <>
          <h3 id={questionId} className="mb-0.5 text-left text-[15px] font-semibold">
            {assessmentQuestion('unraveling')}
          </h3>
          <p className="mb-2.5 text-left text-[13px] text-muted-foreground">Fica no histórico do texto.</p>
          <AssessmentChoice
            labelledBy={questionId}
            name={`${questionId}-assessment`}
            value={assessment}
            onChange={(value) => {
              setAssessment(value);
              // Outra escolha apaga o aviso da tentativa anterior (protótipo).
              if (!pending) setFailed(false);
            }}
            compact
            className="mb-3.5"
          />
          {failed && <PhaseFailure pending={pending} onRetry={() => void submit()} className="mb-3 text-left" />}
          <Button
            type="button"
            aria-disabled={assessment === null || pending}
            aria-describedby={assessment === null ? whyId : undefined}
            onClick={() => void submit()}
            className={cn(MAIN, (assessment === null || pending) && DISABLED)}
          >
            <Play aria-hidden />
            Mudar para Praticar
          </Button>
          {assessment === null && (
            <p id={whyId} className="mt-2 text-[13px] text-muted-foreground">
              Escolha quanto você entende.
            </p>
          )}
          <Link
            {...practice}
            replace
            state={true}
            className={cn(buttonVariants({ variant: 'ghost' }), 'mt-1.5 h-11 w-full')}
          >
            Praticar sem mudar a fase
          </Link>
        </>
      ) : (
        <Link {...practice} replace state={true} className={cn(buttonVariants(), MAIN)}>
          <Play aria-hidden />
          Ir para Praticar
        </Link>
      )}
      <div className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-border pt-1.5">
        <Button type="button" variant="ghost" className="h-11" onClick={onAgain}>
          Ver de novo
        </Button>
        <Link
          to="/textos/$textId"
          params={{ textId }}
          search={{ variante }}
          state={origin}
          className={cn(buttonVariants({ variant: 'ghost' }), 'h-11')}
        >
          Voltar ao texto
        </Link>
      </div>
    </div>
  );
}
