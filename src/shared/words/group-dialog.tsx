import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, type RefObject, useState } from 'react';
import type { Language } from '@/domain/settings';
import { TERM_MAX, TERM_TOO_LONG } from '@/domain/words/extract';
import type { Word, WordSource } from '@/domain/words/ops';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SectionLabel } from '@/shared/components/section-label';
import { statusName } from '@/shared/lib/word-colors';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { type GroupChoice, groupOptions } from './group-options';
import { dictionaryQueryOptions } from './queries';
import { useLiveWords, useWordActions } from './use-words';

export type GroupDialogProps = {
  term: string;
  language: Language;
  // A base que o app sugere (D18): vem primeiro, sem digitar.
  suggestion: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: WordSource;
  finalFocus?: RefObject<HTMLElement | null> | undefined;
  // Avisa quem abriu, depois de a escolha entrar na fila (a triagem avança).
  onGrouped?: ((baseTerm: string) => void) | undefined;
};

const EMPTY: readonly Word[] = [];

function Option({ name, detail, onClick }: { name: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-1.5 flex min-h-12 w-full cursor-pointer items-center justify-between gap-2.5 rounded-[10px] border border-border bg-card px-3 py-1.5 text-left font-read text-[17px] font-medium hover:bg-muted"
    >
      <span className="min-w-0 break-words">{name}</span>
      <small className="font-sans text-xs text-muted-foreground">{detail}</small>
    </button>
  );
}

function choiceDetail({ word, forms }: GroupChoice): string {
  const status = statusName(word.status);
  return forms === 0 ? status : `${status} · ${forms} ${forms === 1 ? 'forma' : 'formas'}`;
}

function Body({
  term,
  language,
  suggestion,
  onOpenChange,
  source,
  onGrouped,
}: Omit<GroupDialogProps, 'open' | 'finalFocus'>) {
  const [query, setQuery] = useState('');
  const dictionary = useQuery(dictionaryQueryOptions(language));
  const words = useLiveWords({
    mark: dictionary.data?.mark ?? 0,
    language,
    words: dictionary.data?.words ?? EMPTY,
  });
  const actions = useWordActions(language, source);
  const word = words.find((item) => item.term === term);
  const baseTerm = word?.baseTerm ?? null;
  const options = groupOptions(words, term, query, suggestion, language);

  function group(base: string) {
    actions.group(term, base, words.find((item) => item.term === base)?.status);
    onGrouped?.(base);
    onOpenChange(false);
  }
  // Enter no campo escolhe a primeira opção oferecida.
  function submit(event: FormEvent) {
    event.preventDefault();
    const first = options.choices[0]?.word.term ?? options.create;
    if (first !== null) group(first);
  }

  let list: ReactNode;
  if (dictionary.data === undefined) {
    list = dictionary.isError ? (
      <RetryNotice role="alert" className="mt-3 mb-0">
        <span>Não foi possível carregar o dicionário.</span>
        <RetryButton onClick={() => void dictionary.refetch()} />
      </RetryNotice>
    ) : (
      <p role="status" className="mt-3 text-sm text-muted-foreground">
        Carregando…
      </p>
    );
  } else {
    list = (
      <>
        {options.choices.length > 0 && (
          <>
            <SectionLabel className="mt-3">Sugestões</SectionLabel>
            {options.choices.map((choice) => (
              <Option
                key={choice.word.term}
                name={choice.word.term}
                detail={choiceDetail(choice)}
                onClick={() => group(choice.word.term)}
              />
            ))}
          </>
        )}
        {options.create !== null && (
          <>
            <SectionLabel className="mt-3">Não está no dicionário</SectionLabel>
            <Option
              name={`Criar “${options.create}”`}
              detail={`com o status de “${term}”`}
              onClick={() => group(options.create ?? '')}
            />
          </>
        )}
      </>
    );
  }

  const search = (
    <form onSubmit={submit}>
      <Input
        aria-label="Buscar ou digitar a palavra base"
        placeholder="Buscar ou digitar a palavra base"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="max-desk:min-h-11"
      />
      {query.trim().normalize('NFC').length > TERM_MAX && (
        <p role="alert" className="mt-2 text-[13px] text-destructive">
          {TERM_TOO_LONG}
        </p>
      )}
    </form>
  );

  return (
    <>
      {baseTerm === null ? (
        <>
          <DialogTitle>Agrupar “{term}” com…</DialogTitle>
          {search}
          {list}
          <p className="mt-2 text-[13px] text-muted-foreground">A forma passa a ter o status da base.</p>
        </>
      ) : (
        <>
          <DialogTitle>
            “{term}” é forma de “{baseTerm}”
          </DialogTitle>
          <DialogDescription>
            Separada, “{term}” volta a contar sozinha, com o status de “{baseTerm}”.
          </DialogDescription>
          <Button
            type="button"
            variant="outline"
            className="max-desk:h-11"
            onClick={() => {
              actions.ungroup(term);
              onOpenChange(false);
            }}
          >
            Separar
          </Button>
          <SectionLabel className="mt-3">Trocar de base</SectionLabel>
          {search}
          {list}
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" className="max-desk:h-11" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
      </DialogFooter>
    </>
  );
}

// "Agrupar com…" (spec 2.2, D9 a D11): o mesmo diálogo na triagem, na leitura e em Palavras. Escolhe pela fila, então a
// tela muda na hora. Quem usa o carrega sob demanda (`useLazyModule`).
export function GroupDialog({ open, onOpenChange, finalFocus, ...props }: GroupDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogContent finalFocus={finalFocus}>
        <Body {...props} onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  );
}
