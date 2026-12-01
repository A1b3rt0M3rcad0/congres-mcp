import test from 'node:test';
import assert from 'node:assert/strict';
import { boundMcpRequestBody, MAX_MCP_REQUEST_BODY_BYTES } from '../src/mcp-request.ts';

test('accepts a base64 file request above the previous limit within the 4 MB cap', async () => {
  const contentBase64 = Buffer.alloc(2_500_000, 65).toString('base64');
  assert.equal(contentBase64.length, 3_333_336);
  const body = JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'congres_upload_project_file', arguments: { contentBase64 } } });
  assert.ok(body.length > 65_536);
  assert.ok(body.length < MAX_MCP_REQUEST_BODY_BYTES);
  const request = new Request('https://mcp.example/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const bounded = await boundMcpRequestBody(request);
  assert.ok(bounded);
  assert.equal(await bounded.text(), body);
});

test('rejects MCP requests larger than the fixed 4 MB body cap', async () => {
  const request = new Request('https://mcp.example/api/mcp', { method: 'POST', body: 'x'.repeat(MAX_MCP_REQUEST_BODY_BYTES + 1) });
  assert.equal(await boundMcpRequestBody(request), null);
});

test('leaves non-POST requests unchanged', async () => {
  const request = new Request('https://mcp.example/api/mcp');
  assert.equal(await boundMcpRequestBody(request), request);
});
