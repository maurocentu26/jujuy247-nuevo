import { parsePublishedAt, toDirectusDateTime } from './datetime.js';

// "Destacada del diario": encabeza la portada durante 24 h desde su publicación,
// o hasta que el editor la desmarque, lo que pase primero.
export const HOME_FEATURED_HOURS = 24;
const WINDOW_MS = HOME_FEATURED_HOURS * 60 * 60 * 1000;
// Las fechas de Directus llegan sin zona horaria; el sitio las interpreta con
// parsePublishedAt. La consulta usa un margen amplio y el corte exacto se hace acá.
const QUERY_MARGIN_MS = 12 * 60 * 60 * 1000;

// Fecha mínima (sin zona, como las guarda Directus) para pedir candidatas.
// Redondeada a la hora para que la URL de la consulta se pueda cachear.
export function homeFeaturedQueryFloor(now = new Date()) {
  const floor = new Date(now.getTime() - WINDOW_MS - QUERY_MARGIN_MS);
  floor.setUTCMinutes(0, 0, 0);
  return toDirectusDateTime(floor);
}

// { state: 'off' | 'active' | 'expired' | 'pending', expiresAt: Date | null }
// 'pending': marcada pero todavía sin publicar o con fecha futura.
export function homeFeaturedStatus(article, now = new Date()) {
  if (!article?.home_featured) return { state: 'off', expiresAt: null };
  const published = parsePublishedAt(article.published_at);
  if (!published || article.status !== 'published') return { state: 'pending', expiresAt: null };
  const expiresAt = new Date(published.getTime() + WINDOW_MS);
  if (published.getTime() > now.getTime() + 60 * 1000) return { state: 'pending', expiresAt };
  return { state: now < expiresAt ? 'active' : 'expired', expiresAt };
}

// De una lista de candidatas, la destacada vigente más reciente (o null).
export function pickHomeFeatured(articles, now = new Date()) {
  return (Array.isArray(articles) ? articles : [])
    .filter(article => homeFeaturedStatus(article, now).state === 'active')
    .sort((a, b) => parsePublishedAt(b.published_at) - parsePublishedAt(a.published_at))[0] || null;
}
