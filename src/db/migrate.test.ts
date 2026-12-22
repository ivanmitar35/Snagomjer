/// <reference types="node" />
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import migrations from '../../drizzle/migrations';
import type { Database } from './client';
import { runMigrations } from './migrate';
import * as schema from './schema';

// expo-sqlite does not run in Node.js, so its client is replaced with node:sqlite.
jest.mock('expo-sqlite', () => ({}));

function openTestDatabase() {
  const sqlite = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  const client = {
    prepareSync(query: string) {
      const statement = sqlite.prepare(query);
      return {
        executeSync(params: SQLInputValue[]) {
          const { changes, lastInsertRowid } = statement.run(...params);
          return { changes, lastInsertRowId: lastInsertRowid };
        },
        executeForRawResultSync(params: SQLInputValue[]) {
          const rows = statement.all(...params).map((row) => Object.values(row));
          return { getAllSync: () => rows };
        },
      };
    },
  };
  const db = drizzle(client as unknown as Database['$client'], { schema }) as Database;
  return { db, sqlite };
}

const { entries } = migrations.journal;
const initialMigration = {
  ...migrations,
  journal: { ...migrations.journal, entries: [entries[0]] },
};

// What drizzle-kit generates when a change needs the table to be rebuilt.
const rebuildWorkout = [
  'PRAGMA foreign_keys=OFF;',
  'CREATE TABLE `__new_workout` (`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL, `started_at` integer NOT NULL, `finished_at` integer, `note` text);',
  'INSERT INTO `__new_workout` SELECT `id`, `started_at`, `finished_at`, `note` FROM `workout`;',
  'DROP TABLE `workout`;',
  'ALTER TABLE `__new_workout` RENAME TO `workout`;',
  'PRAGMA foreign_keys=ON;',
].join('--> statement-breakpoint\n');

const rebuildMigration = {
  journal: {
    entries: [
      ...entries,
      { idx: entries.length, when: Number.MAX_SAFE_INTEGER, tag: 'rebuild', breakpoints: true },
    ],
  },
  migrations: {
    ...migrations.migrations,
    [`m${String(entries.length).padStart(4, '0')}`]: rebuildWorkout,
  },
};

function seed(sqlite: DatabaseSync) {
  sqlite.exec(`
    INSERT INTO exercise (id, name, muscle_group) VALUES (1, 'Squat', 'legs');
    INSERT INTO workout (id, started_at) VALUES (1, 1000);
    INSERT INTO workout_exercise (id, workout_id, exercise_id, position) VALUES (1, 1, 1, 0);
    INSERT INTO "set" (id, workout_exercise_id, position, reps, weight) VALUES (1, 1, 0, 5, 100);
  `);
}

function countRows(sqlite: DatabaseSync) {
  return ['exercise', 'workout', 'workout_exercise', 'set'].map(
    (table) => sqlite.prepare(`SELECT count(*) AS n FROM "${table}"`).get()?.n,
  );
}

describe('runMigrations', () => {
  test('all migrations keep data saved with the first schema version', async () => {
    const { db, sqlite } = openTestDatabase();
    await runMigrations(db, initialMigration);
    seed(sqlite);

    await runMigrations(db, migrations);

    expect(countRows(sqlite)).toEqual([1, 1, 1, 1]);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  test('rebuilding a table does not cascade to rows that reference it', async () => {
    const { db, sqlite } = openTestDatabase();
    await runMigrations(db, migrations);
    seed(sqlite);

    await runMigrations(db, rebuildMigration);

    expect(countRows(sqlite)).toEqual([1, 1, 1, 1]);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  test('foreign keys are enforced after migrations', async () => {
    const { db, sqlite } = openTestDatabase();
    await runMigrations(db, migrations);
    seed(sqlite);

    expect(() => sqlite.exec('DELETE FROM exercise')).toThrow(/FOREIGN KEY/);
    sqlite.exec('DELETE FROM workout');
    expect(countRows(sqlite)).toEqual([1, 0, 0, 0]);
  });

  test('foreign keys are enabled even when a migration fails', async () => {
    const { db, sqlite } = openTestDatabase();
    const broken = {
      journal: { entries: [entries[0]] },
      migrations: { m0000: 'NOT VALID SQL' },
    };

    await expect(runMigrations(db, broken)).rejects.toThrow();
    expect(sqlite.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
  });
});
