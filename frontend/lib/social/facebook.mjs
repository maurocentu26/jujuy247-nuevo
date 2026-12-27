import { GraphError, graphRequest } from './graph.mjs';

export function createFacebookPublisher(config, { fetchImpl } = {}) {
  let pageToken = null;

  // Publicar y comentar como la página exige el token de la página.
  async function getPageToken() {
    if (pageToken) return pageToken;
    const page = await graphRequest(config, { path: config.pageId, params: { fields: 'access_token' } }, fetchImpl);
    if (!page.access_token) throw new GraphError('El usuario del sistema no tiene acceso para publicar en la página de Facebook.');
    pageToken = page.access_token;
    return pageToken;
  }

  async function permalinkFor(id, token) {
    try {
      const post = await graphRequest(config, { path: id, params: { fields: 'permalink_url' }, token }, fetchImpl);
      return post.permalink_url || null;
    } catch {
      return null; // Ya está publicado: la falta del enlace no lo convierte en error.
    }
  }

  return {
    async publish({ imageUrls, caption }) {
      const token = await getPageToken();
      let id;
      if (imageUrls.length === 1) {
        const photo = await graphRequest(config, {
          method: 'POST', path: `${config.pageId}/photos`, params: { url: imageUrls[0], message: caption }, token, publishes: true,
        }, fetchImpl);
        id = photo.post_id || photo.id;
      } else {
        const photos = await Promise.all(imageUrls.map(url => graphRequest(config, {
          method: 'POST', path: `${config.pageId}/photos`, params: { url, published: false }, token,
        }, fetchImpl)));
        const params = { message: caption };
        photos.forEach((photo, index) => { params[`attached_media[${index}]`] = { media_fbid: photo.id }; });
        const post = await graphRequest(config, { method: 'POST', path: `${config.pageId}/feed`, params, token, publishes: true }, fetchImpl);
        id = post.id;
      }
      return { id, permalink: await permalinkFor(id, token) };
    },

    async comment({ postId, message }) {
      const token = await getPageToken();
      const comment = await graphRequest(config, {
        method: 'POST', path: `${postId}/comments`, params: { message }, token, publishes: true,
      }, fetchImpl);
      return { id: comment.id };
    },
  };
}
