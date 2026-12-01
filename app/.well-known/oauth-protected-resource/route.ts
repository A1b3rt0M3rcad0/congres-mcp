import { MCP_OAUTH_SCOPE, oauthConfiguration } from '../../../src/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export async function GET(): Promise<Response> {
  const oauth = oauthConfiguration();
  if (!oauth) return new Response(null, { status: 503, headers });

  return Response.json({
    resource: oauth.resource,
    authorization_servers: [oauth.issuer],
    scopes_supported: [MCP_OAUTH_SCOPE],
    bearer_methods_supported: ['header'],
  }, { headers });
}
