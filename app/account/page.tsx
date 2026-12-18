import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSignedInAppUser } from '../../src/app-user';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  let user;
  try {
    user = await getSignedInAppUser();
  } catch {
    return <main><h1>Minha conta</h1><p>Não foi possível carregar o perfil. Verifique a configuração segura do banco de dados.</p><p><Link href="/">Voltar</Link></p></main>;
  }
  if (!user) redirect('/');

  return <main>
    <h1>Minha conta</h1>
    <p>Conectado como {user.name ?? user.email ?? 'usuário Google'}.</p>
    <p>Conta Congres: {user.congresAccount.linked ? 'vinculada' : 'ainda não vinculada'}.</p>
    <p><Link href="/account/congres">Configurar conta Congres</Link></p>
    <p><Link href="/">Voltar</Link></p>
    <p><a href="/auth/logout">Sair</a></p>
  </main>;
}
