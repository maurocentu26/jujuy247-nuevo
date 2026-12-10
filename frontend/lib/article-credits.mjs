// Campos de créditos y "Destacada del diario" que el panel envía al guardar.
// Solo incluye los que vienen en el payload, para no pisar valores al editar.
function text(value, max) {
  if (value === null) return null;
  const cleaned = String(value).replace(/\s+/g, ' ').trim().slice(0, max);
  return cleaned || null;
}

export function creditAndFeaturedFields(payload = {}) {
  const data = {};
  if (payload.home_featured !== undefined) data.home_featured = Boolean(payload.home_featured);
  if (payload.source_name !== undefined) data.source_name = text(payload.source_name, 255);
  if (payload.source_url !== undefined) data.source_url = text(payload.source_url, 2048);
  if (payload.cover_credit !== undefined) data.cover_credit = text(payload.cover_credit, 255);
  return data;
}

// El enlace de créditos es opcional; si está, tiene que ser http(s).
export function sourceUrlError(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? '' : 'El enlace de los créditos tiene que empezar con http:// o https://';
  } catch {
    return 'El enlace de los créditos no es válido. Copiá la dirección completa, con https://';
  }
}
