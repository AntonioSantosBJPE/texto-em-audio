import { useHydrated } from '@tanstack/react-router';
import { useLayoutEffect, useState } from 'react';

// Os campos (pelo `name`) cujo conteúdo difere do que o servidor renderizou: o `defaultValue` é esse conteúdo.
function readTyped(): Map<string, string> {
  const typed = new Map<string, string>();
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input[name], textarea[name]',
  )) {
    if (field.value !== field.defaultValue) typed.set(field.name, field.value);
  }
  return typed;
}

// O que se digita (ou o gerenciador de senhas preenche) antes de a página hidratar só existe no DOM: entra no formulário
// ao montar, antes do primeiro redesenho, senão o campo controlado volta ao valor do servidor. A leitura começa já no
// desenho da hidratação porque o React devolve ao `<textarea>` o texto do servidor antes de qualquer efeito; a do efeito
// pega o que foi digitado entre uma coisa e outra. Numa troca de tela pelo cliente não há o que ler.
export function useTypedBeforeHydration(adopt: (name: string, value: string) => void) {
  const hydrated = useHydrated();
  const [early] = useState(() => (hydrated || typeof document === 'undefined' ? undefined : readTyped()));
  // biome-ignore lint/correctness/useExhaustiveDependencies: só ao montar
  useLayoutEffect(() => {
    if (early === undefined) return;
    for (const [name, value] of new Map([...early, ...readTyped()])) adopt(name, value);
  }, []);
}
