import { NextResponse, type NextRequest } from 'next/server.js';
import { auth0Configured, getAuth0Client } from './src/auth0.ts';

export async function proxy(request: NextRequest): Promise<Response> {
  if (!auth0Configured()) {
    const path = request.nextUrl.pathname;
    if (path.startsWith('/auth/') || path === '/account' || path.startsWith('/account/')) {
      return new Response('Google login is not configured.', {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    return NextResponse.next();
  }
  return getAuth0Client().middleware(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
};
