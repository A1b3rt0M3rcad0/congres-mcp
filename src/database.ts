import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';

const CREDENTIALS_AAD = Buffer.from('congres-mcp:congres-account:v1');
const CREDENTIAL_VALIDATION_LIMIT = 5;
const CREDENTIAL_VALIDATION_WINDOW_MS = 15 * 60_000;

export type CongresCredentials = { username: string; password: string };
export type AppUser = {
  subject: string;
  email: string | null;
  name: string | null;
  createdAt: string;
  updatedAt: string;
  congresAccount: { linked: boolean; validatedAt: string | null };
};

function requiredText(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== 'string') throw new Error(`Invalid ${field}.`);
  const result = value.trim();
  if (!result || result.length > maxLength || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new Error(`Invalid ${field}.`);
  }
  return result;
}

function optionalProfileText(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  return requiredText(value, maxLength, 'profile value');
}

function encryptionKey(encoded: string | undefined): Buffer {
  if (!encoded) throw new Error('Congres credential encryption is not configured.');
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    key.fill(0);
    throw new Error('Congres credential encryption is not configured correctly.');
  }
  return key;
}

function parseCredentials(value: unknown): CongresCredentials {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Stored Congres credentials are invalid.');
  const record = value as Record<string, unknown>;
  if (typeof record.password !== 'string' || !record.password || record.password.length > 1024 || /[\u0000-\u001f\u007f]/.test(record.password)) {
    throw new Error('Invalid Congres password.');
  }
  return {
    username: requiredText(record.username, 256, 'Congres username'),
    password: record.password,
  };
}

export function encryptCongresCredentials(
  input: CongresCredentials,
  encodedKey: string | undefined = process.env.CONGRES_CREDENTIALS_ENCRYPTION_KEY,
): string {
  const credentials = parseCredentials(input);
  const key = encryptionKey(encodedKey);
  const nonce = randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify(credentials), 'utf8');
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(CREDENTIALS_AAD);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return `v1.${nonce.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
  } finally {
    key.fill(0);
    plaintext.fill(0);
  }
}

export function decryptCongresCredentials(
  stored: string,
  encodedKey: string | undefined = process.env.CONGRES_CREDENTIALS_ENCRYPTION_KEY,
): CongresCredentials {
  const [version, nonceText, tagText, ciphertextText, extra] = stored.split('.');
  if (version !== 'v1' || !nonceText || !tagText || !ciphertextText || extra !== undefined) {
    throw new Error('Stored Congres credentials are invalid.');
  }
  const nonce = Buffer.from(nonceText, 'base64url');
  const tag = Buffer.from(tagText, 'base64url');
  const ciphertext = Buffer.from(ciphertextText, 'base64url');
  if (nonce.length !== 12 || tag.length !== 16 || ciphertext.length > 4096) {
    throw new Error('Stored Congres credentials are invalid.');
  }
  const key = encryptionKey(encodedKey);
  let plaintext: Buffer | undefined;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAAD(CREDENTIALS_AAD);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return parseCredentials(JSON.parse(plaintext.toString('utf8')));
  } catch {
    throw new Error('Stored Congres credentials could not be decrypted.');
  } finally {
    key.fill(0);
    plaintext?.fill(0);
  }
}

export function createTursoClient(env: Record<string, string | undefined> = process.env): Client {
  const url = env.TURSO_DATABASE_URL;
  const authToken = env.TURSO_AUTH_TOKEN;
  if (!url || !authToken) throw new Error('Turso database is not configured.');
  try {
    const parsed = new URL(url);
    if (!['libsql:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.hash) {
      throw new Error();
    }
  } catch {
    throw new Error('Turso database configuration is invalid.');
  }
  return createClient({ url, authToken });
}

let sharedClient: Client | undefined;
const initialized = new WeakMap<Client, Promise<void>>();

export async function getApplicationDatabase(env: Record<string, string | undefined> = process.env): Promise<Client> {
  sharedClient ??= createTursoClient(env);
  let migration = initialized.get(sharedClient);
  if (!migration) {
    migration = migrateDatabase(sharedClient).catch((error: unknown) => {
      initialized.delete(sharedClient!);
      throw error;
    });
    initialized.set(sharedClient, migration);
  }
  await migration;
  return sharedClient;
}

export async function migrateDatabase(db: Client): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS app_schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const migrations = [
    {
      version: 1,
      statements: [
        `CREATE TABLE IF NOT EXISTS app_users (
          auth0_sub TEXT PRIMARY KEY NOT NULL,
          email TEXT,
          name TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS congres_accounts (
          auth0_sub TEXT PRIMARY KEY NOT NULL,
          credentials_ciphertext TEXT NOT NULL,
          validated_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
      ],
    },
    {
      version: 2,
      statements: [
        `CREATE TABLE IF NOT EXISTS congres_validation_attempts (
          auth0_sub TEXT PRIMARY KEY NOT NULL,
          window_started_at INTEGER NOT NULL,
          attempts INTEGER NOT NULL CHECK (attempts >= 1)
        )`,
      ],
    },
  ];

  for (const migration of migrations) {
    const applied = await db.execute({
      sql: 'SELECT version FROM app_schema_migrations WHERE version = ?',
      args: [migration.version],
    });
    if (applied.rows.length) continue;
    await db.batch([
      ...migration.statements,
      { sql: 'INSERT OR IGNORE INTO app_schema_migrations (version, applied_at) VALUES (?, ?)', args: [migration.version, new Date().toISOString()] },
    ], 'write');
  }
}

