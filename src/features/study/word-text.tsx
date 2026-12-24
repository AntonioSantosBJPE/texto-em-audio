import { memo, type ReactNode } from 'react';
import type { ExtractedWord } from '@/domain/words/extract';
import { cn } from '@/shared/lib/utils';
import { WORD_MARK } from '@/shared/lib/word-colors';
import { statusOfMark } from './reading-words';

const WORD =
  'cursor-pointer box-decoration-clone focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:outline-2 aria-expanded:outline-solid aria-expanded:outline-offset-2 aria-expanded:outline-ring';

export type WordTextProps = {
  text: string;
  tokens: readonly ExtractedWord[];
  // De `marksOf`: uma letra por token.
  marks: string;
  // Só as palavras da frase atual recebem Tab (D22).
  tabbable: boolean;
  // Posição da palavra com o quadro aberto.
  openAt: number | null;
};

// A frase com cada palavra marcada. Memoizada: tocar o áudio não redesenha as palavras (C-11).
export const WordText = memo(function WordText({ text, tokens, marks, tabbable, openAt }: WordTextProps) {
  const parts: ReactNode[] = [];
  let from = 0;
  tokens.forEach((token, index) => {
    const status = statusOfMark(marks[index]);
    if (status === undefined) return;
    parts.push(
      text.slice(from, token.start),
      // Um <button> não quebra a linha no meio da frase como o texto quebra; o clique e o Enter são do contêiner.
      // biome-ignore lint/a11y/useSemanticElements: idem
      <span
        key={token.start}
        role="button"
        tabIndex={tabbable ? 0 : -1}
        aria-expanded={openAt === token.start ? true : undefined}
        data-word={token.term}
        data-at={token.start}
        className={cn(WORD, WORD_MARK[status])}
      >
        {token.surface}
      </span>,
    );
    from = token.end;
  });
  parts.push(text.slice(from));
  return <>{parts}</>;
});

export type WordPick = { sentence: number; at: number; term: string; element: HTMLElement };

// A palavra sob o clique ou o Enter, se houver: a frase dela vem do `data-line` em volta.
export function pickedWord(target: EventTarget | null): WordPick | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest<HTMLElement>('[data-word]');
  const line = element?.closest<HTMLElement>('[data-line]');
  if (!element || !line) return null;
  return {
    sentence: Number(line.dataset.line),
    at: Number(element.dataset.at),
    term: element.dataset.word as string,
    element,
  };
}
