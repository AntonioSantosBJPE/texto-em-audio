import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { receiveWordOp } from '@/server/words/apply';
import { readWordDetail, readWordSentences } from '@/server/words/detail';
import { readDictionary, readTextWords } from '@/server/words/read';
import { readTriage } from '@/server/words/triage';
import { readVocabularyByText } from '@/server/words/vocabulary';
import { dictionaryInput, receivedWordOp, textWordsInput, wordDetailInput, wordSentencesInput } from './schemas';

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
  .validator(receivedWordOp)
  .handler(({ context, data }) => receiveWordOp(db, context.userId, data));

export const getWordDetail = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(wordDetailInput)
  .handler(({ context, data }) => readWordDetail(db, context.userId, data.language, data.term));

export const getWordSentences = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(wordSentencesInput)
  .handler(({ context, data }) => readWordSentences(db, context.userId, data.language, data.term, data.page));

export const getTriage = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(textWordsInput)
  .handler(({ context, data }) => readTriage(db, context.userId, data.textId));

export const getVocabularyByText = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readVocabularyByText(db, context.userId));
