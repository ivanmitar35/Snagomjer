import { useEffect, useState } from 'react';

import { db } from '@/db/client';
import { runMigrations } from '@/db/migrate';
import migrations from '../../drizzle/migrations';

type State = {
  success: boolean;
  error?: Error;
};

/** Brings the database schema up to date when the app starts. */
export function useDatabaseMigrations(): State {
  const [state, setState] = useState<State>({ success: false });

  useEffect(() => {
    runMigrations(db, migrations).then(
      () => setState({ success: true }),
      (error: Error) => setState({ success: false, error }),
    );
  }, []);

  return state;
}
