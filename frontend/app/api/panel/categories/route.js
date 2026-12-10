import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getDirectusUrl, getValidToken } from '../../../../lib/panel-auth';
import { buildCategoryOrderPayload } from '../../../../lib/category-order.mjs';

const LIST_PATH = '/items/categories?fields=id,name,slug,position&sort=position,name&limit=100';

async function listCategories(token) {
  const res = await fetch(getDirectusUrl(LIST_PATH), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return { status: res.status };
  const json = await res.json();
  return { data: json.data || [] };
}

export async function GET() {
  const cookieStore = await cookies();
  const { token } = await getValidToken(cookieStore);

  if (!token) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const result = await listCategories(token);
    if (!result.data) {
      return NextResponse.json({ error: 'Error al consultar categorías' }, { status: result.status });
    }
    return NextResponse.json({ data: result.data });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Error al obtener categorías' }, { status: 500 });
  }
}

// Saves the order of the sections. The body is { order: [id, id, ...] } with every category.
export async function PATCH(request) {
  const cookieStore = await cookies();
  const { token } = await getValidToken(cookieStore);

  if (!token) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const payload = await request.json().catch(() => null);
    const { items, error } = buildCategoryOrderPayload(payload?.order);
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    // A partial or stale list would leave two sections with the same position.
    const current = await listCategories(token);
    if (!current.data) {
      return NextResponse.json({ error: 'Error al consultar categorías' }, { status: current.status });
    }
    const currentIds = new Set(current.data.map(c => Number(c.id)));
    if (currentIds.size !== items.length || items.some(item => !currentIds.has(item.id))) {
      return NextResponse.json(
        { error: 'Las secciones cambiaron mientras ordenabas. Recargá la página e intentá de nuevo.' },
        { status: 409 }
      );
    }

    const res = await fetch(getDirectusUrl('/items/categories'), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(items),
    });

    if (!res.ok) {
      const json = await res.json().catch(() => null);
      const msg = res.status === 403
        ? 'Tu usuario no tiene permiso para editar secciones. Pedí acceso de edición sobre «categories» en Directus.'
        : json?.errors?.[0]?.message || 'Error al guardar el orden';
      return NextResponse.json({ error: msg }, { status: res.status });
    }

    const updated = await listCategories(token);
    return NextResponse.json({ data: updated.data || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Error al guardar el orden' }, { status: 500 });
  }
}
