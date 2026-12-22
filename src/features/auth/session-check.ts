import { forgetUser, readConfirmedUser, rememberUser } from '@/shared/lib/confirmed-user';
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

// Uma conferência por vez: quem chama durante uma recebe a mesma promessa. Ela só resolve depois da ida ao login, para a
// leitura que voltou 401 só falhar quando a carga dela já foi substituída (sem tela de erro).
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
    forgetUser();
    await handlers.goToLogin(href);
    return;
  }
  const known = readConfirmedUser();
  if (known !== null && known.id !== user.id) {
    handlers.reload();
    return;
  }
  rememberUser(user);
}
