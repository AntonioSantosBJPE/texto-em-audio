import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Só os testes de banco usam; produção não precisa dela.
  TEST_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  // Só o `pnpm db:seed` usa (fora de produção); o app não precisa delas.
  SEED_USER_EMAIL: z.email().optional(),
  SEED_USER_PASSWORD: z.string().min(12).optional(),
});

export const envNames = Object.keys(schema.shape);

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `  - ${name}: ${source[name] === undefined ? 'faltando' : 'inválida'}`;
  });
  // Nunca ecoa o valor: pode ser senha ou chave.
  throw new Error(`Variáveis de ambiente inválidas (veja .env.example):\n${lines.join('\n')}`);
}
