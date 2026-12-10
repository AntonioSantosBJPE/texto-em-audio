import { Client } from 'pg';
import { createS3Storage } from '../src/server/storage/s3-storage';
import { E2E_DB_NAME, testDatabaseUrl, withDatabase } from './support/env';
import { expect, test } from './support/fixtures';
import { e2eStorageConfig } from './support/storage';

// Arquivo à parte, com nome que vem primeiro na ordem alfabética: os outros e2e apagam os textos da conta (resetTexts),
// e com eles vão os áudios do seed. Este confere o seed como ele nasce, antes de qualquer reset.
function storage() {
  return createS3Storage(e2eStorageConfig());
}

test('o seed enviou os áudios de exemplo ao Garage, com o tamanho registrado', async () => {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  let rows: { storage_key: string; size_bytes: number; mime_type: string }[];
  try {
    rows = (
      await client.query(
        "select storage_key, size_bytes, mime_type from audio_file where status = 'ready' and file_name like 'exemplo-%'",
      )
    ).rows;
  } finally {
    await client.end();
  }
  expect(rows.length).toBeGreaterThanOrEqual(3);
  const heads = await Promise.all(rows.map((row) => storage().head(row.storage_key)));
  expect(heads).toEqual(rows.map((row) => ({ sizeBytes: row.size_bytes, contentType: row.mime_type })));
});
