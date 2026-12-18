import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuth0Client } from '../../../src/auth0';

export const dynamic = 'force-dynamic';

export default async function CongresAccountPage() {
  const session = await getAuth0Client().getSession();
  if (!session) redirect('/');
  return <main>
    <h1>Conta Congres</h1>
    <p>Você entrou como {session.user.name ?? session.user.email ?? 'usuário Google'}.</p>
    <p>A vinculação e validação da conta Congres será adicionada na etapa seguinte.</p>
    <p><Link href="/account">Voltar para minha conta</Link></p>
  </main>;
}
