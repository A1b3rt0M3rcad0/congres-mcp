import { AsyncLocalStorage } from 'node:async_hooks';
import type { CongresCredentials } from './database.ts';

export type McpUserRequestContext = {
  subject: string;
  scopes: readonly string[];
  clientId: string;
  congresCredentials: Readonly<CongresCredentials>;
};

const requestContext = new AsyncLocalStorage<McpUserRequestContext>();

export function currentMcpUserRequestContext(): McpUserRequestContext | undefined {
  return requestContext.getStore();
}

export function runWithMcpUserRequestContext<T>(context: McpUserRequestContext, callback: () => T): T {
  const scopedContext = Object.freeze({
    ...context,
    scopes: Object.freeze([...context.scopes]),
    congresCredentials: Object.freeze({ ...context.congresCredentials }),
  });
  return requestContext.run(scopedContext, callback);
}
