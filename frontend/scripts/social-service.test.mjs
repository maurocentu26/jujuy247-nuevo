import test from 'node:test';
import assert from 'node:assert/strict';
import { readSocialConfig } from '../lib/social/config.mjs';
import { GraphError } from '../lib/social/graph.mjs';
import { createSocialPost, needsConfirmation, retrySocialPost, retryTarget } from '../lib/social/service.mjs';
import { createSocialStore } from '../lib/social/store.mjs';

const IMAGE = '11111111-2222-3333-4444-555555555555';
const NOW = Date.parse('2026-12-25T15:00:00Z');
const liveConfig = readSocialConfig({ SOCIAL_DRY_RUN: '0', META_SYSTEM_TOKEN: 't', META_PAGE_ID: 'p', META_IG_USER_ID: 'i' });
const body = { article: 5, network: 'facebook', caption: 'Texto', comment: 'Leé: https://www.jujuy247.com.ar/noticias/x', images: [IMAGE], key: 'clave-0001' };

function memoryStore(rows = []) {
  return {
    rows,
    list: async articleId => rows.filter(row => row.article === articleId),
    get: async id => rows.find(row => String(row.id) === String(id)) || null,
    findByKey: async key => rows.find(row => row.idempotency_key === key) || null,
    create: async data => { const row = { id: rows.length + 1, ...data }; rows.push(row); return { ...row }; },
    update: async (id, data) => ({ ...Object.assign(rows.find(row => row.id === id), data) }),
    claim: async (row, data) => {
      const current = rows.find(item => item.id === row.id && item.attempts === row.attempts);
      return current ? { ...Object.assign(current, data, { attempts: row.attempts + 1 }) } : null;
    },
  };
}

function setup({ config = liveConfig, rows = [], publish, comment, article = { id: 5, status: 'published', slug: 'x' }, ...overrides } = {}) {
  const log = [];
  const store = memoryStore(rows);
  const publisher = {
    publish: async input => { log.push(['publish', input]); return publish ? publish(input) : { id: 'post1', permalink: 'https://fb/1' }; },
    comment: async input => { log.push(['comment', input]); return comment ? comment(input) : { id: 'com1' }; },
  };
  const deps = {
    store,
    publisherFor: () => publisher,
    loadArticle: async () => article,
    checkImage: async () => '',
    assetUrl: id => `https://cms.example.com/assets/${id}`,
    sleep: async () => {},
    now: () => NOW,
    ...overrides,
  };
  return { context: { config, deps }, store, log };
}

test('publica la placa y después el enlace en el primer comentario', async () => {
  const { context, store, log } = setup();
  const { status, json } = await createSocialPost(body, context);
  assert.equal(status, 201);
  assert.deepEqual(log, [
    ['publish', { imageUrls: [`https://cms.example.com/assets/${IMAGE}`], caption: 'Texto' }],
    ['comment', { postId: 'post1', message: body.comment }],
  ]);
  assert.equal(json.data.status, 'published');
  assert.equal(json.data.comment_status, 'published');
  assert.equal(store.rows[0].external_id, 'post1');
  assert.equal(store.rows[0].dry_run, false);
});

test('sin comentario publica sólo la placa', async () => {
  const { context, log } = setup();
  const { json } = await createSocialPost({ ...body, comment: '' }, context);
  assert.deepEqual(log.map(([name]) => name), ['publish']);
  assert.equal(json.data.comment_status, 'none');
});

test('la misma clave no publica dos veces', async () => {
  const { context, log } = setup();
  await createSocialPost(body, context);
  const repeated = await createSocialPost(body, context);
  assert.equal(repeated.status, 200);
  assert.equal(log.filter(([name]) => name === 'publish').length, 1);
});

