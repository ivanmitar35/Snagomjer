import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';

import type { Database } from './client';

type Migrations = Parameters<typeof migrate>[1];

/**
 * Applies pending migrations with foreign keys off, then turns them on.
 *
 * Drizzle runs migrations in a transaction, where SQLite ignores PRAGMA foreign_keys. If the
 * keys were already on, a migration that rebuilds a table (DROP TABLE + RENAME) would cascade
 * and delete the rows that reference it.
 */
export async function runMigrations(db: Database, migrations: Migrations): Promise<void> {
  db.run(sql`PRAGMA foreign_keys = OFF`);
  try {
    await migrate(db, migrations);
  } finally {
    // SQLite leaves foreign keys off by default; cascades and RESTRICT depend on them.
    db.run(sql`PRAGMA foreign_keys = ON`);
  }
}
