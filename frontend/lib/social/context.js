import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getDirectusUrl, getValidToken } from '../panel-auth';
import { canPublish, readSocialConfig } from './config.mjs';
import { createPublisher } from './publishers.mjs';
import { createSocialStore, StoreError } from './store.mjs';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // Límite de Facebook por foto.

// Dirección pública de la placa: es la que descarga Meta.
function assetUrl(id) {
  const base = (process.env.NEXT_PUBLIC_DIRECTUS_URL || 'http://localhost:8055').replace(/\/$/, '');
  return `${base}/assets/${id}`;
}

// Se prueba sin sesión, igual que la va a pedir Meta.
async function checkImage(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) return 'La placa no se puede ver sin sesión: revisá la lectura pública de archivos en Directus.';
    const type = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (type !== 'image/jpeg') return 'Las placas tienen que ser JPEG.';
    if (Number(res.headers.get('content-length')) > MAX_IMAGE_BYTES) return 'Una placa supera los 4 MB que acepta Facebook.';
    return '';
  } catch {
    return 'No se pudo comprobar la placa en Directus.';
  }
}

function articleLoader(token) {
  return async id => {
    if (!/^\d+$/.test(String(id ?? ''))) return null;
    const res = await fetch(getDirectusUrl(`/items/articles/${id}?fields=id,title,slug,excerpt,status`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json().catch(() => null))?.data || null;
  };
}

/**
 * Comprueba la sesión y arma lo que necesitan las rutas de redes.
 * `run` devuelve { status, json }. Con `publish`, exige además un rol autorizado.
 */
export async function handleSocial(run, { publish = false } = {}) {
  const { token, user } = await getValidToken(await cookies());
  if (!token) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const config = readSocialConfig();
  const allowed = canPublish(user, config);
  if (publish && !allowed) {
    return NextResponse.json({ error: 'Tu rol no puede publicar en redes.' }, { status: 403 });
  }

  const author = [user?.first_name, user?.last_name].filter(Boolean).join(' ');
  const deps = {
    store: createSocialStore(token),
    publisherFor: network => createPublisher(network, config),
    loadArticle: articleLoader(token),
    checkImage,
    assetUrl,
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  };
  try {
    const { status, json } = await run({ config, allowed, author, deps });
    return NextResponse.json(json, { status });
  } catch (error) {
    if (error instanceof StoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[social]', error?.name, error?.message);
    return NextResponse.json({ error: 'No se pudo completar la publicación.' }, { status: 500 });
  }
}
