import 'server-only';
import type { Client } from '@libsql/client';
import { MCP_OAUTH_SCOPE, type McpAccessIdentity } from './access.ts';
import { getApplicationDatabase, getCongresCredentials } from './database.ts';
import type { McpUserRequestContext } from './mcp-request-context.ts';

export class McpAccountContextError extends Error {
  readonly code: 'not_linked' | 'unavailable';

  constructor(code: 'not_linked' | 'unavailable') {
    super(code === 'not_linked' ? 'No validated Congres account is linked.' : 'The linked Congres account is unavailable.');
    this.name = 'McpAccountContextError';
    this.code = code;
  }
}

export async function resolveMcpUserContext(
  identity: McpAccessIdentity,
  options: {
    database?: () => Promise<Client>;
    encryptionKey?: string;
  } = {},
): Promise<McpUserRequestContext> {
  if (!identity.subject || !identity.scopes.includes(MCP_OAUTH_SCOPE) || !identity.clientId) {
    throw new McpAccountContextError('unavailable');
  }

  let credentials;
  try {
    const db = await (options.database ?? getApplicationDatabase)();
    credentials = await getCongresCredentials(db, identity.subject, options.encryptionKey);
  } catch {
    throw new McpAccountContextError('unavailable');
  }
  if (!credentials) throw new McpAccountContextError('not_linked');

  return {
    ...identity,
    scopes: [...identity.scopes],
    congresCredentials: credentials,
  };
}
