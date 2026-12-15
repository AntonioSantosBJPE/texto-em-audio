import { useEffect, useInsertionEffect, useRef } from 'react';
import { keysBlocked, swallowSpaceRelease } from './keys-blocked';

type Options = {
  // Outros elementos que também barram as teclas, além dos diálogos (o Praticar passa a lista de velocidade).
  extraBlockSelector?: string;
};

// `'Space'` casa por `event.code`; as demais teclas, por `event.key` em minúsculas (`'arrowleft'`, `'r'`, `'+'`).
const keyName = (event: KeyboardEvent) => (event.code === 'Space' ? 'Space' : event.key.toLowerCase());

// O teclado das telas de foco: um disparo por pressão, o soltar do Espaço engolido (o botão focado não é acionado por
// ele) e nada com Ctrl/Alt/Meta, em campo de texto ou com diálogo aberto. As ações são lidas na hora do toque, então os
// ouvintes só se religam quando muda o conjunto de teclas.
export function useFocusKeys(bindings: Record<string, () => void>, options: Options = {}) {
  const latest = useRef(bindings);
  useInsertionEffect(() => {
    latest.current = bindings;
  });
  const { extraBlockSelector } = options;
  const names = Object.keys(bindings).sort().join('\n');

  useEffect(() => {
    const bound = new Set(names.split('\n'));
    const down = (event: KeyboardEvent) => {
      if (keysBlocked(event, extraBlockSelector)) return;
      const name = keyName(event);
      const act = bound.has(name) ? latest.current[name] : undefined;
      if (act === undefined) return;
      // Sem isto o Espaço também clicaria no botão que tem o foco.
      event.preventDefault();
      // Segurar a tecla repete o evento: conta uma vez só.
      if (!event.repeat) act();
    };
    const up = (event: KeyboardEvent) => {
      if (bound.has('Space')) swallowSpaceRelease(event, extraBlockSelector);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [names, extraBlockSelector]);
}
