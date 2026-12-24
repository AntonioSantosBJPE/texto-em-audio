import { Search, X } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { Kbd } from '@/shared/ui/kbd';

export function SearchField({
  value,
  inputRef,
  searching = false,
  onChange,
  onSubmit,
  onClear,
  label,
  placeholder,
  name,
  maxLength = 100,
  hint,
}: {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  searching?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  label: string;
  placeholder: string;
  name?: string;
  maxLength?: number;
  // Atalho que foca o campo, mostrado só no computador e com o campo vazio.
  hint?: string;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <search>
      <form
        onSubmit={submit}
        className="flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-muted-foreground focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring desk:h-[42px]"
      >
        <Search aria-hidden className="size-[18px] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={label}
          name={name}
          placeholder={placeholder}
          maxLength={maxLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground desk:text-[15px]"
        />
        {hint !== undefined && value === '' && <Kbd className="max-desk:hidden">{hint}</Kbd>}
        {searching && (
          <>
            <i
              aria-hidden
              className="size-[15px] shrink-0 animate-spin rounded-full border-2 border-border border-t-foreground motion-reduce:animate-none"
            />
            <span role="status" className="sr-only">
              Buscando…
            </span>
          </>
        )}
        {value !== '' && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={onClear}
            className="-mr-2 grid size-[30px] shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted max-desk:-mr-3 max-desk:size-11"
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        )}
      </form>
    </search>
  );
}
