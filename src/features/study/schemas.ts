import { z } from 'zod';

// Id que não é texto ou passa do limite vira '' e dá "não encontrado" como qualquer outro id sem texto, em vez de um
// erro de validação.
export const studyTextInput = z.strictObject({ id: z.string().max(100).catch('') });
