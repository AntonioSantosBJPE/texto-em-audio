import { AppShell } from '@/shared/components/app-shell/app-shell';
import { AppError, RouteError } from '@/shared/components/load-failure';
import { readConfirmedUser } from '@/shared/lib/confirmed-user';
import { readCollapsed } from '@/shared/lib/sidebar-state';

// Erro da rota `_authed`. Sem usuário confirmado nesta aba, é a conferência da sessão que falhou (rede ou servidor; sem
// sessão vai ao login): a falha fica numa casca sem conta, e nenhuma tela é carregada. Módulo à parte para a casca não ir no
// JavaScript do login. Com usuário confirmado, quem falhou foi a própria casca, e desenhá-la de novo falharia outra vez.
export function AuthedError() {
  if (readConfirmedUser() !== null) return <AppError />;
  return (
    <AppShell initialCollapsed={readCollapsed()}>
      {/* A margem é para as telas de foco, onde a casca não dá nenhuma. */}
      <div className="mx-auto max-w-xl px-4 py-10">
        <RouteError />
      </div>
    </AppShell>
  );
}
