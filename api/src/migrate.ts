import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

export async function migrate(db: pg.PoolClient | pg.Client) {
  const directory = new URL('../../migrations/', import.meta.url);
  await db.query('BEGIN');
  try {
    await db.query('SELECT pg_advisory_xact_lock(623924011)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, digest text NOT NULL)');
    for (const name of (await readdir(directory)).filter(name => /^\d+-[\w-]+\.sql$/.test(name)).sort()) {
      const sql = await readFile(new URL(name,directory), 'utf8');
      const digest = createHash('sha256').update(sql).digest('hex');
      const { rows } = await db.query('SELECT digest FROM schema_migration WHERE name=$1',[name]);
      if (rows.length) {
        if (rows[0].digest !== digest) throw new Error('Applied migration changed: '+name);
      } else {
        await db.query(sql);
        await db.query('INSERT INTO schema_migration(name,digest) VALUES ($1,$2)',[name,digest]);
      }
    }
    await db.query('COMMIT');
  } catch(error) {
    await db.query('ROLLBACK');
    throw error;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.MIGRATION_DATABASE_URL) throw new Error('MIGRATION_DATABASE_URL required');
  const db = new pg.Client({connectionString: process.env.MIGRATION_DATABASE_URL});
  await db.connect();
  try { await migrate(db); } finally { await db.end(); }
}
