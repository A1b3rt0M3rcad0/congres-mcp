import 'server-only';
import { Auth0Client } from '@auth0/nextjs-auth0/server';

export type Auth0Identity = { subject: string; email: string | null; name: string | null };

type Auth0AppConfiguration = { domain: string; appBaseUrl: string };

export type Auth0ClientOptions = ConstructorParameters<typeof Auth0Client>[0];

export function auth0AppConfiguration(env: Record<string, string | undefined> = process.env): Auth0AppConfiguration | null {
  const domain = env.AUTH0_DOMAIN?.trim();
  const clientId = env.AUTH0_CLIENT_ID?.trim();
  const clientSecret = env.AUTH0_CLIENT_SECRET;
  const secret = env.AUTH0_SECRET;
  const appBaseUrl = env.APP_BASE_URL?.trim();
  const issuer = env.MCP_OAUTH_ISSUER?.trim();
  if (!domain || !clientId || !clientSecret || !secret || !appBaseUrl || !issuer || !/^[a-f\d]{64}$/i.test(secret)) return null;

  try {
    const domainUrl = new URL(domain.includes('://') ? domain : `https://${domain}`);
    const baseUrl = new URL(appBaseUrl);
    const issuerUrl = new URL(issuer);
    if (
      domainUrl.protocol !== 'https:' || domainUrl.pathname !== '/' || domainUrl.search || domainUrl.hash || domainUrl.username || domainUrl.password ||
      issuerUrl.protocol !== 'https:' || issuerUrl.pathname !== '/' || issuerUrl.search || issuerUrl.hash || issuerUrl.username || issuerUrl.password ||
      domainUrl.hostname.toLowerCase() !== issuerUrl.hostname.toLowerCase() ||
      !['https:', 'http:'].includes(baseUrl.protocol) || baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash || baseUrl.username || baseUrl.password ||
      baseUrl.protocol === 'http:' && baseUrl.hostname !== 'localhost'
    ) return null;
    return { domain: domainUrl.hostname, appBaseUrl: baseUrl.origin };
  } catch {
    return null;
  }
}

export function identityFromAuth0Session(session: unknown): Auth0Identity | null {
  if (!session || typeof session !== 'object') return null;
  const user = (session as { user?: unknown }).user;
  if (!user || typeof user !== 'object') return null;
  const record = user as Record<string, unknown>;
  if (typeof record.sub !== 'string' || !record.sub.trim() || record.sub.length > 512 || /[\u0000-\u001f\u007f]/.test(record.sub)) return null;
  const display = (value: unknown, max: number): string | null =>
    typeof value === 'string' && value.trim() && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : null;
  return { subject: record.sub, email: display(record.email, 320), name: display(record.name, 160) };
}

export function auth0Configured(env: Record<string, string | undefined> = process.env): boolean {
  return auth0AppConfiguration(env) !== null;
}

export function auth0ClientOptions(env: Record<string, string | undefined> = process.env): Auth0ClientOptions | null {
  const config = auth0AppConfiguration(env);
  const clientId = env.AUTH0_CLIENT_ID?.trim();
  const clientSecret = env.AUTH0_CLIENT_SECRET;
  const secret = env.AUTH0_SECRET;
  if (!config || !clientId || !clientSecret || !secret) return null;

  const secureCookies = new URL(config.appBaseUrl).protocol === 'https:';
  return {
    domain: config.domain,
    clientId,
    clientSecret,
    secret,
    appBaseUrl: config.appBaseUrl,
    authorizationParameters: { connection: 'google-oauth2', scope: 'openid profile email' },
    signInReturnToPath: '/account',
    session: { cookie: { secure: secureCookies, sameSite: 'lax' } },
    transactionCookie: { secure: secureCookies, sameSite: 'lax' },
  };
}

let client: Auth0Client | undefined;

export function getAuth0Client(env: Record<string, string | undefined> = process.env): Auth0Client {
  const options = auth0ClientOptions(env);
  if (!options) throw new Error('Google login is not configured.');
  client ??= new Auth0Client(options);
  return client;
}
