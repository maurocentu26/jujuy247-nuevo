import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { canPublish, isPublicHttpsUrl, readSocialConfig } from '../lib/social/config.mjs';
import { defaultTexts, LIMITS, textProblem } from '../lib/social/captions.mjs';
import { graphRequest } from '../lib/social/graph.mjs';
import { createPublisher } from '../lib/social/publishers.mjs';

const LIVE = { SOCIAL_DRY_RUN: '0', META_SYSTEM_TOKEN: 'sys-token', META_PAGE_ID: 'page1', META_IG_USER_ID: 'ig1', META_GRAPH_VERSION: 'v27.0' };
const live = readSocialConfig(LIVE);

// Graph API simulada: `routes` asocia "MÉTODO ruta" con una respuesta o una función.
function fakeGraph(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace('/v27.0/', '');
    const params = Object.fromEntries(init.method === 'GET' ? searchParams : init.body);
    const call = { key: `${init.method} ${path}`, params, token: init.headers.Authorization.replace('Bearer ', ''), url };
    calls.push(call);
    const route = routes[call.key];
    if (route === undefined) throw new Error(`Pedido inesperado: ${call.key}`);
    const json = typeof route === 'function' ? route(call) : route;
    return { ok: !json.error, status: json.error ? 400 : 200, json: async () => json };
  };
  return { fetchImpl, calls };
}

test('sin SOCIAL_DRY_RUN=0 nunca se publica de verdad', () => {
  assert.equal(readSocialConfig({}).dryRun, true);
  assert.equal(readSocialConfig({ SOCIAL_DRY_RUN: 'false' }).dryRun, true);
  assert.equal(readSocialConfig({ SOCIAL_DRY_RUN: '' }).dryRun, true);
  assert.equal(live.dryRun, false);
});

test('en modo real una red sin credenciales queda deshabilitada', () => {
  const { networks } = readSocialConfig({ ...LIVE, META_IG_USER_ID: '' });
  assert.deepEqual(networks.map(({ id, ready }) => [id, ready]), [['facebook', true], ['instagram', false]]);
});

test('sólo publican los roles configurados, y por defecto el administrador', () => {
  const user = name => ({ role: { name } });
  assert.equal(canPublish(user('Administrator'), readSocialConfig({})), true);
  assert.equal(canPublish(user('Editor'), readSocialConfig({})), false);
  assert.equal(canPublish(user('editor'), readSocialConfig({ SOCIAL_PUBLISH_ROLES: 'Jefe, Editor' })), true);
  assert.equal(canPublish(null, readSocialConfig({})), false);
});

test('reconoce qué direcciones puede descargar Meta', () => {
  assert.equal(isPublicHttpsUrl('https://cms.example.com/assets/1'), true);
  for (const url of ['http://cms.example.com/a', 'https://localhost/a', 'https://127.0.0.1/a', 'https://192.168.0.4/a', 'nada']) {
    assert.equal(isPublicHttpsUrl(url), false, url);
  }
});

test('los textos sugeridos respetan los límites y llevan el enlace en el comentario', () => {
  const url = 'https://www.jujuy247.com.ar/noticias/nota';
  for (const network of ['facebook', 'instagram']) {
    const texts = defaultTexts(network, { title: 'Título', excerpt: 'palabra '.repeat(900) }, url);
    assert.ok(texts.caption.length <= LIMITS[network].caption);
    assert.match(texts.caption, /^Título\n\n/);
    assert.match(texts.caption, /primer comentario/);
    assert.ok(!texts.caption.includes(url));
    assert.ok(texts.comment.includes(url));
    assert.equal(textProblem(network, texts), '');
  }
});

