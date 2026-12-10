import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cutAt, editAt, mergeAt, removeAt, type SentenceChange, type SentenceItem } from './editor-model';
import { type RowActions, type RowOp, SentenceRow } from './sentence-row';

type Props = {
  sentences: SentenceItem[];
  onChange: (sentences: SentenceItem[]) => void;
  // Onde o foco vai quando a lista fica vazia.
  emptyFocusId: string;
};

// A lista guarda só o que é dela: qual frase está aberta e para onde o foco vai. As linhas são memoizadas e
// recebem ações de identidade fixa: digitar em outro campo ou abrir uma frase redesenha no máximo duas linhas.
export const SentenceList = memo(function SentenceList({ sentences, onChange, emptyFocusId }: Props) {
  const [open, setOpen] = useState<{ key: string; op: RowOp } | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const root = useRef<HTMLOListElement>(null);
  const latest = useRef(sentences);
  latest.current = sentences;
  const change = useStableCallback(onChange);
  const emptyFocus = useStableCallback(() => document.getElementById(emptyFocusId)?.focus());

  const actions = useMemo<RowActions>(() => {
    const indexOf = (key: string) => latest.current.findIndex((item) => item.key === key);
    // Depois de qualquer ação a frase fecha e o foco vai para a frase que resulta dela.
    const commit = (result: SentenceChange) => {
      change(result.sentences);
      setOpen(null);
      if (result.focusKey === undefined) emptyFocus();
      else setFocusKey(result.focusKey);
    };
    return {
      toggle: (key) => setOpen((current) => (current?.key === key ? null : { key, op: 'menu' })),
      setOp: (key, op) => setOpen({ key, op }),
      close: (key) => {
        setOpen(null);
        setFocusKey(key);
      },
      merge: (key) => commit(mergeAt(latest.current, indexOf(key))),
      cut: (key, afterWord) => commit(cutAt(latest.current, indexOf(key), afterWord)),
      apply: (key, text) => commit(editAt(latest.current, indexOf(key), text)),
      remove: (key) => commit(removeAt(latest.current, indexOf(key))),
    };
  }, [change, emptyFocus]);

  useEffect(() => {
    if (focusKey === null) return;
    const line = root.current?.querySelector<HTMLElement>(`[data-line="${focusKey}"]`);
    if (line === null || line === undefined) return;
    line.focus();
    setFocusKey(null);
  }, [focusKey]);

  // Setas sobem e descem entre as frases.
  function moveFocus(event: React.KeyboardEvent<HTMLOListElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.hasAttribute('data-line')) return;
    const lines = [...(root.current?.querySelectorAll<HTMLElement>('[data-line]') ?? [])];
    const next = lines[lines.indexOf(target) + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next === undefined) return;
    event.preventDefault();
    next.focus();
  }

  return (
    <ol
      ref={root}
      onKeyDown={moveFocus}
      className="overflow-hidden rounded-xl border border-border bg-card"
      aria-label="Frases"
    >
      {sentences.map((item, index) => (
        <SentenceRow
          key={item.key}
          item={item}
          index={index}
          paragraphBreak={item.endsParagraph && index < sentences.length - 1}
          op={open?.key === item.key ? open.op : null}
          actions={actions}
        />
      ))}
    </ol>
  );
});
