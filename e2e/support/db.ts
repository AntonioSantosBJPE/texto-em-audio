import { Client } from 'pg';
import { E2E_DB_NAME, E2E_USER, testDatabaseUrl, withDatabase } from './env';

// Devolve os ajustes da conta do e2e ao estado de conta nova, para um teste não mexer nos outros.
export async function resetSettings() {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    await client.query(`delete from daily_goal_change where user_id = ${owner}`);
    await client.query(`delete from user_settings where user_id = ${owner}`);
  } finally {
    await client.end();
  }
}

// Apaga os textos e as tags da conta do e2e (variantes, frases e ligações saem em cascata).
export async function resetTexts() {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    await client.query(`delete from text where user_id = ${owner}`);
    await client.query(`delete from tag where user_id = ${owner}`);
  } finally {
    await client.end();
  }
}

export async function countTexts(): Promise<number> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    const owner = `(select id from "user" where email = '${E2E_USER.email}')`;
    const result = await client.query(`select count(*)::int as total from text where user_id = ${owner}`);
    return result.rows[0].total;
  } finally {
    await client.end();
  }
}
