// Textos sugeridos y límites por red. Sin dependencias: lo usan el servidor y el panel.

export const MAX_IMAGES = 20;

export const LIMITS = Object.freeze({
  facebook: { caption: 5000, comment: 2000, hashtags: Infinity },
  instagram: { caption: 2200, comment: 300, hashtags: 30 },
});

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function clip(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

export function defaultTexts(network, article, url) {
  const closing = network === 'instagram'
    ? 'El enlace a la nota completa está en el primer comentario.'
    : 'Nota completa en el primer comentario 👇';
  const title = clean(article.title);
  const excerpt = clean(article.excerpt);
  const tail = network === 'instagram' ? `${closing}\n\n#Jujuy #Jujuy247` : closing;
  const room = LIMITS[network].caption - tail.length - 2;
  const head = clip([title, excerpt].filter(Boolean).join('\n\n'), room);
  return { caption: `${head}\n\n${tail}`, comment: `Leé la nota completa: ${url}` };
}

/** Devuelve el problema del texto en palabras, o '' si se puede publicar. */
export function textProblem(network, { caption, comment }) {
  const limits = LIMITS[network];
  if (!limits) return 'Red desconocida.';
  if (!String(caption || '').trim()) return 'Escribí el texto de la publicación.';
  if (caption.length > limits.caption) return `El texto supera los ${limits.caption} caracteres.`;
  const hashtags = caption.match(/#[\p{L}\p{N}_]+/gu)?.length || 0;
  if (hashtags > limits.hashtags) return `Instagram acepta hasta ${limits.hashtags} hashtags.`;
  if (String(comment || '').length > limits.comment) return `El primer comentario supera los ${limits.comment} caracteres.`;
  return '';
}
