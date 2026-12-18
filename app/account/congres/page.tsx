import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSignedInAppUser } from '../../../src/app-user';
import { linkCongresAccountAction, unlinkCongresAccountAction } from './actions';

export const dynamic = 'force-dynamic';

const resultMessages: Record<string, string> = {
  linked: 'A conta Congres foi validada e vinculada.',
  invalid: 'Não foi possível validar essa combinação de usuário e senha do Congres.',
  limited: 'Você atingiu o limite de tentativas. Aguarde 15 minutos antes de tentar novamente.',
  unavailable: 'Não foi possível validar a conta agora. Tente novamente mais tarde.',
  unlinked: 'A conta Congres foi desvinculada deste usuário Google.',
};

type PageProps = { searchParams: Promise<{ result?: string | string[] }> };

export default async function CongresAccountPage({ searchParams }: PageProps) {
  let user;
  try {
    user = await getSignedInAppUser();
  } catch {
    return <main><h1>Conta Congres</h1><p>Não foi possível carregar o perfil. Verifique a configuração segura do banco de dados.</p><p><Link href="/account">Voltar para minha conta</Link></p></main>;
  }
  if (!user) redirect('/');
  const params = await searchParams;
  const resultKey = Array.isArray(params.result) ? '' : params.result ?? '';
  const resultMessage = resultMessages[resultKey];

  return <main>
    <h1>Conta Congres</h1>
    <p>Conta Google: {user.name ?? user.email ?? 'usuário autenticado'}.</p>
    {resultMessage ? <p role="status">{resultMessage}</p> : null}
    {user.congresAccount.linked
      ? <p>Conta Congres vinculada e validada{user.congresAccount.validatedAt ? ` em ${new Date(user.congresAccount.validatedAt).toLocaleString('pt-BR')}` : ''}.</p>
      : <p>Nenhuma conta Congres vinculada.</p>}
    <form action={linkCongresAccountAction}>
      <h2>{user.congresAccount.linked ? 'Substituir conta Congres' : 'Vincular conta Congres'}</h2>
      <p>As credenciais são validadas no Congres e armazenadas cifradas. Elas não são exibidas nem retornadas ao MCP.</p>
      <p><label htmlFor="username">Usuário Congres</label><br /><input id="username" name="username" type="text" autoComplete="username" maxLength={256} required /></p>
      <p><label htmlFor="password">Senha Congres</label><br /><input id="password" name="password" type="password" autoComplete="current-password" maxLength={1024} required /></p>
      <button type="submit">Validar e vincular</button>
    </form>
    {user.congresAccount.linked
      ? <form action={unlinkCongresAccountAction}><button type="submit">Desvincular conta Congres</button></form>
      : null}
    <p><Link href="/account">Voltar para minha conta</Link></p>
  </main>;
}
