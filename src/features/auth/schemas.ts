import { z } from 'zod';

// O mesmo esquema serve ao formulário; o servidor revalida o corpo no Better Auth.
export const loginInput = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});
export type LoginInput = z.infer<typeof loginInput>;
