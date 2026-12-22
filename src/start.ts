import { createStart } from '@tanstack/react-start';
import { serverFnGuard } from '@/features/security/function-middleware.server';
import { browserHeaders, csrf } from '@/features/security/request-middleware.server';

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, browserHeaders],
  functionMiddleware: [serverFnGuard],
}));
