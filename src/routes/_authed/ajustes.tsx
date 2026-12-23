import { createFileRoute } from '@tanstack/react-router';
import { authClient } from '@/features/auth/auth-client';
import { waitForLeavingSaves } from '@/features/settings/pending-saves';
import { settingsQueryOptions } from '@/features/settings/queries';
import { SettingsPage } from '@/features/settings/settings-page';
import { getPlayer } from '@/shared/audio/player';

export const Route = createFileRoute('/_authed/ajustes')({
  // Quem volta logo depois de mudar um ajuste espera o envio que saiu com a tela.
  loader: async ({ context }) => {
    await waitForLeavingSaves();
    await context.queryClient.ensureQueryData(settingsQueryOptions());
  },
  // Sem isso o roteador reaproveita o match antigo ao voltar e mostra a tela na hora (o loader roda depois, em
  // segundo plano): com um envio em curso, a pessoa veria o valor anterior. Com gcTime 0 a volta espera o loader.
  gcTime: 0,
  component: AjustesPage,
});

async function signOut() {
  const { error } = await authClient.signOut();
  // O cliente devolve a falha em vez de lançar: sem a saída valer, a pessoa segue logada e o áudio e o guardado ficam.
  if (!error) getPlayer()?.signOut();
  window.location.assign('/login');
}

function AjustesPage() {
  const { user, theme } = Route.useRouteContext();
  // Só é nulo com a sessão por conferir, e aí a casca mostra a falha no lugar desta tela.
  if (user === null) return null;
  return <SettingsPage email={user.email} initialTheme={theme} onSignOut={signOut} />;
}
