# Migración de Railway a Contabo con Coolify

**Estado:** preparado, sin ejecutar. Producción sigue en Railway.
**Fecha:** 2026-12-26

## 1. Qué va en cada lugar

| Pieza | Destino | Cómo |
| --- | --- | --- |
| Sitio y panel (Next.js) | Vercel, sin cambios | Solo cambian variables |
| Fotos | Cloudflare R2, sin cambios | Mismo bucket y storage `r2` |
| PostgreSQL | VPS | Recurso *PostgreSQL* de Coolify |
| Directus 10.13.4 | VPS | `deploy/coolify/directus.yml` |
| Hermes | VPS, después de la migración | `deploy/coolify/hermes.yml` |
| Radio (AzuraCast) | VPS, después de la migración | Ver sección 6 |

Reparto estimado de los 12 GB, a confirmar midiendo: sistema y Coolify 2, PostgreSQL 1–2, Directus hasta 2, Hermes hasta 4, radio 2. Alcanza, sin mucho margen.

## 2. Antes de contratar

- Región **US East**: las funciones de Vercel corren en Virginia (`iad1`) y consultan Directus en casi cada visita.
- Ubuntu 24.04 LTS, facturación mensual al principio.

### Qué corre en Railway (26/12/2026)

| | Directus | PostgreSQL |
| --- | --- | --- |
| Versión | **10.13.4** (el compose viejo del repo dice 10.13.1) | **18** (el compose viejo dice 16) |
| Disco | sin volumen ni extensiones | 140 MB |
| Región | `us-west2` | `us-west2` |

- La base **no tiene acceso público**.
- `PUBLIC_URL` no está definida en Railway; en Coolify sí se define.
- No hay `TZ`: no agregarla, porque `published_at` se guarda sin zona horaria y podría correr las fechas.

Variables a copiar a mano, de Railway a Coolify. No pasarlas por chat ni subirlas al repo:

| Railway | Coolify |
| --- | --- |
| `KEY` | `DIRECTUS_KEY` |
| `SECRET` | `DIRECTUS_SECRET` |
| `STORAGE_R2_KEY` | `R2_ACCESS_KEY_ID` |
| `STORAGE_R2_SECRET` | `R2_SECRET_ACCESS_KEY` |
| `STORAGE_R2_BUCKET` | `R2_BUCKET` |
| `STORAGE_R2_ENDPOINT` | `R2_ENDPOINT` |
| (nueva) `https://api.jujuy247.com.ar` | `DIRECTUS_PUBLIC_URL` |
| (las da el PostgreSQL de Coolify) | `DB_HOST`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` |

`ADMIN_EMAIL` y `ADMIN_PASSWORD` no hacen falta: los usuarios vienen con la base.

## 3. Preparar el servidor

1. Entrar por SSH con clave y desactivar el acceso con contraseña. Probar una segunda sesión antes de cerrar la primera.
2. Instalar Coolify con el instalador de su [documentación oficial](https://coolify.io/docs/get-started/installation) y **crear enseguida la cuenta de administrador**: hasta entonces, cualquiera que llegue al panel puede hacerlo.
3. Asignar un dominio con HTTPS al panel de Coolify y activar el segundo factor.
4. Usar el firewall externo de Contabo, si el plan lo incluye, y dejar abiertos 22, 80 y 443. `ufw` solo no alcanza: Docker publica puertos por fuera de sus reglas. Coolify usa además 8000, 6001 y 6002 si se entra por IP: confirmar en su documentación antes de cerrarlos.
5. En Vercel, crear el registro `A api.jujuy247.com.ar → IP del VPS`.

## 4. Ensayo, sin tocar producción

1. En Coolify, crear PostgreSQL **18** sin puerto público.
2. En Railway, activar un *TCP Proxy* temporal al puerto 5432 en Postgres → Settings → Networking. Con el host y el puerto que da, armar `postgresql://USUARIO:CLAVE@HOST:PUERTO/BASE?sslmode=require` y copiar la base desde el VPS. **Borrar el TCP Proxy al terminar**: mientras existe, la base está expuesta a internet.

   ```bash
   install -d -m 700 /root/migracion
   read -rsp 'URL de la base de Railway: ' SRC; export SRC; echo
   docker run --rm -e SRC -v /root/migracion:/out postgres:18 \
     sh -c 'pg_dump "$SRC" -Fc --no-owner --no-privileges -f /out/railway.dump'
   unset SRC
   ```

3. Restaurarla. `CONTENEDOR` es el nombre que muestra `docker ps`. **Este comando reemplaza lo que haya en esa base: revisar que sea la nueva.**

   ```bash
   docker exec -i CONTENEDOR sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
     --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction' \
     < /root/migracion/railway.dump
   ```

