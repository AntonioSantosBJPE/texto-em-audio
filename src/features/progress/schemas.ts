import { z } from 'zod';

// Tag que não existe volta ao Geral no servidor; o limite só barra entrada absurda.
export const progressInput = z.strictObject({ tag: z.string().max(2000).optional() });
