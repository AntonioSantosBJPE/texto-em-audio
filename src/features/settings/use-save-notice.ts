import { useCallback, useEffect, useRef, useState } from 'react';

export const SAVED_NOTICE_MS = 3000;

// Aviso de "salvo": aparece sob demanda e some sozinho em 3 s; nada ao abrir a tela.
export function useSaveNotice() {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(false);
  }, []);
  const show = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), SAVED_NOTICE_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { visible, show, hide };
}