4. Crear el recurso *Docker Compose* con `deploy/coolify/directus.yml`, cargar las variables, activar *Connect To Predefined Network* y asignarle `https://api.jujuy247.com.ar`. `DB_HOST` es el host interno que muestra el recurso de PostgreSQL.
5. Comparar las dos instancias desde la PC. Solo lee, y revisa notas, secciones, avisos, etiquetas, archivos y una muestra de fotos:

   ```powershell
   node deploy/verificar-migracion.mjs https://directus-production-244d.up.railway.app https://api.jujuy247.com.ar
   ```

   No ve lo que no es público: revisar aparte que estén los usuarios y poder entrar al panel.
6. Hacer una preview en Vercel con:

   ```
   NEXT_PUBLIC_DIRECTUS_URL=https://api.jujuy247.com.ar
   NEXT_PUBLIC_DIRECTUS_LEGACY_ORIGINS=https://directus-production-244d.up.railway.app
   ```

   Revisar portada, notas viejas con fotos y galerías, fechas, ingreso al panel y guardado de un borrador.

> **Cuidado durante el ensayo:** las dos instancias comparten el bucket. Borrar una foto en la copia la borra también en producción. No borrar archivos, y desactivar en la copia los Flows programados, si los hay, para que no corran dos veces.

## 5. Cambio definitivo

1. Configurar en Coolify el backup diario de PostgreSQL a un bucket de R2 **distinto y privado**, ejecutarlo a mano y restaurarlo en una base descartable. Sin esta prueba no se avanza.
2. Guardar fuera del VPS la `APP_KEY` de Coolify: su backup no la incluye y sin ella no se recuperan las credenciales.
3. Mergear y publicar antes el soporte de `NEXT_PUBLIC_DIRECTUS_LEGACY_ORIGINS`.
4. Avisar a la redacción y frenar la carga de notas.
5. Detener Directus en Coolify, repetir la copia y la restauración de la sección 4 e iniciarlo de nuevo.
6. Correr el verificador. Si marca alguna diferencia, no seguir: producción continúa en Railway.
7. Cargar las dos variables en producción y **redesplegar**: se incorporan durante el build.
8. Revisar el sitio, publicar una nota de prueba y habilitar la carga.
9. Dejar Railway encendido una o dos semanas, sin usarlo.

**Vuelta atrás:** invertir las dos variables (Railway como actual y `api.jujuy247.com.ar` como anterior) y redesplegar. Lo cargado en el VPS después del cambio no está en Railway: hay que copiarlo.

`NEXT_PUBLIC_DIRECTUS_LEGACY_ORIGINS` queda para siempre, salvo que se reescriban las URLs en la base. Al 26/12/2026 había 301 notas con el dominio de Railway escrito en el contenido.

## 6. Radio

El plan sigue siendo el del piloto de radio (`docs/radio-piloto.md`, todavía sin subir al repo), con una diferencia: ese documento asume un VPS exclusivo, donde AzuraCast usa los puertos 80 y 443. En este servidor ya los usa el proxy de Coolify.

- AzuraCast tiene que usar otros puertos web y quedar detrás del proxy, en `radio.jujuy247.com.ar`.
- Los locutores se conectan por un puerto propio, que hay que abrir en el firewall.
- Falta definir y probar la integración; no hay compose de radio todavía.
- Limitar su CPU y memoria para que un pico de oyentes no afecte al CMS.

## 7. Hermes

Flujo: **Telegram → Hermes → borrador en Directus → una persona revisa y publica en `/panel`.**

No conviene que publique solo. Un agente que lee páginas o mensajes ajenos puede obedecer instrucciones escondidas en ellos, e inventar datos, y el responsable de lo publicado es el diario.

1. **Antes que nada, revisar los permisos del rol público de Directus.** Solo tiene que poder leer las notas con `status = published` y los archivos que usa el sitio. Probar el sitio después de ajustarlos.
2. Crear en Directus un rol y un usuario "Bot": puede leer categorías, subir archivos y crear notas. En `articles`, validar que `status` sea `draft`. Sin permiso para editar, borrar ni entrar al Studio.
3. Comprobar con su token que publicar y editar devuelven error.
4. Crear el recurso con `deploy/coolify/hermes.yml` y cargar el modelo de IA con `hermes setup` desde la terminal del contenedor. Ese costo es aparte del VPS: ponerle un tope de gasto.
5. Falta escribir la instrucción (*skill*) que le enseña a crear el borrador.

## 8. Vender el núcleo a otros clientes

- El diseño está en `docs/plan-saas-multitenant.md`, todavía sin subir al repo. Es otro proyecto: no mezclarlo con la mudanza.
- **Licencia de Directus:** consultarla por escrito antes de vender. La versión 12 trajo [licencia y claves nuevas](https://directus.com/resources/directus-v12-license-change). Es gratis por debajo de US$5 millones de ingresos y 50 empleados, y permite construir productos encima, pero no aclara si cuentan los ingresos del cliente. No se verificaron los términos de la 10.13.4.
- **Un solo VPS no alcanza para clientes que pagan:** una falla los afecta a todos. Coolify puede administrar varios servidores: separar primero Hermes y la radio del CMS.
- Un Hermes por cliente, con su propio token y volumen. Nunca uno compartido.
