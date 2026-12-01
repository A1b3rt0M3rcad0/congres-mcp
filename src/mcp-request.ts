export const MAX_MCP_REQUEST_BODY_BYTES = 4_000_000;

export async function boundMcpRequestBody(request: Request): Promise<Request | null> {
  if (request.method !== 'POST') return request;

  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_MCP_REQUEST_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }

  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: new Uint8Array(Buffer.concat(chunks)),
    signal: request.signal,
  });
}
