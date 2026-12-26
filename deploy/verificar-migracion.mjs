// Compara dos instancias de Directus por su API pública. Solo lee.
// Uso: node deploy/verificar-migracion.mjs <url vieja> <url nueva>
// Sale con código 1 si encuentra diferencias. Con la carga de notas frenada, no tiene que haber ninguna.
import { createHash } from 'node:crypto';

const COLLECTIONS = { articles: '/items/articles', categories: '/items/categories', ads: '/items/ads', tags: '/items/tags', files: '/files' };
const ASSET_SAMPLE = 12;

const [oldBase, newBase] = process.argv.slice(2).map(url => url.replace(/\/+$/, ''));
if (!oldBase || !newBase) {
  console.error('Uso: node deploy/verificar-migracion.mjs <url vieja> <url nueva>');
  process.exit(2);
}

async function rows(base, path) {
  const res = await fetch(`${base}${path}?limit=-1&fields=*&sort=id`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`${base}${path} respondió ${res.status}`);
  return (await res.json()).data;
}

async function photo(base, id) {
  const res = await fetch(`${base}/assets/${id}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) return `error ${res.status}`;
  return createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex');
}

let problems = 0;
function report(ok, text) {
  if (!ok) problems += 1;
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${text}`);
}

const list = ids => ids.slice(0, 10).join(', ') + (ids.length > 10 ? '…' : '');
let photoIds = [];

try {
  for (const [name, path] of Object.entries(COLLECTIONS)) {
    const [before, after] = await Promise.all([rows(oldBase, path), rows(newBase, path)]);
    const byId = new Map(after.map(row => [row.id, row]));
    const oldIds = new Set(before.map(row => row.id));
    const missing = before.filter(row => !byId.has(row.id)).map(row => row.id);
    const extra = after.filter(row => !oldIds.has(row.id)).map(row => row.id);
    const changed = before.filter(row => byId.has(row.id)).flatMap(row => {
      const other = byId.get(row.id);
      const fields = [...new Set([...Object.keys(row), ...Object.keys(other)])]
        .filter(key => JSON.stringify(row[key]) !== JSON.stringify(other[key]));
      return fields.length ? [`${row.id} (${fields.join(', ')})`] : [];
    });
    const detail = [
      missing.length && `faltan ${missing.length}: ${list(missing)}`,
      extra.length && `sobran ${extra.length}: ${list(extra)}`,
      changed.length && `distintos ${changed.length}: ${list(changed)}`,
    ].filter(Boolean).join(' | ');
    // Vacío en los dos lados no prueba nada: suele ser falta de permisos.
    report(!detail && before.length > 0, `${name}: ${before.length} → ${after.length}${detail ? ` | ${detail}` : ''}`);
    if (name === 'files') {
      const images = before.filter(row => row.type?.startsWith('image/')).map(row => row.id);
      const step = Math.max(1, Math.floor(images.length / ASSET_SAMPLE));
      photoIds = images.filter((_, index) => index % step === 0).slice(0, ASSET_SAMPLE);
    }
  }

  const results = await Promise.all(photoIds.map(async id => {
    const [a, b] = await Promise.all([photo(oldBase, id), photo(newBase, id)]);
    return a === b && !a.startsWith('error') ? null : id;
  }));
  const bad = results.filter(Boolean);
  report(photoIds.length > 0 && bad.length === 0, `fotos de muestra: ${photoIds.length - bad.length} de ${photoIds.length} iguales${bad.length ? ` | revisar: ${list(bad)}` : ''}`);
} catch (error) {
  report(false, `no se pudo completar: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`);
}

console.log(problems ? `\n${problems} control(es) con problemas.` : '\nLas dos instancias coinciden.');
process.exitCode = problems ? 1 : 0;