import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import {
  claimCongresValidationAttempt,
  createTursoClient,
  decryptCongresCredentials,
  encryptCongresCredentials,
  getAppUser,
  getCongresCredentials,
  migrateDatabase,
  saveCongresCredentials,
  unlinkCongresAccount,
  upsertAppUser,
} from '../src/database.ts';

const key = Buffer.alloc(32, 0x2a).toString('base64');
const otherKey = Buffer.alloc(32, 0x3b).toString('base64');

async function testDb() {
  const db = createClient({ url: 'file::memory:' });
  await migrateDatabase(db);
  return db;
}

test('a clean database receives the complete versioned schema', async () => {
  const db = createClient({ url: 'file::memory:' });
  try {
    await migrateDatabase(db);
    const migrations = await db.execute('SELECT version FROM app_schema_migrations ORDER BY version');
    const tables = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
    assert.deepEqual(migrations.rows.map((row) => Number(row.version)), [1, 2]);
    for (const table of ['app_users', 'congres_accounts', 'congres_validation_attempts']) {
      assert.ok(tables.rows.some((row) => row.name === table), `missing ${table}`);
    }
  } finally {
    db.close();
  }
});

test('versioned migrations are idempotent and preserve unrelated data', async () => {
  const db = createClient({ url: 'file::memory:' });
  try {
    await db.execute('CREATE TABLE fixture_data (value TEXT NOT NULL)');
    await db.execute({ sql: 'INSERT INTO fixture_data (value) VALUES (?)', args: ['preserve-me'] });
    await migrateDatabase(db);
    await migrateDatabase(db);
    const fixture = await db.execute('SELECT value FROM fixture_data');
    const migrations = await db.execute('SELECT version FROM app_schema_migrations');
    assert.equal(fixture.rows[0]?.value, 'preserve-me');
    assert.deepEqual(migrations.rows.map((row) => Number(row.version)), [1, 2]);
    const tables = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
    assert.ok(tables.rows.some((row) => row.name === 'app_users'));
    assert.ok(tables.rows.some((row) => row.name === 'congres_accounts'));
    assert.ok(tables.rows.some((row) => row.name === 'congres_validation_attempts'));
  } finally {
    db.close();
  }
});

test('version 2 migration upgrades a database that already has version 1', async () => {
  const db = createClient({ url: 'file::memory:' });
  const ciphertext = encryptCongresCredentials({ username: 'legacy-fixture-user', password: 'fixture-password' }, key);
  try {
    await db.batch([
      'CREATE TABLE app_schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)',
      'CREATE TABLE app_users (auth0_sub TEXT PRIMARY KEY NOT NULL, email TEXT, name TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
      'CREATE TABLE congres_accounts (auth0_sub TEXT PRIMARY KEY NOT NULL, credentials_ciphertext TEXT NOT NULL, validated_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
      { sql: 'INSERT INTO app_schema_migrations (version, applied_at) VALUES (1, ?)', args: ['2026-12-18T00:00:00.000Z'] },
      { sql: 'INSERT INTO app_users (auth0_sub, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', args: ['google-oauth2|legacy', 'legacy@example.invalid', 'Legacy fixture', '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z'] },
      { sql: 'INSERT INTO congres_accounts (auth0_sub, credentials_ciphertext, validated_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', args: ['google-oauth2|legacy', ciphertext, '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z'] },
    ], 'write');
    await migrateDatabase(db);
    const migrations = await db.execute('SELECT version FROM app_schema_migrations ORDER BY version');
    assert.deepEqual(migrations.rows.map((row) => Number(row.version)), [1, 2]);
    const tables = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
    assert.ok(tables.rows.some((row) => row.name === 'congres_validation_attempts'));
    const preserved = await db.execute({ sql: 'SELECT u.email, u.name, c.credentials_ciphertext FROM app_users u JOIN congres_accounts c ON c.auth0_sub = u.auth0_sub WHERE u.auth0_sub = ?', args: ['google-oauth2|legacy'] });
    assert.equal(preserved.rows[0]?.email, 'legacy@example.invalid');
    assert.equal(preserved.rows[0]?.name, 'Legacy fixture');
    assert.equal(preserved.rows[0]?.credentials_ciphertext, ciphertext);
  } finally {
    db.close();
  }
});

test('Congres credential validation attempts are limited per subject and window', async () => {
  const db = await testDb();
  const windowMs = 15 * 60_000;
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal(await claimCongresValidationAttempt(db, 'auth0|person-a', { nowMs: windowMs, maxAttempts: 5, windowMs }), true);
    }
    assert.equal(await claimCongresValidationAttempt(db, 'auth0|person-a', { nowMs: windowMs + 100, maxAttempts: 5, windowMs }), false);
    assert.equal(await claimCongresValidationAttempt(db, 'auth0|person-b', { nowMs: windowMs + 100, maxAttempts: 5, windowMs }), true);
    assert.equal(await claimCongresValidationAttempt(db, 'auth0|person-a', { nowMs: 2 * windowMs, maxAttempts: 5, windowMs }), true);
  } finally {
    db.close();
  }
});

