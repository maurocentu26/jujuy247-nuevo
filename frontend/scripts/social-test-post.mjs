#!/usr/bin/env node
// Publicación REAL de prueba con el mismo código del panel: placa(s) y enlace en el primer comentario.
// No usa Directus ni deja registro. Se niega a publicar en las cuentas del medio.
//
//   node --env-file=.env.social-test.local scripts/social-test-post.mjs --red=facebook \
//     --imagen=https://… [--imagen=https://…] --enlace=https://… --publicar
//
// Con --comentar=<id> no publica: sólo agrega el comentario a una publicación de prueba ya hecha.
// Sin --publicar sólo muestra lo que haría.

import { createPublisher } from '../lib/social/publishers.mjs';
import { NETWORKS, isPublicHttpsUrl, networkLabel, readSocialConfig } from '../lib/social/config.mjs';

const MEDIA_ACCOUNTS = ['335738150328452', '17841470047975741'];

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const values = name => args.filter(arg => arg.startsWith(`--${name}=`)).map(arg => arg.slice(name.length + 3));
const network = values('red')[0];
const imageUrls = values('imagen');
const link = values('enlace')[0];
const existing = values('comentar')[0];

const config = { ...readSocialConfig(), dryRun: false };
const accountId = network === 'instagram' ? config.igUserId : config.pageId;

if (!NETWORKS.some(item => item.id === network)) fail('Indicá --red=facebook o --red=instagram.');
if (!config.token || !accountId) fail(`Falta META_SYSTEM_TOKEN o el identificador de la cuenta de ${networkLabel(network)}.`);
if (MEDIA_ACCOUNTS.includes(config.pageId) || MEDIA_ACCOUNTS.includes(config.igUserId)) fail('Las variables apuntan a las cuentas de Jujuy247: este script es sólo para cuentas de prueba.');
if (!existing && (!imageUrls.length || !imageUrls.every(isPublicHttpsUrl))) fail('Cada --imagen tiene que ser una dirección https pública.');
if (!isPublicHttpsUrl(link)) fail('--enlace tiene que ser una dirección https pública.');

const caption = 'Prueba técnica de publicación automática.';
const comment = `Enlace de prueba: ${link}`;
console.log(`${networkLabel(network)} ${accountId} · ${existing ? `sólo comentar en ${existing}` : `${imageUrls.length} imagen(es)\nTexto: ${caption}`}\nPrimer comentario: ${comment}\n`);

if (!args.includes('--publicar')) {
  console.log('No se publicó nada. Agregá --publicar para hacerlo de verdad.');
  process.exit(0);
}

try {
  const publisher = createPublisher(network, config);
  const post = existing ? { id: existing } : await publisher.publish({ imageUrls, caption });
  if (!existing) console.log(`✔ Publicado: ${post.id} ${post.permalink || ''}`);
  const { id } = await publisher.comment({ postId: post.id, message: comment });
  console.log(`✔ Comentario: ${id}`);
} catch (error) {
  fail(error.message);
}
