import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { readSettings, saveSettings } from '@/server/settings/settings';
import { settingsPatch } from './schemas';

export const getSettings = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readSettings(db, context.userId));

export const updateSettings = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(settingsPatch)
  .handler(({ context, data }) => saveSettings(db, context.userId, data));
