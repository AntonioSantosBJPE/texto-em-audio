import { createFileRoute } from '@tanstack/react-router';
import { authClient } from '@/features/auth/auth-client';
import { waitForLeavingSaves } from '@/features/settings/pending-saves';
import { settingsQueryOptions } from '@/features/settings/queries';
import { SettingsPage } from '@/features/settings/settings-page';

export const Route = createFileRoute('/_authed/ajustes')({
  // Quem volta logo depois de mudar um ajuste espera o envio que saiu com a tela.
  loader: async ({ context }) => {
    await waitForLeavingSaves();
    await context.queryClient.ensureQueryData(settingsQueryOptions());
  },
  component: AjustesPage,
});

async function signOut() {
  await authClient.signOut();
  window.location.assign('/login');
}

function AjustesPage() {
  const { user, theme } = Route.useRouteContext();
  return <SettingsPage email={user.email} initialTheme={theme} onSignOut={signOut} />;
}
