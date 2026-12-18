export function sameOriginActionRequest(origin: string | null, host: string | null, canonicalOrigin: string): boolean {
  if (!origin || !host) return false;
  try {
    const canonical = new URL(canonicalOrigin);
    const requestOrigin = new URL(origin);
    return requestOrigin.origin === canonical.origin && host.trim().toLowerCase() === canonical.host.toLowerCase();
  } catch {
    return false;
  }
}
