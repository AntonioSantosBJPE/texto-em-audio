import { forgetUser, readConfirmedUser, rememberUser } from '@/shared/lib/confirmed-user';
import { nextLeaveRefused } from '@/shared/lib/leave-refused';
import { getSessionUser } from './session.server';

type SessionHandlers = {
  currentHref: () => string;
  goToLogin: (redirect: string) => Promise<void>;
  // Outra conta: a tela se refaz do zero.
  reload: () => void;
  onExpired: () => void;
};

let handlers: SessionHandlers | null = null;
let running: Promise<void> | null = null;

export function configureSessionCheck(next: SessionHandlers): void {
  handlers = next;
}

// Uma conferência por vez: quem chama durante uma recebe a mesma promessa. Ela só resolve quando a ida ao login se conclui
// (a leitura que voltou 401 só falha depois de a carga dela ter sido substituída, sem tela de erro) ou é recusada por quem
// preferiu ficar na tela: nenhuma leitura fica pendurada.
export function confirmSession(): Promise<void> {
  running ??= check().finally(() => {
    running = null;
  });
  return running;
}

async function check(): Promise<void> {
  if (handlers === null) return;
  let user: Awaited<ReturnType<typeof getSessionUser>>;
  try {
    user = await getSessionUser();
  } catch {
    // Rede ou servidor: não se sabe. A tela fica e a próxima troca confere de novo.
    return;
  }
  if (user === null) {
    // O destino é a tela de agora, não a de quando o pedido saiu.
    const href = handlers.currentHref();
    if (href.split('?')[0] === '/login') return;
    handlers.onExpired();
    await Promise.race([handlers.goToLogin(href), nextLeaveRefused()]);
    // Só quem chegou ao login deixa de estar confirmado. Quem ficou segue trocando de tela sem esperar, e a ida ao login
    // continua passando pelo aviso de saída, nunca por um redirecionamento do `beforeLoad` por cima dele.
    if (handlers.currentHref().split('?')[0] === '/login') forgetUser();
    return;
  }
  const known = readConfirmedUser();
  if (known !== null && known.id !== user.id) {
    handlers.reload();
    return;
  }
  rememberUser(user);
}
