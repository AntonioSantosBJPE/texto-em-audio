import { createServerFn } from '@tanstack/react-start';
import { confirmUpload, readTextAudios, startUpload } from '@/server/audio/audio';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { storage } from '@/server/storage';
import { confirmAudioUploadInput, startAudioUploadInput, textAudiosInput } from './schemas';

export const startAudioUpload = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(startAudioUploadInput)
  .handler(({ context, data }) => startUpload(db, storage, context.userId, data));

export const confirmAudioUpload = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(confirmAudioUploadInput)
  .handler(({ context, data }) => confirmUpload(db, storage, context.userId, data));

export const getTextAudios = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(textAudiosInput)
  .handler(({ context, data }) => readTextAudios(db, context.userId, data.textId));
