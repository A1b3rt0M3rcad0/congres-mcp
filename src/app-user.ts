import 'server-only';
import type { Client } from '@libsql/client';
import { getApplicationDatabase, upsertAppUser, type AppUser } from './database.ts';
import { getAuth0Client, identityFromAuth0Session } from './auth0.ts';

export async function upsertAuth0SessionUser(
  session: unknown,
  database: () => Promise<Client> = getApplicationDatabase,
): Promise<AppUser | null> {
  const identity = identityFromAuth0Session(session);
  if (!identity) return null;
  return upsertAppUser(await database(), identity);
}

export async function getSignedInAppUser(): Promise<AppUser | null> {
  return upsertAuth0SessionUser(await getAuth0Client().getSession());
}
