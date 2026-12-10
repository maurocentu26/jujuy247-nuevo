import { getSiteUrl as configuredSiteUrl, articleUrl } from './site.js';
import { homeFeaturedQueryFloor, pickHomeFeatured } from './home-featured.mjs';
import { toDirectusDateTime } from './datetime.js';

function directusUrl(path) {
  const baseRaw = process.env.NEXT_PUBLIC_DIRECTUS_URL || 'http://localhost:8055';
  const base = baseRaw.replace(/\/$/, '');
  return `${base}${path}`;
}

function siteUrl(path = '') {
  const base = configuredSiteUrl();
  if (!path) return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function directusAssetUrl(fileId) {
  if (!fileId) return '';
  return directusUrl(`/assets/${fileId}`);
}

export function getDirectusFileId(fileField) {
  if (!fileField) return '';
  if (typeof fileField === 'string') return fileField;
  if (typeof fileField === 'object' && typeof fileField.id === 'string') return fileField.id;
  return '';
}

export function sortCategoriesByPosition(categories) {
  return [...(Array.isArray(categories) ? categories : [])].sort((a, b) => {
    const aPos = Number(a?.position);
    const bPos = Number(b?.position);
    const aHasPos = Number.isFinite(aPos);
    const bHasPos = Number.isFinite(bPos);

    if (aHasPos && bHasPos && aPos !== bPos) return aPos - bPos;
    if (aHasPos && !bHasPos) return -1;
    if (!aHasPos && bHasPos) return 1;

    return String(a?.name || '').localeCompare(String(b?.name || ''), 'es');
  });
}

export function sortAdsByOrder(ads) {
  return [...(Array.isArray(ads) ? ads : [])].sort((a, b) => {
    const aOrder = Number(a?.sort);
    const bOrder = Number(b?.sort);
    const aHasOrder = Number.isFinite(aOrder);
    const bHasOrder = Number.isFinite(bOrder);

    if (aHasOrder && bHasOrder && aOrder !== bOrder) return aOrder - bOrder;
    if (aHasOrder && !bHasOrder) return -1;
    if (!aHasOrder && bHasOrder) return 1;

    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });
}

export async function getCategories({ limit = 10 } = {}) {
  const fields = ['id', 'name', 'slug', 'position'].join(',');
  const url = directusUrl(`/items/categories?fields=${encodeURIComponent(fields)}&sort=position,name&limit=${limit}`);
  const json = await fetchJson(url);
  return json.data ?? [];
}

export async function getCategoryBySlug(slug) {
  if (!slug) return null;
  const fields = ['id', 'name', 'slug', 'position'].join(',');
  const filter = encodeURIComponent(
    JSON.stringify({
      slug: { _eq: slug },
    })
  );
  const url = directusUrl(`/items/categories?fields=${encodeURIComponent(fields)}&limit=1&filter=${filter}`);
  const json = await fetchJson(url);
  const items = json.data ?? [];
  return items[0] ?? null;
}

export async function getTopCategoriesWithRecentArticles({
  days = 7,
  limitCategories = 5,
  limitArticles = 250,
} = {}) {
  const fields = ['category.id', 'category.name', 'category.slug', 'category.position', 'published_at'].join(',');

  async function fetchCategoryItems({ includeSinceFilter }) {
    const baseFilter = {
      status: { _eq: 'published' },
      category: { id: { _nnull: true } },
    };

    if (includeSinceFilter) {
      const since = toDirectusDateTime(new Date(Date.now() - days * 24 * 60 * 60 * 1000));
      baseFilter.published_at = { _gte: since };
    }

    const filter = encodeURIComponent(JSON.stringify(baseFilter));
    const url = directusUrl(
      `/items/articles?fields=${encodeURIComponent(fields)}&sort=-published_at&limit=${limitArticles}&filter=${filter}`
    );

    const json = await fetchJson(url);
    return json.data ?? [];
  }

  let items = await fetchCategoryItems({ includeSinceFilter: true });

  // Fallback when there are no recent posts in the configured window.
  if (items.length === 0) {
    items = await fetchCategoryItems({ includeSinceFilter: false });
  }

  const byCategoryId = new Map();
  for (const item of items) {
    const category = item?.category;
    if (!category?.id) continue;
    const publishedAt = typeof item.published_at === 'string' ? item.published_at : null;

    const existing = byCategoryId.get(category.id);
    if (!existing) {
      byCategoryId.set(category.id, {
        category,
        latestPublishedAt: publishedAt,
        count: 1,
      });
    } else {
      existing.count += 1;
      if (publishedAt && (!existing.latestPublishedAt || publishedAt > existing.latestPublishedAt)) {
        existing.latestPublishedAt = publishedAt;
      }
    }
  }

  return Array.from(byCategoryId.values())
    .sort((a, b) => {
      const aDate = a.latestPublishedAt || '';
      const bDate = b.latestPublishedAt || '';
      if (aDate !== bDate) return aDate < bDate ? 1 : -1;
      if (a.count !== b.count) return b.count - a.count;
      return String(a.category.name || '').localeCompare(String(b.category.name || ''), 'es');
    })
    .slice(0, limitCategories)
    .map((x) => x.category);
}

function weatherCodeToSummary(code) {
  // Open-Meteo weather codes: https://open-meteo.com/en/docs
  if (code === 0) return 'Despejado';
  if (code === 1 || code === 2) return 'Parcialmente nublado';
  if (code === 3) return 'Nublado';
  if (code === 45 || code === 48) return 'Niebla';
  if (code === 51 || code === 53 || code === 55) return 'Llovizna';
  if (code === 56 || code === 57) return 'Llovizna helada';
  if (code === 61 || code === 63 || code === 65) return 'Lluvia';
  if (code === 66 || code === 67) return 'Lluvia helada';
  if (code === 71 || code === 73 || code === 75) return 'Nieve';
  if (code === 77) return 'Granizo';
  if (code === 80 || code === 81 || code === 82) return 'Chaparrones';
  if (code === 85 || code === 86) return 'Nieve (chaparrones)';
  if (code === 95) return 'Tormentas';
  if (code === 96 || code === 99) return 'Tormentas fuertes';
  return 'Clima';
}

export async function getCurrentWeatherForJujuy() {
  // San Salvador de Jujuy (aprox.)
  const latitude = -24.1858;
  const longitude = -65.2995;
  const timezone = 'America/Argentina/Jujuy';

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=${encodeURIComponent(
    timezone
  )}`;

  const res = await fetch(url, { next: { revalidate: 600 }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Weather request failed: ${res.status}`);
  const json = await res.json();

  const temperatureRaw = json?.current?.temperature_2m;
  const weatherCode = json?.current?.weather_code;
  if (typeof temperatureRaw !== 'number') return null;

  const temperatureC = Math.round(temperatureRaw);
  const summary = typeof weatherCode === 'number' ? weatherCodeToSummary(weatherCode) : 'Clima';
  return { temperatureC, summary, weatherCode: typeof weatherCode === 'number' ? weatherCode : null };
}

