#!/usr/bin/env node
// Diagnóstico de la conexión con Meta. Sólo lee: no publica nada ni muestra el token.
//
// Uso, con las variables META_* en .env.local:
//   node --env-file=.env.local scripts/social-check.mjs [--solo-facebook]

import { graphRequest } from '../lib/social/graph.mjs';
import { readSocialConfig } from '../lib/social/config.mjs';

const REQUIRED_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'pages_manage_engagement',
  'pages_read_user_content', // Meta lo declara dependencia de pages_manage_engagement.
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments',
];

const config = readSocialConfig();
let failures = 0;

async function check(label, run) {
  try {
    console.log(`✔ ${label}: ${await run()}`);
  } catch (error) {
    failures += 1;
    console.log(`✖ ${label}: ${error.message}`);
  }
}

// Con --solo-facebook no exige una cuenta de Instagram.
const onlyFacebook = process.argv.includes('--solo-facebook');
const requiredScopes = REQUIRED_SCOPES.filter(scope => !onlyFacebook || scope.startsWith('pages_'));

const missing = ['META_SYSTEM_TOKEN', 'META_PAGE_ID', ...(onlyFacebook ? [] : ['META_IG_USER_ID'])].filter(name => !process.env[name]);
if (missing.length) {
  console.error(`Faltan variables: ${missing.join(', ')}`);
  process.exit(1);
}

console.log(`Graph API ${config.graphVersion} · modo ${config.dryRun ? 'simulado' : 'REAL'}\n`);

await check('Token', async () => {
  const { data } = await graphRequest(config, { path: 'debug_token', params: { input_token: config.token } });
  if (!data?.is_valid) throw new Error('no es válido');
  const lacking = requiredScopes.filter(scope => !data.scopes?.includes(scope));
  if (lacking.length) throw new Error(`faltan permisos: ${lacking.join(', ')}`);
  return `${data.type}, ${data.expires_at ? `vence el ${new Date(data.expires_at * 1000).toLocaleDateString('es-AR')}` : 'sin vencimiento'}, permisos completos`;
});

await check('Página de Facebook', async () => {
  const page = await graphRequest(config, { path: config.pageId, params: { fields: 'name,access_token,instagram_business_account{id,username}' } });
  if (!page.access_token) throw new Error(`${page.name}: el usuario del sistema no puede publicar`);
  if (onlyFacebook) return page.name;
  const linked = page.instagram_business_account;
  // Se publica en Instagram con su propio identificador: si no están vinculados se avisa, y el control de abajo dice si hay acceso.
  if (linked?.id !== config.igUserId) {
    return `${page.name}. Atención: tiene vinculado ${linked ? `@${linked.username}` : 'ningún Instagram'}, no la cuenta configurada`;
  }
  return `${page.name}, vinculada a @${linked.username}`;
});

if (!onlyFacebook) await check('Instagram', async () => {
  const account = await graphRequest(config, { path: config.igUserId, params: { fields: 'username' } });
  const { data } = await graphRequest(config, { path: `${config.igUserId}/content_publishing_limit`, params: { fields: 'config,quota_usage' } });
  return `@${account.username}, ${data?.[0]?.quota_usage ?? '?'} de ${data?.[0]?.config?.quota_total ?? '?'} publicaciones en 24 h`;
});

console.log(failures ? `\n${failures} punto(s) para corregir.` : '\nTodo listo para publicar.');
process.exitCode = failures ? 1 : 0;
