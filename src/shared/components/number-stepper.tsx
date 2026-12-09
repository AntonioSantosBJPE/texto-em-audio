import { Minus, Plus } from 'lucide-react';
import { cn } from '@/shared/lib/utils';

type NumberStepperProps = {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  // Texto do valor (ex.: "20 min"); sem ele mostra o número.
  format?: (value: number) => string;
  label: string;
  className?: string;
};

const BUTTON =
  'grid size-9 cursor-pointer place-items-center text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-45 disabled:hover:bg-transparent [&_svg]:size-[15px]';

// Controle de número em passos (.stepper-n do protótipo): some nos limites, nunca passa deles.
export function NumberStepper({ value, onChange, min, max, step, format, label, className }: NumberStepperProps) {
  return (
    <fieldset
      aria-label={label}
      className={cn(
        'inline-flex items-center overflow-hidden rounded-[9px] border border-border bg-background',
        className,
      )}
    >
      <button
        type="button"
        aria-label="Menos"
        className={BUTTON}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus aria-hidden />
      </button>
      <b className="min-w-[58px] border-x border-border text-center font-mono text-sm leading-9 font-semibold desk:min-w-[72px]">
        {format ? format(value) : value}
      </b>
      <button
        type="button"
        aria-label="Mais"
        className={BUTTON}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus aria-hidden />
      </button>
    </fieldset>
  );
}