export async function upsertAppUser(
  db: Client,
  input: { subject: string; email?: string | null; name?: string | null },
  now = new Date().toISOString(),
): Promise<AppUser> {
  const subject = requiredText(input.subject, 512, 'Auth0 subject');
  const email = optionalProfileText(input.email, 320);
  const name = optionalProfileText(input.name, 160);
  await db.execute({
    sql: `INSERT INTO app_users (auth0_sub, email, name, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(auth0_sub) DO UPDATE SET email = excluded.email, name = excluded.name, updated_at = excluded.updated_at`,
    args: [subject, email, name, now, now],
  });
  const user = await getAppUser(db, subject);
  if (!user) throw new Error('Authenticated user could not be stored.');
  return user;
}

export async function getAppUser(db: Client, subjectInput: string): Promise<AppUser | null> {
  const subject = requiredText(subjectInput, 512, 'Auth0 subject');
  const result = await db.execute({
    sql: `SELECT u.auth0_sub, u.email, u.name, u.created_at, u.updated_at,
                 c.validated_at AS congres_validated_at
          FROM app_users u LEFT JOIN congres_accounts c ON c.auth0_sub = u.auth0_sub
          WHERE u.auth0_sub = ?`,
    args: [subject],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    subject: String(row.auth0_sub),
    email: row.email === null ? null : String(row.email),
    name: row.name === null ? null : String(row.name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    congresAccount: {
      linked: row.congres_validated_at !== null,
      validatedAt: row.congres_validated_at === null ? null : String(row.congres_validated_at),
    },
  };
}

export async function saveCongresCredentials(
  db: Client,
  subjectInput: string,
  credentials: CongresCredentials,
  options: { encryptionKey?: string; validatedAt?: string; now?: string } = {},
): Promise<void> {
  const subject = requiredText(subjectInput, 512, 'Auth0 subject');
  const user = await db.execute({ sql: 'SELECT 1 FROM app_users WHERE auth0_sub = ?', args: [subject] });
  if (!user.rows.length) throw new Error('Authenticated user could not be stored.');
  const ciphertext = encryptCongresCredentials(credentials, options.encryptionKey);
  const now = options.now ?? new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO congres_accounts (auth0_sub, credentials_ciphertext, validated_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(auth0_sub) DO UPDATE SET credentials_ciphertext = excluded.credentials_ciphertext,
            validated_at = excluded.validated_at, updated_at = excluded.updated_at`,
    args: [subject, ciphertext, options.validatedAt ?? now, now, now],
  });
}

export async function getCongresCredentials(
  db: Client,
  subjectInput: string,
  encodedKey?: string,
): Promise<CongresCredentials | null> {
  const subject = requiredText(subjectInput, 512, 'Auth0 subject');
  const result = await db.execute({
    sql: `SELECT c.credentials_ciphertext
          FROM congres_accounts c
          INNER JOIN app_users u ON u.auth0_sub = c.auth0_sub
          WHERE c.auth0_sub = ?`,
    args: [subject],
  });
  const stored = result.rows[0]?.credentials_ciphertext;
  return stored === undefined ? null : decryptCongresCredentials(String(stored), encodedKey);
}

export async function unlinkCongresAccount(db: Client, subjectInput: string): Promise<boolean> {
  const subject = requiredText(subjectInput, 512, 'Auth0 subject');
  const result = await db.execute({ sql: 'DELETE FROM congres_accounts WHERE auth0_sub = ?', args: [subject] });
  return result.rowsAffected > 0;
}

export async function claimCongresValidationAttempt(
  db: Client,
  subjectInput: string,
  options: { nowMs?: number; maxAttempts?: number; windowMs?: number } = {},
): Promise<boolean> {
  const subject = requiredText(subjectInput, 512, 'Auth0 subject');
  const nowMs = options.nowMs ?? Date.now();
  const maxAttempts = options.maxAttempts ?? CREDENTIAL_VALIDATION_LIMIT;
  const windowMs = options.windowMs ?? CREDENTIAL_VALIDATION_WINDOW_MS;
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100 || !Number.isSafeInteger(windowMs) || windowMs < 1_000 || windowMs > 86_400_000) {
    throw new Error('Congres credential validation limit is invalid.');
  }
  const windowStartedAt = Math.floor(nowMs / windowMs) * windowMs;
  const result = await db.execute({
    sql: `INSERT INTO congres_validation_attempts (auth0_sub, window_started_at, attempts)
          VALUES (?, ?, 1)
          ON CONFLICT(auth0_sub) DO UPDATE SET
            attempts = CASE WHEN congres_validation_attempts.window_started_at <> excluded.window_started_at THEN 1 ELSE congres_validation_attempts.attempts + 1 END,
            window_started_at = excluded.window_started_at
          WHERE congres_validation_attempts.window_started_at <> excluded.window_started_at
             OR congres_validation_attempts.attempts < ?`,
    args: [subject, windowStartedAt, maxAttempts],
  });
  return result.rowsAffected > 0;
}
