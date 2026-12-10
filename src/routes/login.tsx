import { createFileRoute, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { LoginForm } from '@/features/auth/login-form';
import { getSessionUser } from '@/features/auth/session.server';

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: async () => {
    if (await getSessionUser()) throw redirect({ to: '/' });
  },
  component: LoginPage,
});

function LoginPage() {
  const { redirect: target } = Route.useSearch();
  return (
    <main className="grid min-h-dvh place-items-center px-[26px]">
      {/* Navegação completa: a sessão nova vale desde a primeira resposta do servidor. */}
      <LoginForm redirect={target} onSuccess={(to) => window.location.assign(to)} />
    </main>
  );
}
