import test from 'node:test';
import assert from 'node:assert/strict';
import { Auth0Client } from '@auth0/nextjs-auth0/server';
import { createClient } from '@libsql/client';
import { NextRequest } from 'next/server.js';
import { auth0AppConfiguration, auth0ClientOptions, auth0Configured, identityFromAuth0Session } from '../src/auth0.ts';
import { migrateDatabase, getAppUser } from '../src/database.ts';
import { upsertAuth0SessionUser } from '../src/app-user.ts';
import { proxy } from '../proxy.ts';

const validConfig = {
  AUTH0_DOMAIN: 'dev-example.us.auth0.com',
  AUTH0_CLIENT_ID: 'web-client-id',
  AUTH0_CLIENT_SECRET: 'web-client-secret',
  AUTH0_SECRET: 'a'.repeat(64),
  APP_BASE_URL: 'https://congres-mcp.example.com',
  MCP_OAUTH_ISSUER: 'https://dev-example.us.auth0.com/',
};

test('Auth0 web application requires a fixed origin and the same tenant as MCP OAuth', () => {
  assert.deepEqual(auth0AppConfiguration(validConfig), { domain: 'dev-example.us.auth0.com', appBaseUrl: 'https://congres-mcp.example.com' });
  assert.equal(auth0Configured(validConfig), true);
  assert.equal(auth0Configured({ ...validConfig, APP_BASE_URL: '' }), false);
  assert.equal(auth0Configured({ ...validConfig, APP_BASE_URL: 'https://app.example.com/path' }), false);
  assert.equal(auth0Configured({ ...validConfig, MCP_OAUTH_ISSUER: 'https://other-tenant.us.auth0.com/' }), false);
  assert.equal(auth0Configured({ ...validConfig, AUTH0_SECRET: 'too-short' }), false);
  assert.equal(auth0Configured({ ...validConfig, APP_BASE_URL: 'http://app.example.com' }), false);
  assert.equal(auth0Configured({ ...validConfig, APP_BASE_URL: 'http://localhost:3000' }), true);
});

test('Google login pins its connection and uses protected Lax cookies for session and OAuth transaction', () => {
  assert.deepEqual(auth0ClientOptions(validConfig), {
    domain: 'dev-example.us.auth0.com',
    clientId: 'web-client-id',
    clientSecret: 'web-client-secret',
    secret: 'a'.repeat(64),
    appBaseUrl: 'https://congres-mcp.example.com',
    authorizationParameters: { connection: 'google-oauth2', scope: 'openid profile email' },
    signInReturnToPath: '/account',
    session: { cookie: { secure: true, sameSite: 'lax' } },
    transactionCookie: { secure: true, sameSite: 'lax' },
  });
  assert.deepEqual(auth0ClientOptions({ ...validConfig, APP_BASE_URL: 'http://localhost:3000' })?.session, {
    cookie: { secure: false, sameSite: 'lax' },
  });
  assert.equal(auth0ClientOptions({ ...validConfig, APP_BASE_URL: 'https://app.example.com/path' }), null);
});

test('application identity is derived only from the Auth0 server session subject', () => {
  assert.deepEqual(identityFromAuth0Session({ user: { sub: 'google-oauth2|123', email: 'person@example.invalid', name: 'Pessoa' } }), {
    subject: 'google-oauth2|123', email: 'person@example.invalid', name: 'Pessoa',
  });
  assert.equal(identityFromAuth0Session(null), null);
  assert.equal(identityFromAuth0Session({ subject: 'attacker-supplied-sub' }), null);
  assert.equal(identityFromAuth0Session({ user: { sub: '' } }), null);
  assert.equal(identityFromAuth0Session({ user: { sub: `x${'a'.repeat(512)}` } }), null);
});

test('a verified Auth0 session upserts its subject and ignores a browser-supplied owner id', async () => {
  const db = createClient({ url: 'file::memory:' });
  try {
    await migrateDatabase(db);
    const noSession = await upsertAuth0SessionUser({ subject: 'attacker-choice' }, async () => db);
    assert.equal(noSession, null);
    assert.equal(await getAppUser(db, 'attacker-choice'), null);

    const user = await upsertAuth0SessionUser({
      subject: 'attacker-choice',
      user: { sub: 'google-oauth2|trusted-user', email: 'trusted@example.invalid', name: 'Pessoa autenticada' },
    }, async () => db);
    assert.equal(user?.subject, 'google-oauth2|trusted-user');
    assert.equal(user?.email, 'trusted@example.invalid');
    assert.equal(await getAppUser(db, 'attacker-choice'), null);
    assert.equal((await getAppUser(db, 'google-oauth2|trusted-user'))?.name, 'Pessoa autenticada');
  } finally {
    db.close();
  }
});

