import { createAuthClient } from 'better-auth/react';

// Sem baseURL: o cliente usa a origem da página, onde fica /api/auth.
export const authClient = createAuthClient();
