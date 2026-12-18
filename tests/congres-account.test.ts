import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { CongresError } from '../src/congres.ts';
import { getCongresCredentials, migrateDatabase, saveCongresCredentials, upsertAppUser } from '../src/database.ts';
import { linkCongresAccountForUser, unlinkCongresAccountForUser } from '../src/congres-account.ts';

const encryptionKey = Buffer.alloc(32, 0x2a).toString('base64');

async function fixture() {
  const db = createClient({ url: 'file::memory:' });
  await migrateDatabase(db);
  const user = await upsertAppUser(db, { subject: 'google-oauth2|person', email: 'person@example.invalid' });
  return { db, user };
}

test('valid V2 login is stored for the signed-in user only after validation succeeds', async () => {
  const { db, user } = await fixture();
  const credentials = { username: 'congres-person', password: 'private-password' };
  let validations = 0;
  try {
    const result = await linkCongresAccountForUser(db, user, credentials, async (submitted) => {
      validations++;
      assert.deepEqual(submitted, credentials);
    }, { nowMs: 1_000, validatedAt: '2026-12-18T10:00:00.000Z', encryptionKey });
    assert.equal(result, 'linked');
    assert.equal(validations, 1);
    assert.deepEqual(await getCongresCredentials(db, user.subject, encryptionKey), credentials);
    const stored = await db.execute('SELECT credentials_ciphertext FROM congres_accounts');
    assert.equal(String(stored.rows[0]?.credentials_ciphertext).includes(credentials.password), false);
  } finally {
    db.close();
  }
});

test('invalid or unavailable V2 login never replaces an existing account', async () => {
  const { db, user } = await fixture();
  const existing = { username: 'existing-user', password: 'existing-password' };
  try {
    await saveCongresCredentials(db, user.subject, existing, { encryptionKey });
    const invalid = await linkCongresAccountForUser(db, user, { username: 'wrong-user', password: 'wrong-password' }, async () => {
      throw new CongresError('generic upstream login failure', 'authentication');
    }, { nowMs: 1_000, encryptionKey });
    const unavailable = await linkCongresAccountForUser(db, user, { username: 'other-user', password: 'other-password' }, async () => {
      throw new CongresError('generic upstream network failure', 'unavailable');
    }, { nowMs: 1_001, encryptionKey });
    assert.equal(invalid, 'invalid');
    assert.equal(unavailable, 'unavailable');
    assert.deepEqual(await getCongresCredentials(db, user.subject, encryptionKey), existing);
  } finally {
    db.close();
  }
});

test('credential validation is rate limited per Auth0 subject before calling Congres', async () => {
  const { db, user } = await fixture();
  let validations = 0;
  try {
    for (let index = 0; index < 5; index++) {
      await linkCongresAccountForUser(db, user, { username: 'user', password: 'password' }, async () => {
        validations++;
        throw new CongresError('not valid', 'authentication');
      }, { nowMs: 5_000, encryptionKey });
    }
    const limited = await linkCongresAccountForUser(db, user, { username: 'user', password: 'password' }, async () => {
      validations++;
    }, { nowMs: 5_000, encryptionKey });
    assert.equal(limited, 'limited');
    assert.equal(validations, 5);

    const anotherUser = await upsertAppUser(db, { subject: 'google-oauth2|other' });
    const separateLimit = await linkCongresAccountForUser(db, anotherUser, { username: 'user', password: 'password' }, async () => {
      validations++;
      throw new CongresError('not valid', 'authentication');
    }, { nowMs: 5_000, encryptionKey });
    assert.equal(separateLimit, 'invalid');
    assert.equal(validations, 6);
  } finally {
    db.close();
  }
});

test('malformed credential input is rejected before it reaches Congres', async () => {
  const { db, user } = await fixture();
  let validations = 0;
  try {
    const result = await linkCongresAccountForUser(db, user, { username: 'user\nforged', password: 'password' }, async () => {
      validations++;
    }, { nowMs: 5_000, encryptionKey });
    assert.equal(result, 'invalid');
    assert.equal(validations, 0);
  } finally {
    db.close();
  }
});

test('unlink removes only the current session user account and never returns its credentials', async () => {
  const { db, user } = await fixture();
  const other = await upsertAppUser(db, { subject: 'google-oauth2|other' });
  const ownCredentials = { username: 'own-user', password: 'own-password' };
  const otherCredentials = { username: 'other-user', password: 'other-password' };
  try {
    await saveCongresCredentials(db, user.subject, ownCredentials, { encryptionKey });
    await saveCongresCredentials(db, other.subject, otherCredentials, { encryptionKey });
    assert.equal(await unlinkCongresAccountForUser(db, user, encryptionKey), true);
    assert.equal(await getCongresCredentials(db, user.subject, encryptionKey), null);
    assert.deepEqual(await getCongresCredentials(db, other.subject, encryptionKey), otherCredentials);
  } finally {
    db.close();
  }
});
