import { z } from 'zod';

// Sem entrada: o servidor lê tudo da sessão.
export const playableTextsInput = z.strictObject({});
