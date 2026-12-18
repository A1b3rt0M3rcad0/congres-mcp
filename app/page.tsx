import { auth0Configured, getAuth0Client } from '../src/auth0';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (!auth0Configured()) {
    return <main><h1>Congres MCP</h1><p>O login Google ainda não foi configurado neste ambiente.</p></main>;
  }
  const session = await getAuth0Client().getSession();
  if (!session) {
    return <main>
      <h1>Congres MCP</h1>
      <p>Entre com sua conta Google para vincular sua conta Congres e usar o MCP com sua própria identidade.</p>
      <a href="/auth/login">Entrar com Google</a>
    </main>;
  }
  return <main>
    <h1>Congres MCP</h1>
    <p>Conectado como {session.user.name ?? session.user.email ?? 'usuário Google'}.</p>
    <p><a href="/account">Minha conta</a></p>
    <p><a href="/auth/logout">Sair</a></p>
  </main>;
}
