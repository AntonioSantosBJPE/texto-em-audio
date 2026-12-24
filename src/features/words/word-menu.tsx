import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

export type WordMenuProps = {
  name: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  className: string;
};

// Uma escolha entre poucas, num menu. Chega à parte: o menu do Base UI não cabe na primeira carga de Palavras.
export function WordMenu({ name, label, value, options, onChange, className }: WordMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={name} className={className}>
        {label}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(20rem,var(--available-height))]">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as string)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
