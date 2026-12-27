#!/usr/bin/env node
// Crea en Directus las tablas `social_posts` (historial de publicaciones en redes) y
// `social_post_claims` (evita reintentos simultáneos), y le da permiso a los roles que publican.
//
// Uso (una sola vez):
//   DIRECTUS_URL=https://tu-directus DIRECTUS_ADMIN_TOKEN=xxxx node scripts/directus-social-schema.mjs --roles=Editor --dry-run
//   DIRECTUS_URL=https://tu-directus DIRECTUS_ADMIN_TOKEN=xxxx node scripts/directus-social-schema.mjs --roles=Editor
//
// `--roles` lleva los nombres de rol separados por coma; los administradores no lo necesitan.
// Es idempotente: lo que ya existe no se toca. No modifica otras tablas.

const text = (field, extra = {}) => ({ field, type: 'text', schema: { is_nullable: true }, meta: { interface: 'input-multiline', ...extra } });
const string = (field, schema = {}) => ({ field, type: 'string', schema: { max_length: 255, is_nullable: true, ...schema }, meta: { interface: 'input' } });
const flag = field => ({ field, type: 'boolean', schema: { default_value: false, is_nullable: false }, meta: { interface: 'boolean', special: ['cast-boolean'] } });
const moment = (field, special) => ({ field, type: 'timestamp', schema: { is_nullable: true }, meta: { interface: 'datetime', readonly: true, ...(special ? { special: [special] } : {}) } });

const COLLECTION = 'social_posts';
const CLAIMS = 'social_post_claims';

const CLAIM_FIELDS = [
  { field: 'id', type: 'string', schema: { is_primary_key: true, max_length: 64, is_nullable: false }, meta: { interface: 'input', readonly: true } },
  moment('date_created', 'date-created'),
];

const FIELDS = [
  { field: 'id', type: 'integer', schema: { is_primary_key: true, has_auto_increment: true }, meta: { hidden: true, readonly: true } },
  { field: 'article', type: 'integer', schema: { is_nullable: true }, meta: { interface: 'select-dropdown-m2o', special: ['m2o'] } },
  string('network', { is_nullable: false }),
  text('caption'),
  text('comment'),
  { field: 'images', type: 'json', schema: { is_nullable: true }, meta: { interface: 'input-code', special: ['cast-json'], note: 'Ids de las placas JPEG en Directus.' } },
  string('status', { is_nullable: false, default_value: 'publishing' }),
  string('external_id'),
  text('permalink'),
  text('error'),
  flag('uncertain'),
  string('comment_status', { is_nullable: false, default_value: 'none' }),
  string('comment_external_id'),
  text('comment_error'),
  { field: 'attempts', type: 'integer', schema: { default_value: 1, is_nullable: false }, meta: { interface: 'input' } },
  flag('dry_run'),
  string('author'),
  string('idempotency_key', { is_unique: true, is_nullable: false }),
  moment('started_at'),
  moment('published_at'),
  moment('date_created', 'date-created'),
  { field: 'created_by', type: 'uuid', schema: { is_nullable: true }, meta: { interface: 'select-dropdown-m2o', special: ['user-created'], readonly: true } },
];

const RELATIONS = [
  { field: 'article', related: 'articles' },
  { field: 'created_by', related: 'directus_users' },
];

