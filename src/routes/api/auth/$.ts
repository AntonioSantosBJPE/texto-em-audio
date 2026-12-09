import { createFileRoute } from '@tanstack/react-router';
import { handleAuthRequest } from '@/features/auth/auth-handler.server';

// Better Auth atende tudo em /api/auth/* (login, sair, sessão).
export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthRequest(request),
      POST: ({ request }) => handleAuthRequest(request),
    },
  },
});