test('si dos pedidos llegan a la vez, la clave única frena al segundo', async () => {
  const { context, store, log } = setup();
  const winner = { id: 9, idempotency_key: body.key };
  let reads = 0;
  store.findByKey = async () => ((reads += 1) === 1 ? null : winner);
  store.create = async () => { throw Object.assign(new Error('dup'), { code: 'RECORD_NOT_UNIQUE' }); };
  const { status, json } = await createSocialPost(body, context);
  assert.deepEqual([status, json.data, log.length], [200, winner, 0]);
});

test('avisa antes de repetir una noticia en la misma red', async () => {
  const rows = [{ id: 1, article: 5, network: 'facebook', status: 'published', dry_run: false }];
  const { context, log } = setup({ rows });
  const blocked = await createSocialPost(body, context);
  assert.deepEqual([blocked.status, blocked.json.code, log.length], [409, 'already_published', 0]);
  assert.equal((await createSocialPost({ ...body, again: true }, context)).status, 201);
});

test('una simulación o un intento fallido no cuentan como publicados', async () => {
  const rows = [
    { id: 1, article: 5, network: 'facebook', status: 'published', dry_run: true },
    { id: 2, article: 5, network: 'facebook', status: 'failed', dry_run: false },
  ];
  assert.equal((await createSocialPost(body, setup({ rows }).context)).status, 201);
});

test('rechaza lo que no se puede publicar sin llamar a la red', async () => {
  const cases = [
    [{ network: 'tiktok' }, {}, /red válida/],
    [{ images: [] }, {}, /entre 1 y 20/],
    [{ images: ['../users'] }, {}, /placa inválida/],
    [{ caption: '' }, {}, /Escribí el texto/],
    [{ key: 'x' }, {}, /clave/],
    [{}, { article: null }, /No encontramos/],
    [{}, { article: { id: 5, status: 'draft' } }, /Publicá la noticia/],
    [{}, { assetUrl: id => `http://localhost:8055/assets/${id}` }, /Directus público/],
    [{ comment: 'http://localhost:3001/noticias/x' }, {}, /esta computadora/],
    [{}, { checkImage: async () => 'Las placas tienen que ser JPEG.' }, /JPEG/],
    [{}, { config: readSocialConfig({ SOCIAL_DRY_RUN: '0' }) }, /Falta configurar Facebook/],
  ];
  for (const [change, options, expected] of cases) {
    const { context, store, log } = setup(options);
    const { status, json } = await createSocialPost({ ...body, ...change }, context);
    assert.ok(status >= 400, String(expected));
    assert.match(json.error, expected);
    assert.deepEqual([store.rows.length, log.length], [0, 0]);
  }
});

test('si falla el comentario, el post queda publicado y sólo se reintenta el comentario', async () => {
  let works = false;
  const { context, store, log } = setup({ comment: () => { if (!works) throw new GraphError('Falta permiso'); return { id: 'com2' }; } });
  const { json } = await createSocialPost(body, context);
  assert.deepEqual([json.data.status, json.data.comment_status, json.data.comment_error], ['published', 'failed', 'Falta permiso']);

  works = true;
  const retried = await retrySocialPost(1, {}, context);
  assert.equal(retried.json.data.comment_status, 'published');
  assert.equal(log.filter(([name]) => name === 'publish').length, 1);
  assert.equal(store.rows[0].comment_external_id, 'com2');
});

test('un tropiezo pasajero del comentario se reintenta solo; uno sin confirmar no', async () => {
  let calls = 0;
  const flaky = setup({ comment: () => { if ((calls += 1) === 1) throw new GraphError('pasajero', { transient: true }); return { id: 'c' }; } });
  assert.equal((await createSocialPost(body, flaky.context)).json.data.comment_status, 'published');

  const unknown = setup({ comment: () => { throw new GraphError('sin conexión', { transient: true, uncertain: true }); } });
  const { json } = await createSocialPost(body, unknown.context);
  assert.deepEqual([json.data.comment_status, json.data.uncertain], ['failed', true]);
  assert.equal(unknown.log.filter(([name]) => name === 'comment').length, 1);
});

