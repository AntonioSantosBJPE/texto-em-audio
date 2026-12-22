// O usuário já conferido nesta aba. O roteador não devolve ao `beforeLoad` da casca o que ele mesmo retornou na vez anterior, e
// no primeiro carregamento o usuário chega do servidor (a casca grava aqui ao montar). Só o navegador lê e grava: no servidor
// um valor de módulo vazaria entre requisições. Sair da casca (login) e voltar entra de novo e confere de novo.
type ConfirmedUser = { id: string; email: string; name: string };

let confirmed: ConfirmedUser | null = null;
const inBrowser = () => typeof document !== 'undefined';

export function rememberUser(user: ConfirmedUser): void {
  if (inBrowser()) confirmed = user;
}

export function readConfirmedUser(): ConfirmedUser | null {
  return inBrowser() ? confirmed : null;
}

export function forgetUser(): void {
  confirmed = null;
}
