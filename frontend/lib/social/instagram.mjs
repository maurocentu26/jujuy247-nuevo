import { GraphError, graphRequest } from './graph.mjs';

const POLL_MS = 2000;
const WAIT_LIMIT_MS = 35000;

export function createInstagramPublisher(config, { fetchImpl, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now } = {}) {
  const call = options => graphRequest(config, options, fetchImpl);

  async function assertQuota() {
    let usage;
    try {
      const json = await call({ path: `${config.igUserId}/content_publishing_limit`, params: { fields: 'config,quota_usage' } });
      usage = json.data?.[0];
    } catch (error) {
      if (error.code === 190) throw error;
      return; // Si el cupo no se puede leer, decide Instagram al publicar.
    }
    const total = usage?.config?.quota_total;
    if (total && usage.quota_usage >= total) {
      throw new GraphError(`Instagram llegó al máximo de ${total} publicaciones en 24 horas.`);
    }
  }

  async function createContainer(params) {
    const container = await call({ method: 'POST', path: `${config.igUserId}/media`, params });
    return container.id;
  }

  async function waitUntilReady(id, deadline) {
    for (;;) {
      const { status_code: code, status } = await call({ path: id, params: { fields: 'status_code,status' } });
      if (code === 'FINISHED') return;
      if (code === 'ERROR' || code === 'EXPIRED') {
        throw new GraphError(`Instagram no pudo procesar la imagen${status ? `: ${status}` : '.'}`);
      }
      if (now() >= deadline) throw new GraphError('Instagram tardó demasiado en procesar la imagen. No se publicó: podés reintentar.', { transient: true });
      await sleep(POLL_MS);
    }
  }

  return {
    async publish({ imageUrls, caption }) {
      await assertQuota();
      const deadline = now() + WAIT_LIMIT_MS;
      let creationId;
      if (imageUrls.length === 1) {
        creationId = await createContainer({ image_url: imageUrls[0], caption });
      } else {
        const children = await Promise.all(imageUrls.map(url => createContainer({ image_url: url, is_carousel_item: true })));
        await Promise.all(children.map(id => waitUntilReady(id, deadline)));
        creationId = await createContainer({ media_type: 'CAROUSEL', children: children.join(','), caption });
      }
      await waitUntilReady(creationId, deadline);

      const media = await call({ method: 'POST', path: `${config.igUserId}/media_publish`, params: { creation_id: creationId }, publishes: true });
      let permalink = null;
      try {
        permalink = (await call({ path: media.id, params: { fields: 'permalink' } })).permalink || null;
      } catch {
        // Ya está publicado: la falta del enlace no lo convierte en error.
      }
      return { id: media.id, permalink };
    },

    async comment({ postId, message }) {
      const comment = await call({ method: 'POST', path: `${postId}/comments`, params: { message }, publishes: true });
      return { id: comment.id };
    },
  };
}
