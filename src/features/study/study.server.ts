import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { recordListen } from '@/server/study/listen';
import { changePhase } from '@/server/study/phase-change';
import { readStudyText } from '@/server/study/study';
import { changePhaseInput, recordListenInput, studyTextInput } from './schemas';

export const getStudyText = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(studyTextInput)
  .handler(({ context, data }) => readStudyText(db, context.userId, data.id));

export const recordStudyListen = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordListenInput)
  .handler(({ context, data }) => recordListen(db, context.userId, data));

export const changeStudyPhase = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(changePhaseInput)
  .handler(({ context, data }) => changePhase(db, context.userId, data));
