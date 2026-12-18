'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { sameOriginActionRequest } from '../../../src/action-origin.ts';
import { linkCongresAccountForUser, unlinkCongresAccountForUser } from '../../../src/congres-account.ts';
import { getApplicationDatabase } from '../../../src/database.ts';
import { CongresV2Client } from '../../../src/congres-v2.ts';
import { getSignedInAppUser } from '../../../src/app-user.ts';
import { auth0AppConfiguration } from '../../../src/auth0.ts';

async function requireTrustedAction(): Promise<void> {
  const config = auth0AppConfiguration();
  const requestHeaders = await headers();
  if (!config || !sameOriginActionRequest(requestHeaders.get('origin'), requestHeaders.get('host'), config.appBaseUrl)) {
    redirect('/account/congres?result=invalid');
  }
}

async function requireCurrentUser() {
  let user;
  try {
    user = await getSignedInAppUser();
  } catch {
    redirect('/account/congres?result=unavailable');
  }
  if (!user) redirect('/');
  return user;
}

async function applicationDatabase() {
  try {
    return await getApplicationDatabase();
  } catch {
    redirect('/account/congres?result=unavailable');
  }
}

export async function linkCongresAccountAction(formData: FormData): Promise<void> {
  await requireTrustedAction();
  const user = await requireCurrentUser();
  const db = await applicationDatabase();
  const username = formData.get('username');
  const password = formData.get('password');
  const result = await linkCongresAccountForUser(db, user, {
    username: typeof username === 'string' ? username : '',
    password: typeof password === 'string' ? password : '',
  }, async (credentials) => {
    await new CongresV2Client(undefined, process.env, credentials).validateCredentials();
  });
  redirect(`/account/congres?result=${result}`);
}

export async function unlinkCongresAccountAction(): Promise<void> {
  await requireTrustedAction();
  const user = await requireCurrentUser();
  const db = await applicationDatabase();
  try {
    await unlinkCongresAccountForUser(db, user);
  } catch {
    redirect('/account/congres?result=unavailable');
  }
  redirect('/account/congres?result=unlinked');
}
