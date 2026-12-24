import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';

export const SEARCH_DELAY_MS = 300;

type Options = {
  // O termo que a URL mostra agora.
  term: string;
  // Só nas telas da própria busca o timer pode navegar.
  isOwnPath: (pathname: string) => boolean;
  read: (search: Record<string, unknown>) => string;
  write: (term: string) => void;
};

// Um campo de busca cujo texto mora na URL (arquitetura §4): o campo é estado local que chega à URL 300 ms depois da
// última tecla. Quem muda a URL por fora (menu, voltar e avançar) manda no campo, e nenhum timer pendente escreve por
// cima.
export function useUrlField({ term, isOwnPath, read, write }: Options) {
  const router = useRouter();
  const [text, setText] = useState(term);
  const textRef = useRef(term);
  // O termo que a URL tem (ou está prestes a ter) por obra desta tela.
  const applied = useRef(term);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const latest = useRef({ isOwnPath, read, write });
  latest.current = { isOwnPath, read, write };

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const apply = useCallback((value: string) => {
    applied.current = value;
    latest.current.write(value);
  }, []);

  const setField = useCallback((value: string) => {
    textRef.current = value;
    setText(value);
  }, []);

  const type = useCallback(
    (value: string) => {
      setField(value);
      cancel();
      timer.current = setTimeout(() => {
        timer.current = undefined;
        if (!latest.current.isOwnPath(router.state.location.pathname)) return;
        apply(textRef.current);
      }, SEARCH_DELAY_MS);
    },
    [apply, cancel, router, setField],
  );

  // Aplica na hora (Enter, limpar, mudar filtro, abrir um item): o que está digitado vai junto.
  const commit = useCallback(
    (value: string = textRef.current) => {
      cancel();
      setField(value);
      apply(value);
    },
    [apply, cancel, setField],
  );

  // Antes de abrir um item: a entrada do histórico é escrita já. Sem isto, a navegação seguinte junta as duas num
  // `pushState` só e "voltar" traz a busca vazia.
  const flush = useCallback(() => {
    if (timer.current === undefined) return;
    commit();
    router.history.flush();
  }, [commit, router]);

  // Quem escreve outra coisa na URL leva o que está no campo: o timer pendente sai e o termo passa a ser o aplicado.
  const take = useCallback(
    (value: string = textRef.current) => {
      cancel();
      setField(value);
      applied.current = value;
      return value;
    },
    [cancel, setField],
  );

  useEffect(() => {
    const unsubscribe = router.subscribe('onBeforeNavigate', (event) => {
      const to = event.toLocation;
      if (!latest.current.isOwnPath(to.pathname)) {
        // Saiu da tela: o timer não pode mais navegar.
        cancel();
        return;
      }
      const next = latest.current.read(to.search as Record<string, unknown>);
      // Nossa própria navegação (ou uma que não muda o campo): nada a fazer.
      if (next === applied.current && timer.current === undefined) return;
      cancel();
      applied.current = next;
      setField(next);
    });
    return () => {
      unsubscribe();
      cancel();
    };
  }, [router, cancel, setField]);

  // Rede de segurança: a URL ganhou um termo que não veio de nós e não há digitação pendente.
  useEffect(() => {
    if (term === applied.current || timer.current !== undefined) return;
    applied.current = term;
    setField(term);
  }, [term, setField]);

  return { text, inputRef, type, commit, flush, take };
}
