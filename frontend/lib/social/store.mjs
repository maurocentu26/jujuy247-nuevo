import { getDirectusUrl } from '../panel-auth.js';

const FIELDS = [
  'id', 'article', 'network', 'caption', 'comment', 'images', 'status', 'external_id', 'permalink', 'error', 'uncertain',
  'comment_status', 'comment_external_id', 'comment_error', 'attempts', 'dry_run', 'started_at', 'published_at', 'date_created', 'author',
].join(',');

export class StoreError extends Error {
  constructor(message, { code = '', status = 500 } = {}) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    this.status = status;
  }
}

/** Lee y escribe `social_posts` en Directus con la sesión de quien publica. */
export function createSocialStore(token, fetchImpl = globalThis.fetch) {
  async function api(method, path, body) {
    const res = await fetchImpl(getDirectusUrl(path), {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const code = json?.errors?.[0]?.extensions?.code || '';
      const message = res.status === 403
        ? 'Falta crear la tabla social_posts en Directus o tu rol no tiene permiso sobre ella.'
        : json?.errors?.[0]?.message || 'Directus no pudo guardar la publicación.';
      throw new StoreError(message, { code, status: res.status });
    }
    return json?.data;
  }

  const byFilter = (filter, extra = '') => `/items/social_posts?fields=${FIELDS}&filter=${encodeURIComponent(JSON.stringify(filter))}${extra}`;

  return {
    list: articleId => api('GET', byFilter({ article: { _eq: articleId } }, '&sort=-date_created,-id&limit=30')),
    async get(id) {
      return (await api('GET', byFilter({ id: { _eq: id } }, '&limit=1')))?.[0] || null;
    },
    async findByKey(key) {
      return (await api('GET', byFilter({ idempotency_key: { _eq: key } }, '&limit=1')))?.[0] || null;
    },
    create: data => api('POST', `/items/social_posts?fields=${FIELDS}`, data),
    update: (id, data) => api('PATCH', `/items/social_posts/${id}?fields=${FIELDS}`, data),
    // Toma el próximo intento de la fila. Actualizar con filtro no alcanza: Directus lee y después
    // escribe, y dos «Reintentar» a la vez pasarían los dos. La clave única la decide la base.
    async claim(row, data) {
      const attempts = row.attempts + 1;
      try {
        await api('POST', '/items/social_post_claims', { id: `${row.id}:${attempts}` });
      } catch (error) {
        if (error.code === 'RECORD_NOT_UNIQUE') return null;
        throw error;
      }
      return this.update(row.id, { ...data, attempts });
    },
  };
}