async function main() {
  const base = String(process.env.DIRECTUS_URL || '').replace(/\/$/, '');
  const token = process.env.DIRECTUS_ADMIN_TOKEN || '';
  const dryRun = process.argv.includes('--dry-run');
  const roles = (process.argv.find(arg => arg.startsWith('--roles='))?.slice(8) || '').split(',').map(name => name.trim()).filter(Boolean);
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
  async function must(label, method, path, body) {
    const result = await api(method, path, body);
    if (!result.ok) throw new Error(`${label}: ${result.error || result.status}`);
    return result.data;
  }

  const me = await must('No se pudo validar el token', 'GET', '/users/me?fields=email,role.admin_access');
  if (!me?.role?.admin_access) throw new Error('El token no es de un usuario administrador.');

  const prefix = dryRun ? '[simulación] ' : '';
  const collections = await must('No se pudieron leer las tablas', 'GET', '/collections');
  const exists = collections.some(item => item.collection === COLLECTION);
  if (!exists) {
    if (!dryRun) {
      await must(`No se pudo crear ${COLLECTION}`, 'POST', '/collections', {
        collection: COLLECTION,
        schema: {},
        meta: { icon: 'share', note: 'Publicaciones en redes hechas desde el panel.', sort_field: null },
        fields: FIELDS,
      });
    }
    console.log(`${prefix}+ creada la tabla ${COLLECTION}`);
  } else {
    console.log(`✔ ${COLLECTION} ya existe`);
    const current = (await must('No se pudieron leer los campos', 'GET', `/fields/${COLLECTION}`)).map(item => item.field);
    for (const def of FIELDS.filter(item => !current.includes(item.field))) {
      if (!dryRun) await must(`No se pudo crear ${def.field}`, 'POST', `/fields/${COLLECTION}`, def);
      console.log(`${prefix}+ creado ${COLLECTION}.${def.field}`);
    }
  }

  if (collections.some(item => item.collection === CLAIMS)) {
    console.log(`✔ ${CLAIMS} ya existe`);
  } else {
    if (!dryRun) {
      await must(`No se pudo crear ${CLAIMS}`, 'POST', '/collections', {
        collection: CLAIMS, schema: {}, meta: { hidden: true, note: 'Un registro por reintento: evita que dos a la vez publiquen doble.' }, fields: CLAIM_FIELDS,
      });
    }
    console.log(`${prefix}+ creada la tabla ${CLAIMS}`);
  }

  const relations = exists ? await must('No se pudieron leer las relaciones', 'GET', `/relations/${COLLECTION}`) : [];
  for (const { field, related } of RELATIONS) {
    if (relations.some(item => item.field === field)) continue;
    if (!dryRun) {
      await must(`No se pudo relacionar ${field}`, 'POST', '/relations', {
        collection: COLLECTION, field, related_collection: related, schema: { on_delete: 'SET NULL' }, meta: { sort_field: null },
      });
    }
    console.log(`${prefix}+ relación ${COLLECTION}.${field} → ${related}`);
  }

  const allRoles = roles.length ? await must('No se pudieron leer los roles', 'GET', '/roles?fields=id,name,admin_access&limit=-1') : [];
  for (const name of roles) {
    const role = allRoles.find(item => item.name.toLowerCase() === name.toLowerCase());
    if (!role) throw new Error(`No existe el rol «${name}». Roles: ${allRoles.map(item => item.name).join(', ')}`);
    if (role.admin_access) {
      console.log(`✔ ${role.name} es administrador: no necesita permisos`);
      continue;
    }
    const filter = encodeURIComponent(JSON.stringify({ role: { _eq: role.id }, collection: { _in: [COLLECTION, CLAIMS] } }));
    const current = await must('No se pudieron leer los permisos', 'GET', `/permissions?filter=${filter}&fields=collection,action&limit=-1`);
    // Sin borrado: el historial es el registro de quién publicó qué.
    const needed = [[COLLECTION, 'create'], [COLLECTION, 'read'], [COLLECTION, 'update'], [CLAIMS, 'create']];
    for (const [collection, action] of needed) {
      if (current.some(perm => perm.collection === collection && perm.action === action)) continue;
      if (!dryRun) {
        await must(`No se pudo dar permiso a ${role.name}`, 'POST', '/permissions', { role: role.id, collection, action, fields: ['*'], permissions: {}, validation: {} });
      }
      console.log(`${prefix}+ ${role.name}: ${action} en ${collection}`);
    }
  }

  console.log(dryRun ? 'Simulación terminada: no se cambió nada.' : 'Listo.');
}

main().catch(err => {
  console.error(`✖ ${err.message}`);
  process.exit(1);
});
