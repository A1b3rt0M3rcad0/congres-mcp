import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import {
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
    assert.deepEqual(migrations.rows.map((row) => Number(row.version)), [1]);
    const tables = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
    assert.ok(tables.rows.some((row) => row.name === 'app_users'));
    assert.ok(tables.rows.some((row) => row.name === 'congres_accounts'));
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
