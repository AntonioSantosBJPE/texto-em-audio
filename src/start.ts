import { createStart } from '@tanstack/react-start';
import { browserHeaders, csrf } from '@/features/security/request-middleware.server';

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, browserHeaders],
}));
