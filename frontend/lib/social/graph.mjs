import { createHmac } from 'node:crypto';

const GRAPH_URL = 'https://graph.facebook.com';
const TIMEOUT_MS = 20000;

export class GraphError extends Error {
  constructor(message, { code = null, subcode = null, status = null, transient = false, uncertain = false } = {}) {
    super(message);
    this.name = 'GraphError';
    this.code = code;
    this.subcode = subcode;
    this.status = status;
    this.transient = transient;
    // La red pudo haber publicado aunque no nos llegó la confirmación.
    this.uncertain = uncertain;
  }
}

function readableMessage(error) {
  const code = Number(error.code);
  if (code === 190) return 'El acceso a Meta venció o fue revocado. Hay que generar un token nuevo.';
  if (code === 10 || (code >= 200 && code <= 299)) return `A la app le falta un permiso de Meta: ${error.message}`;
  if ([4, 17, 32, 613].includes(code)) return 'Meta limitó la cantidad de pedidos. Probá de nuevo en unos minutos.';
  return error.error_user_msg || error.message || 'Meta rechazó el pedido.';
}

/**
 * Llama a la Graph API. El token va en el encabezado, nunca en la dirección.
 * `publishes` marca los pedidos que dejan algo visible: si se corta la conexión,
 * no se sabe si salió, y el error queda como `uncertain`.
 */
export async function graphRequest(config, { method = 'GET', path, params = {}, token = config.token, publishes = false }, fetchImpl = globalThis.fetch) {
  const values = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) values.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  if (config.appSecret) {
    values.set('appsecret_proof', createHmac('sha256', config.appSecret).update(token).digest('hex'));
  }

  let url = `${GRAPH_URL}/${config.graphVersion}/${path}`;
  const init = { method, headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) };
  if (method === 'GET') {
    const query = values.toString();
    if (query) url += `?${query}`;
  } else {
    init.body = values;
  }

  let res;
  let json;
  try {
    res = await fetchImpl(url, init);
    json = await res.json().catch(() => null);
  } catch {
    throw new GraphError('No se pudo conectar con Meta.', { transient: true, uncertain: publishes });
  }

  if (json?.error) {
    throw new GraphError(readableMessage(json.error), {
      code: json.error.code ?? null,
      subcode: json.error.error_subcode ?? null,
      status: res.status,
      transient: Boolean(json.error.is_transient),
    });
  }
  if (!res.ok || !json) {
    throw new GraphError(`Meta respondió con un error (${res.status}).`, { status: res.status, transient: res.status >= 500, uncertain: publishes });
  }
  return json;
}
