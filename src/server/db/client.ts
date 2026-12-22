import { drizzle } from 'drizzle-orm/node-postgres';
import { env } from '../env';
import { createPool } from './pool';
import * as schema from './schema';

export const pool = createPool(env.DATABASE_URL);
export const db = drizzle(pool, { schema, casing: 'snake_case' });
export type Db = typeof db;
