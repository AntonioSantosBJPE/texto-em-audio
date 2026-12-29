import { SELF_ASSESSMENTS, type SelfAssessment } from '@/domain/phase';
import { RetryButton } from '@/shared/components/retry-button';
import { cn } from '@/shared/lib/utils';

const ASSESSMENT_TEXT: Record<SelfAssessment, string> = {
  60: 'Ainda tropeço em várias frases',
  80: 'Entendo quase tudo',
  95: 'Soa natural',
};

// A autoavaliação, no "Mudar de fase" e no fim do Desvendar (mais baixa lá, onde divide a tela com as outras ações).
export function AssessmentChoice({
  labelledBy,
  name,
  value,
  onChange,
  compact = false,
  className,
}: {
  // O ID da pergunta, que cada tela escreve do seu jeito.
  labelledBy: string;
  name: string;
  value: SelfAssessment | null;
  onChange: (value: SelfAssessment) => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={cn('grid gap-2', className)}>
      {SELF_ASSESSMENTS.map((option) => (
        <label
          key={option}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
            compact ? 'min-h-12 py-2' : 'min-h-11 py-3',
            value === option && 'border-foreground bg-muted',
          )}
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          <b className={cn('font-read font-medium', compact ? 'min-w-[42px] text-[17px]' : 'w-14 text-[22px]')}>
            {option}%
          </b>
          <span className={cn('text-muted-foreground', compact ? 'text-sm' : 'text-[13.5px]')}>
            {ASSESSMENT_TEXT[option]}
          </span>
        </label>
      ))}
    </div>
  );
}

// A mudança de fase não gravou: a escolha fica e o botão tenta de novo, com o foco.
export function PhaseFailure({
  pending,
  onRetry,
  className,
}: {
  pending: boolean;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-destructive/45 bg-card px-3 py-2 text-[13px]',
        className,
      )}
    >
      {/* Um nó novo depois de cada tentativa: o alerta segue montado, e a falha repetida é anunciada de novo. */}
      <span key={pending ? 'trying' : 'failed'} aria-hidden={pending || undefined}>
        Não foi possível mudar a fase. Confira a conexão.
      </span>
      <RetryButton
        className="max-desk:min-h-11 aria-disabled:opacity-50"
        aria-disabled={pending || undefined}
        onClick={onRetry}
      />
    </div>
  );
}