test('avisa los textos que las redes rechazarían', () => {
  assert.match(textProblem('instagram', { caption: '  ', comment: '' }), /Escribí/);
  assert.match(textProblem('instagram', { caption: 'a'.repeat(2201), comment: '' }), /2200/);
  assert.match(textProblem('instagram', { caption: '#jujuy '.repeat(31), comment: '' }), /30 hashtags/);
  assert.match(textProblem('instagram', { caption: 'a', comment: 'b'.repeat(301) }), /300/);
  assert.equal(textProblem('facebook', { caption: '#jujuy '.repeat(31), comment: '' }), '');
});

test('el token viaja en el encabezado y se firma si hay clave de la app', async () => {
  const { fetchImpl, calls } = fakeGraph({ 'GET me': { id: '1' } });
  await graphRequest({ ...live, appSecret: 'secreto' }, { path: 'me' }, fetchImpl);
  assert.equal(calls[0].token, 'sys-token');
  assert.ok(!calls[0].url.includes('sys-token'));
  assert.equal(calls[0].params.appsecret_proof, createHmac('sha256', 'secreto').update('sys-token').digest('hex'));
});

test('los errores de Meta se explican y distinguen lo que quedó sin confirmar', async () => {
  const expired = fakeGraph({ 'GET me': { error: { code: 190, message: 'expired' } } });
  await assert.rejects(graphRequest(live, { path: 'me' }, expired.fetchImpl), error => /token nuevo/.test(error.message) && !error.uncertain);

  const offline = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(graphRequest(live, { method: 'POST', path: 'x/feed', publishes: true }, offline), { uncertain: true });
  await assert.rejects(graphRequest(live, { method: 'POST', path: 'x/media' }, offline), { uncertain: false });
});

test('Facebook: una placa se publica como la página y se comenta el post', async () => {
  const { fetchImpl, calls } = fakeGraph({
    'GET page1': { access_token: 'page-token' },
    'POST page1/photos': { id: 'photo1', post_id: 'page1_99' },
    'GET page1_99': { permalink_url: 'https://facebook.com/p/99' },
    'POST page1_99/comments': { id: 'c1' },
  });
  const publisher = createPublisher('facebook', live, { fetchImpl });
  assert.deepEqual(await publisher.publish({ imageUrls: ['https://cms/1'], caption: 'Hola' }), { id: 'page1_99', permalink: 'https://facebook.com/p/99' });
  assert.deepEqual(await publisher.comment({ postId: 'page1_99', message: 'Enlace' }), { id: 'c1' });
  const photo = calls.find(call => call.key === 'POST page1/photos');
  assert.deepEqual([photo.token, photo.params.url, photo.params.message], ['page-token', 'https://cms/1', 'Hola']);
  const comment = calls.find(call => call.key.endsWith('/comments'));
  assert.deepEqual([comment.token, comment.params.message], ['page-token', 'Enlace']);
  assert.equal(calls.filter(call => call.key === 'GET page1').length, 1);
});

test('Facebook: el carrusel sube las placas ocultas y las junta en orden', async () => {
  const { fetchImpl, calls } = fakeGraph({
    'GET page1': { access_token: 'page-token' },
    'POST page1/photos': call => ({ id: `foto-${call.params.url.slice(-1)}` }),
    'POST page1/feed': { id: 'page1_7' },
    'GET page1_7': { error: { code: 1, message: 'sin enlace' } },
  });
  const result = await createPublisher('facebook', live, { fetchImpl }).publish({ imageUrls: ['https://cms/1', 'https://cms/2'], caption: 'Hola' });
  assert.deepEqual(result, { id: 'page1_7', permalink: null });
  assert.ok(calls.filter(call => call.key === 'POST page1/photos').every(call => call.params.published === 'false'));
  const feed = calls.find(call => call.key === 'POST page1/feed').params;
  assert.equal(feed['attached_media[0]'], '{"media_fbid":"foto-1"}');
  assert.equal(feed['attached_media[1]'], '{"media_fbid":"foto-2"}');
});

