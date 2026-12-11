import { cn } from '@/shared/lib/utils';

const BAR_COLORS = ['bg-phase-desvendar', 'bg-phase-praticar', 'bg-phase-dominar', 'bg-phase-concluido'] as const;

// A trilha das quatro fases (o "Novo" não preenche nenhuma); escondida no celular, onde o selo basta.
export function PhaseBars({ filled }: { filled: number }) {
  return (
    <div aria-hidden className="flex gap-[3px] max-desk:hidden">
      {BAR_COLORS.map((color, index) => (
        <i key={color} className={cn('h-[5px] w-[18px] rounded-[2px] bg-muted', index < filled && color)} />
      ))}
    </div>
  );
}
