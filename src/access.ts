import { createRemoteJWKSet, jwtVerify } from 'jose';

export const MCP_OAUTH_SCOPE = 'mcp:access';

export type OAuthConfiguration = {
  issuer: string;
  resource: string;
  clientId: string;
  metadataUrl: string;
};

export type McpAccessIdentity = {
  subject: string;
  scopes: string[];
  clientId: string;
};

export type McpAccessResult = { status: number; identity?: McpAccessIdentity };
export type AccessTokenVerifier = (token: string, config: OAuthConfiguration) => Promise<Record<string, unknown>>;

const remoteKeys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function oauthConfiguration(env: Record<string, string | undefined> = process.env): OAuthConfiguration | null {
  const issuer = env.MCP_OAUTH_ISSUER;
  const resource = env.MCP_RESOURCE_URI;
  const clientId = env.MCP_OAUTH_CLIENT_ID;
  if (!issuer || !resource || !clientId) return null;

  try {
    const issuerUrl = new URL(issuer);
    const resourceUrl = new URL(resource);
    if (
      issuerUrl.protocol !== 'https:' || issuerUrl.pathname !== '/' || issuerUrl.search || issuerUrl.hash || issuerUrl.username || issuerUrl.password ||
      resourceUrl.protocol !== 'https:' || resourceUrl.search || resourceUrl.hash || resourceUrl.username || resourceUrl.password
    ) return null;

    return {
      issuer: issuerUrl.href,
      resource: resourceUrl.href,
      clientId,
      metadataUrl: new URL('/.well-known/oauth-protected-resource', resourceUrl.origin).href,
    };
  } catch {
    return null;
  }
}

function jwksFor(issuer: string): ReturnType<typeof createRemoteJWKSet> {
  let keys = remoteKeys.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL('.well-known/jwks.json', issuer), {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60 * 1_000,
    });
    remoteKeys.set(issuer, keys);
  }
  return keys;
}

export function originStatus(request: Request, env: Record<string, string | undefined> = process.env): number {
  const origin = request.headers.get('origin');
  const allowed = (env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  return origin !== null && !allowed.includes(origin) ? 403 : 200;
}

async function verifyAccessToken(token: string, config: OAuthConfiguration): Promise<Record<string, unknown>> {
  const { payload } = await jwtVerify(token, jwksFor(config.issuer), {
    issuer: config.issuer,
    audience: config.resource,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp'],
    clockTolerance: 5,
  });
  return payload;
}

export async function authenticateMcpRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  verifier: AccessTokenVerifier = verifyAccessToken,
): Promise<McpAccessResult> {
  const origin = originStatus(request, env);
  if (origin !== 200) return { status: origin };

  const config = oauthConfiguration(env);
  if (!config) return { status: 503 };

  const match = (request.headers.get('authorization') ?? '').match(/^Bearer ([^\s]{1,8192})$/i);
  if (!match) return { status: 401 };

  try {
    const payload = await verifier(match[1], config);
    const scopes = [
      ...(typeof payload.scope === 'string' ? payload.scope.split(/\s+/) : []),
      ...(Array.isArray(payload.permissions) ? payload.permissions.filter((value): value is string => typeof value === 'string') : []),
    ];
    const authorizedClient = payload.azp ?? payload.client_id;
    const subject = payload.sub;
    if (
      authorizedClient !== config.clientId || !scopes.includes(MCP_OAUTH_SCOPE) ||
      typeof subject !== 'string' || !subject || subject !== subject.trim() || subject.length > 512 || /[\u0000-\u001f\u007f]/.test(subject)
    ) return { status: 401 };
    return { status: 200, identity: { subject, scopes: [...new Set(scopes)], clientId: config.clientId } };
  } catch (error) {
    return { status: error instanceof TypeError ? 503 : 401 };
  }
}

export async function accessStatus(request: Request, env: Record<string, string | undefined> = process.env): Promise<number> {
  return (await authenticateMcpRequest(request, env)).status;
}
