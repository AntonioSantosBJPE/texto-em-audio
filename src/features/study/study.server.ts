import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { readStudyText } from '@/server/study/study';
import { studyTextInput } from './schemas';

export const getStudyText = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(studyTextInput)
  .handler(({ context, data }) => readStudyText(db, context.userId, data.id));
