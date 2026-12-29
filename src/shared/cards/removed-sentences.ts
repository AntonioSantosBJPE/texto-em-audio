// Frases que deixaram os cards, ou o texto, enquanto a sessão esperava (spec 4.5, D9): ao voltar, os cards delas saem.
// Só memória: recarregar começa uma sessão nova.
let removed = new Set<string>();

export function rememberRemovedSentence(sentenceId: string): void {
  removed.add(sentenceId);
}

// Entrega o que há e esvazia. Quem guarda uma sessão chama antes, para descartar o que é velho.
export function takeRemovedSentences(): ReadonlySet<string> {
  const taken = removed;
  removed = new Set();
  return taken;
}
