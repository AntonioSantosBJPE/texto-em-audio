import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { storage } from '@/server/storage';
import {
  archiveText as archiveTextRecord,
  deleteText as deleteTextRecord,
  listTexts,
  readNewTextData,
  readTextForEdit,
  saveText as saveTextRecord,
  searchTexts as searchTextRecords,
  unarchiveText as unarchiveTextRecord,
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
  .handler(({ context, data }) => saveTextRecord(db, context.userId, data, storage));

export const searchTexts = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(searchTextsInput)
  .handler(({ context, data }) => searchTextRecords(db, context.userId, data.term));

export const archiveText = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(textIdInput)
  .handler(({ context, data }) => archiveTextRecord(db, context.userId, data.id));

export const unarchiveText = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(textIdInput)
  .handler(({ context, data }) => unarchiveTextRecord(db, context.userId, data.id));

export const deleteText = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(textIdInput)
  .handler(({ context, data }) => deleteTextRecord(db, context.userId, data.id, storage));
