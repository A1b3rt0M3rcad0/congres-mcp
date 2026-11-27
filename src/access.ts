import { createHash, timingSafeEqual } from 'node:crypto';
const digest = (value: string) => createHash('sha256').update(value).digest();
export function accessStatus(request: Request, env: Record<string, string | undefined> = process.env): number {
  const secret = env.MCP_ACCESS_TOKEN;
  if (!secret || secret.length < 32) return 503;
  const origin = request.headers.get('origin');
  const allowed = (env.MCP_ALLOWED_ORIGINS ?? '').split(',').map(v => v.trim()).filter(Boolean);
  if (origin !== null && !allowed.includes(origin)) return 403;
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !timingSafeEqual(digest(auth.slice(7)), digest(secret))) return 401;
  return 200;
}