test('un post sin confirmar pide revisar la red antes de reintentar', async () => {
  let offline = true;
  const { context, log } = setup({ publish: () => { if (offline) throw new GraphError('sin conexión', { uncertain: true }); return { id: 'post2', permalink: null }; } });
  await createSocialPost(body, context);
  const blocked = await retrySocialPost(1, {}, context);
  assert.deepEqual([blocked.status, blocked.json.code], [409, 'uncertain']);
  assert.equal(log.length, 1);

  offline = false;
  const confirmed = await retrySocialPost(1, { confirmed: true }, context);
  assert.deepEqual([confirmed.json.data.status, confirmed.json.data.comment_status], ['published', 'published']);
});

test('dos reintentos a la vez publican una sola vez', async () => {
  const rows = [{ id: 1, article: 5, network: 'facebook', status: 'failed', attempts: 1, images: [IMAGE], caption: 'a', dry_run: false }];
  const { context, log } = setup({ rows });
  const results = await Promise.all([retrySocialPost(1, {}, context), retrySocialPost(1, {}, context)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  assert.equal(log.length, 1);
});

test('una simulación no se reintenta en modo real', async () => {
  const rows = [{ id: 1, article: 5, network: 'facebook', status: 'failed', attempts: 1, images: [IMAGE], dry_run: true }];
  const { context, log } = setup({ rows });
  assert.equal((await retrySocialPost(1, {}, context)).json.code, 'mode_changed');
  assert.equal(log.length, 0);
});

test('distingue qué quedó pendiente de cada fila', () => {
  const recent = new Date(NOW - 10_000).toISOString();
  const old = new Date(NOW - 10 * 60_000).toISOString();
  assert.equal(retryTarget({ status: 'failed' }, NOW), 'post');
  assert.equal(retryTarget({ status: 'publishing', started_at: recent }, NOW), null);
  assert.equal(retryTarget({ status: 'publishing', started_at: old }, NOW), 'post');
  assert.equal(retryTarget({ status: 'published', comment_status: 'failed' }, NOW), 'comment');
  assert.equal(retryTarget({ status: 'published', comment_status: 'pending', started_at: old }, NOW), 'comment');
  assert.equal(retryTarget({ status: 'published', comment_status: 'published' }, NOW), null);
  assert.equal(needsConfirmation({ status: 'publishing' }), true);
  assert.equal(needsConfirmation({ status: 'failed', uncertain: false }), false);
});

test('el reintento se reserva con una clave única y actualiza la fila sólo si la consiguió', async () => {
  const calls = [];
  const taken = new Set();
  const store = createSocialStore('t', async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(init.method);
    if (init.method === 'POST') {
      if (taken.has(body.id)) return { ok: false, status: 400, json: async () => ({ errors: [{ extensions: { code: 'RECORD_NOT_UNIQUE' } }] }) };
      taken.add(body.id);
      return { ok: true, status: 204, json: async () => { throw new Error('sin cuerpo'); } };
    }
    return { ok: true, status: 200, json: async () => ({ data: { id: 7, ...body } }) };
  });
  const row = { id: 7, attempts: 1 };
  assert.deepEqual(await store.claim(row, { status: 'publishing' }), { id: 7, status: 'publishing', attempts: 2 });
  assert.equal(await store.claim(row, { status: 'publishing' }), null);
  assert.deepEqual([[...taken], calls], [['7:2'], ['POST', 'PATCH', 'POST']]);
});

test('el historial usa la sesión del editor y explica la falta de permisos', async () => {
  const calls = [];
  const denied = createSocialStore('token-editor', async (url, init) => {
    calls.push({ url, init });
    return { ok: false, status: 403, json: async () => ({ errors: [{ extensions: { code: 'FORBIDDEN' } }] }) };
  });
  await assert.rejects(denied.list(5), /tabla social_posts/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer token-editor');
  assert.match(calls[0].url, /\/items\/social_posts\?/);
});
