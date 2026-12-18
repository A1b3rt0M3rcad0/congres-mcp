import 'server-only';
import type { Client } from '@libsql/client';
import { claimCongresValidationAttempt, getCongresCredentials, saveCongresCredentials, unlinkCongresAccount, type AppUser, type CongresCredentials } from './database.ts';
import { CongresError } from './congres.ts';
import { invalidateCongresV2Session } from './congres-v2.ts';

export type CongresAccountLinkResult = 'linked' | 'invalid' | 'limited' | 'unavailable';

function cleanCredentials(input: CongresCredentials): CongresCredentials | null {
  if (typeof input.username !== 'string' || typeof input.password !== 'string') return null;
  const username = input.username.trim();
  if (!username || username.length > 256 || /[\u0000-\u001f\u007f]/.test(username)) return null;
  if (!input.password || input.password.length > 1024 || /[\u0000-\u001f\u007f]/.test(input.password)) return null;
  return { username, password: input.password };
}

export async function linkCongresAccountForUser(
  db: Client,
  user: AppUser,
  input: CongresCredentials,
  validate: (credentials: CongresCredentials) => Promise<void>,
  options: { nowMs?: number; validatedAt?: string; encryptionKey?: string } = {},
): Promise<CongresAccountLinkResult> {
  const credentials = cleanCredentials(input);
  if (!credentials) return 'invalid';

  try {
    if (!await claimCongresValidationAttempt(db, user.subject, { nowMs: options.nowMs })) return 'limited';
  } catch {
    return 'unavailable';
  }

  const previousCredentials = await getCongresCredentials(db, user.subject, options.encryptionKey).catch(() => null);

  try {
    await validate(credentials);
  } catch (error) {
    return error instanceof CongresError && error.code === 'authentication' ? 'invalid' : 'unavailable';
  }

  try {
    await saveCongresCredentials(db, user.subject, credentials, {
      encryptionKey: options.encryptionKey,
      validatedAt: options.validatedAt,
    });
    if (previousCredentials && (previousCredentials.username !== credentials.username || previousCredentials.password !== credentials.password)) {
      invalidateCongresV2Session(previousCredentials);
    }
    return 'linked';
  } catch {
    return 'unavailable';
  }
}

export async function unlinkCongresAccountForUser(db: Client, user: AppUser, encryptionKey?: string): Promise<boolean> {
  const credentials = await getCongresCredentials(db, user.subject, encryptionKey).catch(() => null);
  if (credentials) invalidateCongresV2Session(credentials);
  return unlinkCongresAccount(db, user.subject);
}
