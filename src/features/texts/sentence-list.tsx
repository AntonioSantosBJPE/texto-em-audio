import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cutAt, editAt, mergeAt, removeAt, type SentenceChange, type SentenceItem } from './editor-model';
import { type RowActions, type RowOp, SentenceRow } from './sentence-row';

type Props = {
  sentences: SentenceItem[];
  onChange: (sentences: SentenceItem[]) => void;
  // Onde o foco vai quando a lista fica vazia.
  emptyFocusId: string;
  // A edição de frase mora no formulário: sobrevive a trocar de passo e o Salvar a inclui. `draftKey` é a frase dela.
  draftKey: string | null;
  draftText: () => string | undefined;
  onStartEdit: (key: string, text: string) => void;
  onDraft: (text: string) => void;
  onApplyDraft: () => void;
  onDiscardDraft: () => void;
};

// A lista guarda só o que é dela: qual frase está aberta (fora a em edição) e para onde o foco vai. As linhas são memoizadas e
// recebem ações de identidade fixa: digitar em outro campo ou abrir uma frase redesenha no máximo duas linhas.
export const SentenceList = memo(function SentenceList(props: Props) {
  const { sentences, onChange, emptyFocusId, draftKey } = props;
  const [open, setOpen] = useState<{ key: string; op: Exclude<RowOp, 'edit'> } | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const root = useRef<HTMLOListElement>(null);
  const latest = useRef(sentences);
  latest.current = sentences;
  const latestDraftKey = useRef(draftKey);
  latestDraftKey.current = draftKey;
  // Só a edição que a pessoa acabou de abrir puxa o foco; a que volta junto com o passo, não.
  const focusEditor = useRef<string | null>(null);
  const draftText = useStableCallback(props.draftText);
  const startEdit = useStableCallback(props.onStartEdit);
  const draft = useStableCallback(props.onDraft);
  const applyDraft = useStableCallback(props.onApplyDraft);
  const discardDraft = useStableCallback(props.onDiscardDraft);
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
      toggle: (key) => {
        // Clicar numa frase (a mesma ou outra) aplica a que estava em edição.
        const editing = latestDraftKey.current;
        applyDraft();
        if (editing === key) setOpen(null);
        else setOpen((current) => (current?.key === key ? null : { key, op: 'menu' }));
      },
      setOp: (key, op) => {
        if (op !== 'edit') {
          setOpen({ key, op });
          return;
        }
        focusEditor.current = key;
        startEdit(key, latest.current[indexOf(key)]?.original ?? '');
        setOpen(null);
      },
      close: (key) => {
        if (latestDraftKey.current === key) discardDraft();
        setOpen(null);
        setFocusKey(key);
      },
      takeFocus: (key) => {
        if (focusEditor.current !== key) return false;
        focusEditor.current = null;
        return true;
      },
      draftText,
      draft,
      merge: (key) => commit(mergeAt(latest.current, indexOf(key))),
      cut: (key, afterWord) => commit(cutAt(latest.current, indexOf(key), afterWord)),
      apply: (key, text) => {
        discardDraft();
        commit(editAt(latest.current, indexOf(key), text));
      },
      remove: (key) => commit(removeAt(latest.current, indexOf(key))),
    };
  }, [change, emptyFocus, draftText, startEdit, draft, applyDraft, discardDraft]);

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
          op={draftKey === item.key ? 'edit' : open?.key === item.key ? open.op : null}
          actions={actions}
        />
      ))}
    </ol>
  );
});
