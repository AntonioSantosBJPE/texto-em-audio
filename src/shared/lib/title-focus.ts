// Quem chega ao Detalhe vindo de uma tela que some por inteiro (a triagem) pede o foco no título, que senão iria ao body.
// O pedido fica só na memória: no histórico, consumi-lo seria um `replace`, e o roteador carregaria a rota de novo, com
// chave nova e rolagem no topo. Assim ele também não sobrevive a recarregar nem volta com o "voltar".
let asked: string | null = null;

export const askTitleFocus = (textId: string) => {
  asked = textId;
};

export function takeTitleFocus(textId: string): boolean {
  if (asked !== textId) return false;
  asked = null;
  return true;
}
