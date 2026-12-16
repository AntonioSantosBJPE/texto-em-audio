import type { PlayableText } from '@/domain/playlist';
import { PHASE_INFO } from '@/shared/lib/phases';
import { Badge } from '@/shared/ui/badge';
import { Checkbox } from '@/shared/ui/checkbox';
import { numberLabel } from './labels';

// "Escolher textos": todos os textos tocáveis com uma caixa cada. O número é a identidade (estável na conta, curto na URL).
export function TextChooser({
  texts,
  chosen,
  onToggle,
}: {
  texts: readonly PlayableText[];
  chosen: readonly number[];
  onToggle: (number: number, on: boolean) => void;
}) {
  return (
    <ul className="m-0 mt-3 grid list-none gap-1 rounded-[14px] border border-border bg-card p-1.5 shadow-card">
      {texts.map((text) => (
        <li key={text.textId}>
          <label
            htmlFor={`ouvir-texto-${text.number}`}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 hover:bg-muted desk:min-h-0"
          >
            <Checkbox
              id={`ouvir-texto-${text.number}`}
              checked={chosen.includes(text.number)}
              onCheckedChange={(on) => onToggle(text.number, on)}
            />
            <span className="w-8 font-mono text-xs font-semibold text-muted-foreground">
              {numberLabel(text.number)}
            </span>
            <span className="min-w-0 flex-1 truncate font-read text-[15px] font-medium">{text.title}</span>
            <Badge variant={PHASE_INFO[text.phase].variant} className="py-0.5 pr-[7px] pl-1.5 text-[10.5px]">
              {PHASE_INFO[text.phase].label}
            </Badge>
          </label>
        </li>
      ))}
    </ul>
  );
}
