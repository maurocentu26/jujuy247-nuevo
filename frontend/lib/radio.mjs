// Lógica de la radio que no depende del navegador. El reproductor está en app/components/radio/.

const DEFAULT_NAME = 'Radio Cadena Digital';
const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000];
const MAX_RETRIES = 8; // Cerca de un minuto y medio antes de avisar que no se pudo.

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Una página HTTPS no puede reproducir audio HTTP: sólo se acepta para probar en la PC.
function playableUrl(value) {
  try {
    const url = new URL(text(value));
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.href : '';
  } catch {
    return '';
  }
}

/** Devuelve null si no hay un stream válido: el portal queda como si la radio no existiera. */
export function readRadioConfig({ streamUrl, nowPlayingUrl, name } = {}) {
  const stream = playableUrl(streamUrl);
  if (!stream) return null;
  return { streamUrl: stream, nowPlayingUrl: playableUrl(nowPlayingUrl), name: text(name) || DEFAULT_NAME };
}

/** Dirección nueva en cada conexión, para entrar al vivo y no a un audio guardado. */
export function freshStreamUrl(streamUrl, now = Date.now()) {
  const url = new URL(streamUrl);
  url.searchParams.set('t', String(now));
  return url.href;
}

/** Espera antes del reintento número `attempt` (desde 0), o null si ya no hay que insistir. */
export function retryDelay(attempt) {
  if (attempt >= MAX_RETRIES) return null;
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
}

/** Lee el "sonando ahora" de AzuraCast. Devuelve null si la respuesta no sirve. */
export function normalizeNowPlaying(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const { live, now_playing: current } = json;
  if (!live && !current) return null;
  const isLive = live?.is_live === true;
  // Si quien conduce no informa el tema, AzuraCast repite el último de la playlist: `streamer` viene vacío.
  // Y sin música cargada manda un tema de relleno llamado "Station Offline", con `is_online` en false.
  const hasSong = isLive ? text(current?.streamer) : json.is_online !== false;
  const song = hasSong && current?.song || {};
  return {
    isLive,
    streamerName: text(live?.streamer_name),
    title: text(song.title) || text(song.text),
    artist: text(song.artist),
    artUrl: playableUrl(song.art),
  };
}

/** Los dos renglones que se muestran en la barra y en la pantalla bloqueada. */
export function radioLabels(nowPlaying, stationName) {
  if (nowPlaying?.isLive) {
    return {
      title: nowPlaying.streamerName || nowPlaying.title || stationName,
      detail: nowPlaying.streamerName ? nowPlaying.title : '',
    };
  }
  return { title: nowPlaying?.title || stationName, detail: nowPlaying?.artist || '' };
}
