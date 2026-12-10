#!/usr/bin/env node
// Crea en Directus los campos que necesitan la "Destacada del diario" y el crédito
// de la foto principal, y los suma a la lectura pública de `articles`.
//
// Uso (una sola vez, antes de publicar esta versión del sitio):
//   DIRECTUS_URL=https://tu-directus DIRECTUS_ADMIN_TOKEN=xxxx node scripts/directus-add-fields.mjs --dry-run
//   DIRECTUS_URL=https://tu-directus DIRECTUS_ADMIN_TOKEN=xxxx node scripts/directus-add-fields.mjs
//
// Es idempotente: si un campo o permiso ya existe, no lo toca.

const NEW_FIELDS = [
  {
    field: 'home_featured',
    type: 'boolean',
    schema: { default_value: false, is_nullable: true },
    meta: {
      interface: 'boolean',
      special: ['cast-boolean'],
      note: 'Destacada del diario: encabeza la portada durante 24 h desde la publicación o hasta desmarcarla.',
    },
  },
  {
    field: 'cover_credit',
    type: 'string',
    schema: { max_length: 255, is_nullable: true },
    meta: { interface: 'input', note: 'Crédito de la foto principal (fotógrafo, agencia, medio).' },
  },
];

async function main() {
  const base = String(process.env.DIRECTUS_URL || '').replace(/\/$/, '');
  const token = process.env.DIRECTUS_ADMIN_TOKEN || '';
  const dryRun = process.argv.includes('--dry-run');
  if (!base || !token) {
    console.error('Faltan DIRECTUS_URL y/o DIRECTUS_ADMIN_TOKEN.');
    process.exit(1);
  }

  async function api(method, path, body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data: json?.data, error: json?.errors?.[0]?.message };
  }

  const me = await api('GET', '/users/me?fields=email,role.admin_access');
  if (!me.ok) throw new Error(`No se pudo validar el token (${me.status}): ${me.error || ''}`);
  if (!me.data?.role?.admin_access) throw new Error('El token no es de un usuario administrador.');

  const prefix = dryRun ? '[simulación] ' : '';
  for (const def of NEW_FIELDS) {
    const existing = await api('GET', `/fields/articles/${def.field}`);
    if (existing.ok) {
      console.log(`✔ articles.${def.field} ya existe`);
      continue;
    }
    if (!dryRun) {
      const created = await api('POST', '/fields/articles', def);
      if (!created.ok) throw new Error(`No se pudo crear articles.${def.field}: ${created.error || created.status}`);
    }
    console.log(`${prefix}+ creado articles.${def.field}`);
  }

  // Lectura pública: el sitio necesita leer estos campos sin sesión.
  const filter = encodeURIComponent(JSON.stringify({
    role: { _null: true }, collection: { _eq: 'articles' }, action: { _eq: 'read' },
  }));
  const perms = await api('GET', `/permissions?filter=${filter}&fields=id,fields`);
  if (!perms.ok) throw new Error(`No se pudo leer los permisos públicos: ${perms.error || perms.status}`);
  if (!perms.data?.length) {
    console.log('! El rol público no tiene lectura de articles: no se modificó nada de permisos.');
  }
  for (const perm of perms.data || []) {
    const fields = Array.isArray(perm.fields) ? perm.fields : [];
    if (fields.includes('*')) {
      console.log('✔ La lectura pública de articles ya incluye todos los campos');
      continue;
    }
    const missing = NEW_FIELDS.map(f => f.field).filter(f => !fields.includes(f));
    if (!missing.length) {
      console.log('✔ La lectura pública de articles ya incluye los campos nuevos');
      continue;
    }
    if (!dryRun) {
      const updated = await api('PATCH', `/permissions/${perm.id}`, { fields: [...fields, ...missing] });
      if (!updated.ok) throw new Error(`No se pudo actualizar el permiso público: ${updated.error || updated.status}`);
    }
    console.log(`${prefix}+ lectura pública de articles: agregados ${missing.join(', ')}`);
  }

  console.log(dryRun ? 'Simulación terminada: no se cambió nada.' : 'Listo.');
}

main().catch(err => {
  console.error(`✖ ${err.message}`);
  process.exit(1);
});