test('official Auth0 callback rejects missing and mismatched transaction state before code exchange', async () => {
  const options = auth0ClientOptions(validConfig);
  assert.ok(options);
  const client = new Auth0Client(options);
  for (const url of [
    'https://congres-mcp.example.com/auth/callback?code=synthetic',
    'https://congres-mcp.example.com/auth/callback?code=synthetic&state=unissued-state',
  ]) {
    const response = await client.middleware(new NextRequest(url));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get('location'), null);
  }
});

test('Google login starts an allowlisted PKCE transaction and ignores forwarded host input', async () => {
  const options = auth0ClientOptions(validConfig);
  assert.ok(options);
  const issuer = 'https://dev-example.us.auth0.com/';
  const client = new Auth0Client({
    ...options,
    customFetch: async () => new Response(JSON.stringify({
      issuer,
      authorization_endpoint: `${issuer}authorize`,
      token_endpoint: `${issuer}oauth/token`,
      jwks_uri: `${issuer}.well-known/jwks.json`,
      response_types_supported: ['code'],
      response_modes_supported: ['query', 'fragment', 'form_post'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      scopes_supported: ['openid', 'profile', 'email'],
      token_endpoint_auth_methods_supported: ['client_secret_post'],
    }), { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  const response = await client.middleware(new NextRequest('https://congres-mcp.example.com/auth/login', {
    headers: { 'x-forwarded-host': 'attacker.example', 'x-forwarded-proto': 'http' },
  }));
  assert.equal(response.status, 307);
  const location = response.headers.get('location');
  assert.ok(location);
  const authorizeUrl = new URL(location);
  assert.equal(authorizeUrl.hostname, 'dev-example.us.auth0.com');
  assert.equal(authorizeUrl.searchParams.get('redirect_uri'), 'https://congres-mcp.example.com/auth/callback');
  assert.equal(authorizeUrl.searchParams.get('connection'), 'google-oauth2');
  assert.equal(authorizeUrl.searchParams.get('response_type'), 'code');
  assert.equal(authorizeUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(authorizeUrl.searchParams.get('code_challenge'));
  assert.ok(authorizeUrl.searchParams.get('state'));
  assert.ok(authorizeUrl.searchParams.get('nonce'));
  const setCookies = response.headers.getSetCookie().join('; ');
  assert.match(setCookies, /HttpOnly/i);
  assert.match(setCookies, /Secure/i);
  assert.match(setCookies, /SameSite=Lax/i);
});

test('logout redirects only to the configured Auth0 tenant and clears the application session', async () => {
  const options = auth0ClientOptions(validConfig);
  assert.ok(options);
  const issuer = 'https://dev-example.us.auth0.com/';
  const client = new Auth0Client({
    ...options,
    customFetch: async () => new Response(JSON.stringify({
      issuer,
      authorization_endpoint: `${issuer}authorize`,
      token_endpoint: `${issuer}oauth/token`,
      end_session_endpoint: `${issuer}v2/logout`,
      jwks_uri: `${issuer}.well-known/jwks.json`,
      response_types_supported: ['code'],
      response_modes_supported: ['query', 'fragment', 'form_post'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      scopes_supported: ['openid', 'profile', 'email'],
      token_endpoint_auth_methods_supported: ['client_secret_post'],
    }), { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  const response = await client.middleware(new NextRequest('https://congres-mcp.example.com/auth/logout'));
  assert.ok([302, 303, 307].includes(response.status));
  const location = response.headers.get('location');
  assert.ok(location);
  const logoutUrl = new URL(location);
  assert.equal(logoutUrl.hostname, 'dev-example.us.auth0.com');
  assert.equal(logoutUrl.searchParams.get('client_id'), 'web-client-id');
  const setCookies = response.headers.getSetCookie().join('; ');
  assert.match(setCookies, /__session(?:_|=)/i);
  assert.match(setCookies, /Max-Age=0|Expires=/i);
});

test('account pages fail closed while Auth0 is not configured', async () => {
  const response = await proxy(new NextRequest('http://localhost/account'));
  assert.equal(response.status, 503);
  assert.equal(await response.text(), 'Google login is not configured.');
  const congresSetup = await proxy(new NextRequest('http://localhost/account/congres'));
  assert.equal(congresSetup.status, 503);
});
