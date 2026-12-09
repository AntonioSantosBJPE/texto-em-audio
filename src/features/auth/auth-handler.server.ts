import { auth } from '@/server/auth/auth';

export const handleAuthRequest = (request: Request) => auth.handler(request);
