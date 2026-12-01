import test from 'node:test';
import assert from 'node:assert/strict';
import { accessStatus, originStatus, oauthConfiguration } from '../src/access.ts';

const config = {
  MCP_OAUTH_ISSUER: 'https://tenant.auth0.com/',
  MCP_OAUTH_CLIENT_ID: 'example-client-id',
  MCP_RESOURCE_URI: 'https://mcp.example/api/mcp',
  MCP_ALLOWED_ORIGINS: 'https://trusted.example',
};
const req = (headers: Record<string, string> = {}) => new Request('https://mcp.example/api/mcp', { headers });

test('fails closed when OAuth configuration is missing', async () => assert.equal(await accessStatus(req(), {}), 503));
test('requires an OAuth access token', async () => assert.equal(await accessStatus(req(), config), 401));
test('rejects malformed OAuth access tokens', async () => assert.equal(await accessStatus(req({ authorization: 'Bearer invalid' }), config), 401));
test('denies unapproved origin', () => assert.equal(originStatus(req({ origin: 'https://evil.example' }), config), 403));
test('denies null origin', () => assert.equal(originStatus(req({ origin: 'null' }), config), 403));
test('allows approved origin through the origin check', () => assert.equal(originStatus(req({ origin: 'https://trusted.example' }), config), 200));
test('denies origin when allowlist is empty', () => assert.equal(originStatus(req({ origin: 'https://trusted.example' }), {}), 403));
test('publishes canonical OAuth resource metadata configuration', () => assert.deepEqual(oauthConfiguration(config), {
  issuer: 'https://tenant.auth0.com/',
  clientId: 'example-client-id',
  resource: 'https://mcp.example/api/mcp',
  metadataUrl: 'https://mcp.example/.well-known/oauth-protected-resource',
}));
