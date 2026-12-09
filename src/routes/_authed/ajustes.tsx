import { createFileRoute } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import { authClient } from '@/features/auth/auth-client';
import { Button } from '@/shared/ui/button';

export const Route = createFileRoute('/_authed/ajustes')({
  component: AjustesPage,
});

// Provisório: a tela de Ajustes completa chega na 1.1; por ora só o "Sair".
async function signOut() {
  await authClient.signOut();
  window.location.assign('/login');
}

function AjustesPage() {
  return (
    <div className="grid justify-items-start gap-6">
      <h1 className="t-display">Ajustes</h1>
      <Button variant="destructive" onClick={signOut}>
        <LogOut />
        Sair
      </Button>
    </div>
  );
}