export function getSiteUrl() {
  return siteUrl();
}

async function fetchJson(url) {
  const res = await fetch(url, { next: { revalidate: 10 } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Directus request failed: ${res.status} ${res.statusText} (${url}) ${body}`);
  }
  return res.json();
}

// File metadata lets the article page frame photos without cropping faces.
export const COVER_IMAGE_META_FIELDS = [
  'cover_image.id',
  'cover_image.width',
  'cover_image.height',
  'cover_image.focal_point_x',
  'cover_image.focal_point_y',
];

function withCoverMeta(fields) {
  return fields.flatMap((field) => (field === 'cover_image' ? COVER_IMAGE_META_FIELDS : [field]));
}

async function fetchItems(buildUrl, fields, imageMeta) {
  if (imageMeta) {
    try {
      const json = await fetchJson(buildUrl(withCoverMeta(fields).join(',')));
      return json.data ?? [];
    } catch {
      // Older schemas or restricted file permissions: fall back to the bare id.
    }
  }
  const json = await fetchJson(buildUrl(fields.join(',')));
  return json.data ?? [];
}

export async function getLatestArticles({ limit = 20, offset = 0, categorySlug, imageMeta = false } = {}) {
  const fields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'front_page',
    'published_at',
    'status',
    'seo_title',
    'seo_description',
    'seo_canonical_url',
    'seo_no_index',
    'seo_no_follow',
    'seo_image',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
  ];

  const filterObject = {
    status: { _eq: 'published' },
  };
  if (categorySlug) {
    filterObject.category = { slug: { _eq: categorySlug } };
  }
  const filter = encodeURIComponent(JSON.stringify(filterObject));

  return fetchItems(
    (fieldList) => directusUrl(
      `/items/articles?fields=${encodeURIComponent(fieldList)}&sort=-published_at,-id&limit=${limit}&offset=${Math.max(0, offset)}&filter=${filter}`
    ),
    fields,
    imageMeta
  );
}

export async function getFrontPageArticle() {
  const fields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'content',
    'front_page',
    'published_at',
    'status',
    'seo_title',
    'seo_description',
    'seo_canonical_url',
    'seo_no_index',
    'seo_no_follow',
    'seo_image',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
  ].join(',');

  const filter = encodeURIComponent(
    JSON.stringify({
      status: { _eq: 'published' },
      front_page: { _eq: true },
    })
  );

  const url = directusUrl(`/items/articles?fields=${encodeURIComponent(fields)}&sort=-published_at&limit=1&filter=${filter}`);
  const json = await fetchJson(url);
  const items = json.data ?? [];
  return items[0] ?? null;
}

export async function getFrontPageArticleInCategory({ categoryId } = {}) {
  if (!categoryId) return null;

  const fields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'content',
    'front_page',
    'published_at',
    'status',
    'seo_title',
    'seo_description',
    'seo_canonical_url',
    'seo_no_index',
    'seo_no_follow',
    'seo_image',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
  ].join(',');

  const filter = encodeURIComponent(
    JSON.stringify({
      status: { _eq: 'published' },
      front_page: { _eq: true },
      category: { id: { _eq: categoryId } },
    })
  );

  const url = directusUrl(`/items/articles?fields=${encodeURIComponent(fields)}&sort=-published_at&limit=1&filter=${filter}`);
  const json = await fetchJson(url);
  const items = json.data ?? [];
  return items[0] ?? null;
}

// "Destacada del diario" vigente (marcada y publicada hace menos de 24 h), o null.
// Si el campo todavía no existe en Directus, la consulta falla y la portada
// sigue con su destacada de siempre.
export async function getHomeFeaturedArticle({ now = new Date() } = {}) {
  const fields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'home_featured',
    'published_at',
    'status',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
  ].join(',');

  const filter = encodeURIComponent(
    JSON.stringify({
      status: { _eq: 'published' },
      home_featured: { _eq: true },
      published_at: { _gte: homeFeaturedQueryFloor(now) },
    })
  );

  try {
    const url = directusUrl(`/items/articles?fields=${encodeURIComponent(fields)}&sort=-published_at&limit=10&filter=${filter}`);
    const json = await fetchJson(url);
    return pickHomeFeatured(json.data ?? [], now);
  } catch {
    return null;
  }
}

export async function getOtherArticlesInCategory({ categoryId, excludeId, limit = 3, imageMeta = false } = {}) {
  const fields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'front_page',
    'published_at',
    'status',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
  ];

  const filterObject = {
    status: { _eq: 'published' },
  };
  if (excludeId) filterObject.id = { _neq: excludeId };
  if (categoryId) filterObject.category = { id: { _eq: categoryId } };

  const filter = encodeURIComponent(JSON.stringify(filterObject));
  return fetchItems(
    (fieldList) => directusUrl(`/items/articles?fields=${encodeURIComponent(fieldList)}&sort=-published_at&limit=${limit}&filter=${filter}`),
    fields,
    imageMeta
  );
}

export async function getArticleBySlug(slug) {
  const baseFields = [
    'id',
    'title',
    'slug',
    'excerpt',
    'content',
    'front_page',
    'published_at',
    'status',
    'seo_title',
    'seo_description',
    'seo_canonical_url',
    'seo_no_index',
    'seo_no_follow',
    'seo_keywords',
    'seo_image',
    'cover_image',
    'category.id',
    'category.name',
    'category.slug',
    'tags.id',
    'tags.name',
  ];

  const optional = ['source_name', 'source_url', 'youtube_url'];
  // Most complete first; each fallback keeps compatibility with schemas that
  // lack the optional fields or file metadata.
  const attempts = [
    withCoverMeta([...baseFields, ...optional, 'cover_credit']),
    withCoverMeta([...baseFields, ...optional]),
    [...baseFields, ...optional],
    [...baseFields, 'source_name', 'source_url'],
    baseFields,
  ];

  const filter = encodeURIComponent(JSON.stringify({
    slug: { _eq: slug },
    status: { _eq: 'published' },
  }));

  let lastError;
  for (const fields of attempts) {
    try {
      const json = await fetchJson(
        directusUrl(`/items/articles?fields=${encodeURIComponent(fields.join(','))}&limit=1&filter=${filter}`)
      );
      const items = json.data ?? [];
      return items[0] ?? null;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export function getCanonicalUrlForArticle(article) {
  if (!article) return siteUrl('/');
  const override = typeof article.seo_canonical_url === 'string' ? article.seo_canonical_url.trim() : article.seo_canonical_url;
  if (override) {
    try {
      const canonical = new URL(override, `${getSiteUrl()}/`);
      if (['http:', 'https:'].includes(canonical.protocol)) return canonical.href;
    } catch {
      // Invalid CMS overrides must not produce invalid canonical tags.
    }
  }
  return articleUrl(article.slug);
}

// Read the entire archive in small batches, without downloading article bodies.
// Do not catch CMS failures here: returning a partial sitemap would hide old URLs.
export async function getSitemapArticles() {
  const fields = 'id,slug,title,published_at,seo_no_index,seo_canonical_url';
  const filter = encodeURIComponent(JSON.stringify({ status: { _eq: 'published' } }));
  const articles = [];
  const limit = 100;
  let offset = 0;
  while (true) {
    const batch = (await fetchJson(directusUrl(
      `/items/articles?fields=${encodeURIComponent(fields)}&sort=id&limit=${limit}&offset=${offset}&filter=${filter}`
    ))).data ?? [];
    articles.push(...batch);
    if (batch.length === 0) break;
    if (articles.length > 49000) throw new Error('Dividir el sitemap antes de superar 50.000 URLs');
    offset += batch.length;
  }
  return articles;
}

export async function getAds({ position } = {}) {
  const fields = [
    'id',
    'title',
    'priority',
    'sort',
    'url',
    'position',
    'photos',
    'photos.id',
    'photos.directus_files_id',
    'photos.directus_files_id.id',
  ].join(',');
  const filterObject = {};
  if (position) {
    filterObject.position = { _eq: position };
  }
  const filter = encodeURIComponent(JSON.stringify(filterObject));
  const filterQuery = Object.keys(filterObject).length ? `&filter=${filter}` : '';
  const url = directusUrl(`/items/ads?fields=${encodeURIComponent(fields)}&sort=id${filterQuery}`);
  const json = await fetchJson(url);
  return json.data ?? [];
}
