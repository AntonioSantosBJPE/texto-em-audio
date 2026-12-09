import { parseEnv } from './env-schema';

// Valida na primeira importação: ambiente inválido derruba o processo.
export const env = parseEnv(process.env);
