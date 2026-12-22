import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

// The change listener lets useLiveQuery re-render screens after writes.
const sqlite = openDatabaseSync('snagomjer.db', { enableChangeListener: true });

// Foreign keys are enabled by runMigrations (./migrate.ts), after migrations finish.
export const db = drizzle(sqlite, { schema });

export type Database = typeof db;