test('Instagram: espera a que la imagen esté lista antes de publicar', async () => {
  let polls = 0;
  const { fetchImpl, calls } = fakeGraph({
    'GET ig1/content_publishing_limit': { data: [{ quota_usage: 3, config: { quota_total: 50 } }] },
    'POST ig1/media': { id: 'cont1' },
    'GET cont1': () => ({ status_code: (polls += 1) < 3 ? 'IN_PROGRESS' : 'FINISHED' }),
    'POST ig1/media_publish': { id: 'media1' },
    'GET media1': { permalink: 'https://instagram.com/p/1' },
    'POST media1/comments': { id: 'c1' },
  });
  const publisher = createPublisher('instagram', live, { fetchImpl, sleep: async () => {} });
  assert.deepEqual(await publisher.publish({ imageUrls: ['https://cms/1'], caption: 'Hola' }), { id: 'media1', permalink: 'https://instagram.com/p/1' });
  assert.equal(polls, 3);
  assert.deepEqual(await publisher.comment({ postId: 'media1', message: 'Enlace' }), { id: 'c1' });
  assert.equal(calls.find(call => call.key === 'POST ig1/media_publish').params.creation_id, 'cont1');
});

test('Instagram: el carrusel arma hijos sin texto y un contenedor con el orden dado', async () => {
  const { fetchImpl, calls } = fakeGraph({
    'GET ig1/content_publishing_limit': { data: [] },
    'POST ig1/media': call => ({ id: call.params.media_type === 'CAROUSEL' ? 'padre' : `hijo${call.params.image_url.slice(-1)}` }),
    'GET hijo1': { status_code: 'FINISHED' },
    'GET hijo2': { status_code: 'FINISHED' },
    'GET padre': { status_code: 'FINISHED' },
    'POST ig1/media_publish': { id: 'media2' },
    'GET media2': {},
  });
  await createPublisher('instagram', live, { fetchImpl, sleep: async () => {} }).publish({ imageUrls: ['https://cms/1', 'https://cms/2'], caption: 'Hola' });
  const containers = calls.filter(call => call.key === 'POST ig1/media').map(call => call.params);
  assert.deepEqual(containers.slice(0, 2).map(params => [params.is_carousel_item, params.caption]), [['true', undefined], ['true', undefined]]);
  assert.deepEqual(containers[2], { media_type: 'CAROUSEL', children: 'hijo1,hijo2', caption: 'Hola' });
});

test('Instagram: no publica con el cupo agotado, con error ni si la imagen no termina', async () => {
  const quota = fakeGraph({ 'GET ig1/content_publishing_limit': { data: [{ quota_usage: 50, config: { quota_total: 50 } }] } });
  await assert.rejects(createPublisher('instagram', live, { fetchImpl: quota.fetchImpl }).publish({ imageUrls: ['https://cms/1'], caption: 'a' }), /máximo de 50/);

  for (const [status, expected] of [['ERROR', /no pudo procesar/], ['IN_PROGRESS', /tardó demasiado/]]) {
    let clock = 0;
    const { fetchImpl, calls } = fakeGraph({
      'GET ig1/content_publishing_limit': { data: [] },
      'POST ig1/media': { id: 'cont1' },
      'GET cont1': { status_code: status },
    });
    const publisher = createPublisher('instagram', live, { fetchImpl, sleep: async ms => { clock += ms; }, now: () => clock });
    await assert.rejects(publisher.publish({ imageUrls: ['https://cms/1'], caption: 'a' }), error => expected.test(error.message) && !error.uncertain);
    assert.ok(!calls.some(call => call.key.endsWith('media_publish')));
  }
});

test('el modo simulado no hace ningún pedido', async () => {
  const fetchImpl = async () => { throw new Error('no debería llamar a la red'); };
  const publisher = createPublisher('facebook', readSocialConfig({ ...LIVE, SOCIAL_DRY_RUN: '1' }), { fetchImpl });
  assert.match((await publisher.publish({ imageUrls: ['x'], caption: 'a' })).id, /^simulado-/);
  assert.match((await publisher.comment({ postId: '1', message: 'a' })).id, /^simulado-/);
});