test('user records are keyed by Auth0 subject and return no credentials', async () => {
  const db = await testDb();
  try {
    await upsertAppUser(db, { subject: 'google-oauth2|person-a', name: 'Pessoa A', email: 'a@example.invalid' }, '2026-12-18T00:00:00.000Z');
    await saveCongresCredentials(db, 'google-oauth2|person-a', { username: 'user-a', password: 'segredo-a' }, { encryptionKey: key });
    const user = await upsertAppUser(db, { subject: 'google-oauth2|person-a', name: 'Nome Atualizado', email: 'new@example.invalid' }, '2026-12-19T00:00:00.000Z');
    assert.equal(user.name, 'Nome Atualizado');
    assert.equal(user.email, 'new@example.invalid');
    assert.equal(user.congresAccount.linked, true);
    assert.deepEqual(Object.keys(user).sort(), ['congresAccount', 'createdAt', 'email', 'name', 'subject', 'updatedAt'].sort());
    assert.equal(JSON.stringify(user).includes('segredo-a'), false);
    const rows = await db.execute('SELECT COUNT(*) AS count FROM app_users');
    assert.equal(Number(rows.rows[0]?.count), 1);
  } finally {
    db.close();
  }
});

test('credentials are encrypted at rest and isolated by subject', async () => {
  const db = await testDb();
  const credentialsA = { username: 'cpf-a', password: ' senha com espaços ' };
  const credentialsB = { username: 'cpf-b', password: 'password-b' };
  try {
    await upsertAppUser(db, { subject: 'auth0|a' });
    await upsertAppUser(db, { subject: 'auth0|b' });
    await saveCongresCredentials(db, 'auth0|a', credentialsA, { encryptionKey: key, validatedAt: '2026-12-18T01:00:00.000Z' });
    await saveCongresCredentials(db, 'auth0|b', credentialsB, { encryptionKey: key });
    assert.deepEqual(await getCongresCredentials(db, 'auth0|a', key), credentialsA);
    assert.deepEqual(await getCongresCredentials(db, 'auth0|b', key), credentialsB);
    const stored = await db.execute('SELECT credentials_ciphertext FROM congres_accounts');
    const serialized = JSON.stringify(stored.rows);
    assert.equal(serialized.includes(credentialsA.username), false);
    assert.equal(serialized.includes(credentialsA.password), false);
    assert.match(String(stored.rows[0]?.credentials_ciphertext), /^v1\./);
    assert.equal(await getCongresCredentials(db, 'auth0|missing', key), null);
    assert.throws(() => decryptCongresCredentials(String(stored.rows[0]?.credentials_ciphertext), otherKey), /could not be decrypted/);
  } finally {
    db.close();
  }
});

test('a failed credential replacement leaves the previous encrypted link intact', async () => {
  const db = await testDb();
  try {
    await upsertAppUser(db, { subject: 'auth0|replace' });
    await saveCongresCredentials(db, 'auth0|replace', { username: 'old-user', password: 'old-password' }, { encryptionKey: key });
    await assert.rejects(
      saveCongresCredentials(db, 'auth0|replace', { username: '', password: 'new-password' }, { encryptionKey: key }),
      /Invalid Congres username/,
    );
    assert.deepEqual(await getCongresCredentials(db, 'auth0|replace', key), { username: 'old-user', password: 'old-password' });
  } finally {
    db.close();
  }
});

test('tampered encrypted credentials fail closed without exposing their contents', async () => {
  const stored = encryptCongresCredentials({ username: 'user', password: 'do-not-print' }, key);
  const parts = stored.split('.');
  parts[2] = `${parts[2]?.slice(0, 1) === 'A' ? 'B' : 'A'}${parts[2]?.slice(1)}`;
  assert.throws(() => decryptCongresCredentials(parts.join('.'), key), /could not be decrypted/);
});

test('Turso configuration errors are sanitized and missing settings fail closed', () => {
  assert.throws(() => createTursoClient({}), /^Error: Turso database is not configured\.$/);
  assert.throws(() => createTursoClient({ TURSO_DATABASE_URL: 'https://db.example/#fragment', TURSO_AUTH_TOKEN: 'never-print-this' }), /configuration is invalid/);
  assert.throws(() => encryptCongresCredentials({ username: 'u', password: 'p' }, undefined), /encryption is not configured/);
});

test('only the selected subject can unlink its own Congres account', async () => {
  const db = await testDb();
  try {
    await upsertAppUser(db, { subject: 'auth0|a' });
    await upsertAppUser(db, { subject: 'auth0|b' });
    await saveCongresCredentials(db, 'auth0|a', { username: 'a', password: 'password-a' }, { encryptionKey: key });
    await saveCongresCredentials(db, 'auth0|b', { username: 'b', password: 'password-b' }, { encryptionKey: key });
    assert.equal(await unlinkCongresAccount(db, 'auth0|a'), true);
    assert.equal(await unlinkCongresAccount(db, 'auth0|a'), false);
    assert.equal((await getAppUser(db, 'auth0|a'))?.congresAccount.linked, false);
    assert.equal((await getAppUser(db, 'auth0|b'))?.congresAccount.linked, true);
  } finally {
    db.close();
  }
});

test('credentials cannot be attached to an unknown Auth0 subject', async () => {
  const db = await testDb();
  try {
    await assert.rejects(saveCongresCredentials(db, 'auth0|missing', { username: 'u', password: 'p' }, { encryptionKey: key }), /Authenticated user could not be stored/);
    const rows = await db.execute('SELECT COUNT(*) AS count FROM congres_accounts');
    assert.equal(Number(rows.rows[0]?.count), 0);
  } finally {
    db.close();
  }
});
