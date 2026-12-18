import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Congres MCP', description: 'Acesso individual ao MCP do Congres.' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body style={{ fontFamily: 'Arial, sans-serif', margin: '0 auto', maxWidth: 720, padding: '3rem 1.5rem', lineHeight: 1.5 }}>{children}</body></html>;
}
