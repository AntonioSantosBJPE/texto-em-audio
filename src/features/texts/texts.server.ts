import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import {
  listTexts,
  readNewTextData,
  readTextForEdit,
  saveText as saveTextRecord,
  searchTexts as searchTextRecords,
} from '@/server/texts/texts';
import { saveTextInput, searchTextsInput, textIdInput } from './schemas';

export const getTexts = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => listTexts(db, context.userId));

export const getNewTextData = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readNewTextData(db, context.userId));

export const getText = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(textIdInput)
  .handler(({ context, data }) => readTextForEdit(db, context.userId, data.id));

export const saveText = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(saveTextInput)
  .handler(({ context, data }) => saveTextRecord(db, context.userId, data));

export const searchTexts = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(searchTextsInput)
  .handler(({ context, data }) => searchTextRecords(db, context.userId, data.term));
