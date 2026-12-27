import { DIRECTUS_FILE_ID_RE } from '../media-url.mjs';
import { MAX_IMAGES, textProblem } from './captions.mjs';
import { isPublicHttpsUrl, networkLabel } from './config.mjs';

// Una fila que sigue «publicando» después de este tiempo quedó de un proceso cortado.
const STALE_MS = 3 * 60 * 1000;
const COMMENT_RETRY_MS = 3000;
const KEY_RE = /^[\w-]{8,80}$/;

function reply(status, json) {
  return { status, json };
}

function problem(status, error, code) {
  return reply(status, { error, ...(code ? { code } : {}) });
}

function errorText(error) {
  return String(error?.message || 'Error desconocido').slice(0, 1000);
}

function linksToLocal(text) {
  return /https?:\/\/(localhost|127\.0\.0\.1)/i.test(text || '');
}

export function isStale(row, now = Date.now()) {
  const started = Date.parse(row.started_at || '');
  return !Number.isFinite(started) || now - started > STALE_MS;
}

/** Qué se puede reintentar de una fila: 'post', 'comment' o null. */
export function retryTarget(row, now = Date.now()) {
  if (row.status === 'failed') return 'post';
  if (row.status === 'publishing') return isStale(row, now) ? 'post' : null;
  if (row.comment_status === 'failed') return 'comment';
  if (row.comment_status === 'pending') return isStale(row, now) ? 'comment' : null;
  return null;
}

/** Si el último intento quedó sin confirmar, reintentar puede duplicar lo publicado. */
export function needsConfirmation(row) {
  return Boolean(row.uncertain) || row.status === 'publishing' || (row.status === 'published' && row.comment_status === 'pending');
}

async function save(store, id, data) {
  try {
    return await store.update(id, data);
  } catch {
    // Perder este dato dejaría un post publicado sin registro: se insiste una vez.
    return store.update(id, data);
  }
}

async function sendComment({ row, publisher, store, sleep }) {
  try {
    let comment;
    try {
      comment = await publisher.comment({ postId: row.external_id, message: row.comment });
    } catch (error) {
      if (!error.transient || error.uncertain) throw error;
      await sleep(COMMENT_RETRY_MS);
      comment = await publisher.comment({ postId: row.external_id, message: row.comment });
    }
    return save(store, row.id, { comment_status: 'published', comment_external_id: comment.id, comment_error: null, uncertain: false });
  } catch (error) {
    return save(store, row.id, { comment_status: 'failed', comment_error: errorText(error), uncertain: Boolean(error.uncertain) });
  }
}

async function sendPost({ row, publisher, store, sleep, assetUrl, now }) {
  let result;
  try {
    result = await publisher.publish({ imageUrls: row.images.map(assetUrl), caption: row.caption });
  } catch (error) {
    return save(store, row.id, { status: 'failed', error: errorText(error), uncertain: Boolean(error.uncertain) });
  }
  const published = await save(store, row.id, {
    status: 'published',
    external_id: result.id,
    permalink: result.permalink,
    error: null,
    uncertain: false,
    published_at: new Date(now()).toISOString(),
  });
  return row.comment ? sendComment({ row: { ...row, ...published, external_id: result.id }, publisher, store, sleep }) : published;
}

/**
 * Publica una noticia en una red. Los accesos externos llegan por `deps`:
 * store, publisherFor(red), loadArticle(id), checkImage(url), assetUrl(id), sleep, now.
 */
