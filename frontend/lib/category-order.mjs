// Turns the order chosen in the panel into the `position` values Directus stores.
// The home page, the header menu and the footer all sort categories by `position`.
export function buildCategoryOrderPayload(order) {
  if (!Array.isArray(order) || order.length === 0) {
    return { error: 'Enviá el orden completo de las secciones.' };
  }
  if (order.length > 100) {
    return { error: 'Demasiadas secciones.' };
  }

  const ids = [];
  const seen = new Set();
  for (const raw of order) {
    const id = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw;
    if (!Number.isSafeInteger(id) || id <= 0) {
      return { error: 'Hay una sección con un identificador inválido.' };
    }
    if (seen.has(id)) {
      return { error: 'Hay secciones repetidas en el orden.' };
    }
    seen.add(id);
    ids.push(id);
  }

  return { items: ids.map((id, index) => ({ id, position: index + 1 })) };
}

// Moves one entry of a list, returning a new array. Out-of-range moves are no-ops.
export function moveItem(list, from, to) {
  if (!Array.isArray(list)) return [];
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
