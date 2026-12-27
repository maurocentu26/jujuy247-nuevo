// Configuración de la publicación en redes. Sólo se lee en el servidor.

export const NETWORKS = Object.freeze([
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
]);

const DEFAULT_GRAPH_VERSION = 'v27.0';
const DEFAULT_ROLES = 'Administrator';

export function networkLabel(id) {
  return NETWORKS.find(network => network.id === id)?.label || id;
}

export function readSocialConfig(env = process.env) {
  const config = {
    // Publicar de verdad exige SOCIAL_DRY_RUN=0: si falta la variable, se simula.
    dryRun: String(env.SOCIAL_DRY_RUN ?? '').trim() !== '0',
    roles: String(env.SOCIAL_PUBLISH_ROLES || DEFAULT_ROLES).split(',').map(role => role.trim().toLowerCase()).filter(Boolean),
    graphVersion: env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION,
    token: env.META_SYSTEM_TOKEN || '',
    appSecret: env.META_APP_SECRET || '',
    pageId: env.META_PAGE_ID || '',
    igUserId: env.META_IG_USER_ID || '',
  };
  const accountIds = { facebook: config.pageId, instagram: config.igUserId };
  config.networks = NETWORKS.map(network => ({
    ...network,
    ready: config.dryRun || Boolean(config.token && accountIds[network.id]),
  }));
  return config;
}

export function canPublish(user, config) {
  const role = String(user?.role?.name || '').trim().toLowerCase();
  return Boolean(role) && config.roles.includes(role);
}

// Meta descarga las imágenes desde afuera: una dirección local no le sirve.
export function isPublicHttpsUrl(value) {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' && hostname !== 'localhost' && !/^(127|10|192\.168)\./.test(hostname) && !hostname.endsWith('.local');
  } catch {
    return false;
  }
}