export async function createSocialPost(body, { config, author = '', deps }) {
  const { store, publisherFor, loadArticle, checkImage, assetUrl, sleep, now = Date.now } = deps;
  const network = config.networks.find(item => item.id === body?.network);
  if (!network) return problem(400, 'Elegí una red válida.');
  if (!network.ready) return problem(400, `Falta configurar ${network.label} en el servidor.`);
  if (!KEY_RE.test(body.key || '')) return problem(400, 'Falta la clave de la publicación.');

  const images = Array.isArray(body.images) ? body.images : [];
  if (!images.length || images.length > MAX_IMAGES) return problem(400, `La publicación lleva entre 1 y ${MAX_IMAGES} placas.`);
  if (!images.every(id => typeof id === 'string' && DIRECTUS_FILE_ID_RE.test(id))) return problem(400, 'Hay una placa inválida.');

  const caption = String(body.caption || '').trim();
  const comment = String(body.comment || '').trim();
  const invalidText = textProblem(network.id, { caption, comment });
  if (invalidText) return problem(400, invalidText);

  const article = await loadArticle(body.article);
  if (!article) return problem(404, 'No encontramos la noticia.');
  if (article.status !== 'published') return problem(400, 'Publicá la noticia en el diario antes de llevarla a las redes: el enlace tiene que funcionar.');

  if (!config.dryRun) {
    if (!images.every(id => isPublicHttpsUrl(assetUrl(id)))) return problem(400, 'Meta no puede descargar las placas desde este servidor: hace falta un Directus público con HTTPS.');
    if (linksToLocal(caption) || linksToLocal(comment)) return problem(400, 'El enlace apunta a esta computadora y no al diario.');
  }

  const existing = await store.findByKey(body.key);
  if (existing) return reply(200, { data: existing });
  if (!config.dryRun && !body.again) {
    const previous = await store.list(article.id);
    if (previous.some(row => row.network === network.id && row.status !== 'failed' && !row.dry_run)) {
      return problem(409, `Esta noticia ya se publicó en ${network.label}.`, 'already_published');
    }
  }

  for (const id of images) {
    const imageProblem = await checkImage(assetUrl(id));
    if (imageProblem) return problem(400, imageProblem);
  }

  let row;
  try {
    row = await store.create({
      article: article.id,
      network: network.id,
      caption,
      comment: comment || null,
      images,
      status: 'publishing',
      comment_status: comment ? 'pending' : 'none',
      attempts: 1,
      dry_run: config.dryRun,
      author: author || null,
      uncertain: false,
      started_at: new Date(now()).toISOString(),
      idempotency_key: body.key,
    });
  } catch (error) {
    if (error.code !== 'RECORD_NOT_UNIQUE') throw error;
    return reply(200, { data: await store.findByKey(body.key) });
  }

  const data = await sendPost({ row: { ...row, images, caption, comment }, publisher: publisherFor(network.id), store, sleep, assetUrl, now });
  return reply(201, { data });
}

export async function retrySocialPost(id, body, { config, deps }) {
  const { store, publisherFor, assetUrl, sleep, now = Date.now } = deps;
  const row = await store.get(id);
  if (!row) return problem(404, 'No encontramos esa publicación.');
  const target = retryTarget(row, now());
  if (!target) return problem(409, 'Esta publicación no tiene nada para reintentar.', 'nothing_to_retry');
  if (Boolean(row.dry_run) !== config.dryRun) {
    return problem(409, row.dry_run ? 'Fue una simulación: publicala de nuevo desde el estudio.' : 'El panel está en modo simulado.', 'mode_changed');
  }
  if (!config.networks.find(item => item.id === row.network)?.ready) return problem(400, `Falta configurar ${networkLabel(row.network)} en el servidor.`);
  if (needsConfirmation(row) && !body?.confirmed) {
    return problem(409, `No sabemos si el último intento salió. Revisá ${networkLabel(row.network)} antes de reintentar para no duplicarlo.`, 'uncertain');
  }

  const claimed = await store.claim(row, {
    started_at: new Date(now()).toISOString(),
    ...(target === 'post' ? { status: 'publishing', error: null } : { comment_status: 'pending', comment_error: null }),
  });
  if (!claimed) return problem(409, 'Ya hay otro intento en curso.', 'busy');

  const context = { row: { ...row, ...claimed }, publisher: publisherFor(row.network), store, sleep, assetUrl, now };
  const data = target === 'post' ? await sendPost(context) : await sendComment(context);
  return reply(200, { data });
}
