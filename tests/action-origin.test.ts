import test from 'node:test';
import assert from 'node:assert/strict';
import { sameOriginActionRequest } from '../src/action-origin.ts';

test('account mutations accept only the canonical HTTPS origin and host', () => {
  assert.equal(sameOriginActionRequest('https://congres-mcp.example.com', 'congres-mcp.example.com', 'https://congres-mcp.example.com'), true);
  assert.equal(sameOriginActionRequest('https://CONGRES-MCP.example.com', 'CONGRES-MCP.example.com', 'https://congres-mcp.example.com'), true);
  assert.equal(sameOriginActionRequest('https://attacker.example', 'congres-mcp.example.com', 'https://congres-mcp.example.com'), false);
  assert.equal(sameOriginActionRequest('https://congres-mcp.example.com', 'attacker.example', 'https://congres-mcp.example.com'), false);
  assert.equal(sameOriginActionRequest(null, 'congres-mcp.example.com', 'https://congres-mcp.example.com'), false);
  assert.equal(sameOriginActionRequest('https://congres-mcp.example.com', null, 'https://congres-mcp.example.com'), false);
  assert.equal(sameOriginActionRequest('not a URL', 'congres-mcp.example.com', 'https://congres-mcp.example.com'), false);
});

test('local account mutation origin supports localhost only when explicitly configured', () => {
  assert.equal(sameOriginActionRequest('http://localhost:3000', 'localhost:3000', 'http://localhost:3000'), true);
  assert.equal(sameOriginActionRequest('http://localhost:3001', 'localhost:3001', 'http://localhost:3000'), false);
});
