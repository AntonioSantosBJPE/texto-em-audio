import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { recordWordOp } from '@/server/words/apply';
import { readDictionary, readTextWords } from '@/server/words/read';
import { readTriage } from '@/server/words/triage';
import { applyWordOpInput, dictionaryInput, textWordsInput } from './schemas';

export const getTextWords = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(textWordsInput)
  .handler(({ context, data }) => readTextWords(db, context.userId, data.textId));

export const getDictionary = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(dictionaryInput)
  .handler(({ context, data }) => readDictionary(db, context.userId, data.language));

export const applyWordOp = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(applyWordOpInput)
  .handler(({ context, data }) => recordWordOp(db, context.userId, data));

export const getTriage = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(textWordsInput)
  .handler(({ context, data }) => readTriage(db, context.userId, data.textId));
