# Panel Editorial de Jujuy247 · Documentación Técnica y Funcional

**Versión:** 1.0.0  
**Fecha de implementación:** Octubre 2026  
**Entorno backend:** Directus REST API (`http://localhost:8055` o `NEXT_PUBLIC_DIRECTUS_URL`)  
**Frontend:** Next.js 16 (App Router)  

---

## 1. Visión y Propósito

El **Panel Editorial** de Jujuy247 es una interfaz de redacción propia, sobria y libre de distracciones diseñada para que el equipo editorial y el cliente puedan gestionar, redactar y publicar noticias sin enfrentarse a la complejidad técnica del panel nativo de Directus (sin UUIDs, tablas crudas ni configuraciones de bases de datos).

Reutiliza la identidad gráfica del diario público:
* Tipografías oficiales: **Archivo** (títulos y encabezados) y **Source Sans 3** (redacción y controles).
* Colores: Rojo carmesí Jujuy247 (`#c23434`), superficies en blanco puro y gris perla (`#f5f6f8`), texto de alto contraste (`#1f2428`).

---

## 2. Arquitectura de Seguridad (BFF - Backend For Frontend)

Para garantizar que ningún token o credencial de Directus quede expuesto en el navegador, el panel opera bajo un patrón **BFF** a través de endpoints internos de Next.js:

```
[Navegador del Redactor]
       │
       ▼ (Cookies HttpOnly: directus_access_token)
[Next.js App Router: /api/panel/*]
       │
       ▼ (Bearer Authorization JWT)
[Directus REST API: :8055]
       │
       ▼
[PostgreSQL Database]
```

### Características de Seguridad:
1. **Cookies HttpOnly y SameSite=Lax:** Los tokens `directus_access_token` (vigencia 15 min) y `directus_refresh_token` (vigencia 7 días) se almacenan exclusivamente en cookies del servidor protegidas contra ataques XSS.
2. **Protección de Rutas:** El layout de servidor en `/panel/(dashboard)/layout.js` verifica la sesión activa (`getValidToken()`) y redirige automáticamente a `/panel/login` si no hay sesión válida o si el token expiró y no puede renovarse.
3. **Aislamiento del Portal Público:** El componente `SiteLayoutWrapper` detecta rutas bajo `/panel` y omite la cabecera del portal (clima, radio, publicidad) y el pie de página público, montando la estructura de redacción dedicada.

---

## 3. Endpoints Implementados

| Método | Endpoint | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/panel/auth` | Inicio de sesión contra `POST /auth/login` de Directus y emisión de cookies HttpOnly. |
| `GET` | `/api/panel/auth` | Consulta del perfil del usuario en sesión (`GET /users/me`). |
| `DELETE` | `/api/panel/auth` | Cierre de sesión, revocación de tokens y eliminación de cookies. |
| `GET` | `/api/panel/articles` | Listado de noticias con filtros de estado (`all`, `published`, `draft`), categoría y búsqueda. |
| `POST` | `/api/panel/articles` | Creación de nueva noticia (borrador o publicada) con generación automática de slug. |
| `GET` | `/api/panel/articles/[id]` | Obtención de los datos completos de una noticia para edición. |
| `PATCH` | `/api/panel/articles/[id]` | Actualización de campos de una noticia existente. |
| `DELETE` | `/api/panel/articles/[id]` | Eliminación de noticia en Directus. |
| `GET` | `/api/panel/categories` | Obtención de las secciones/categorías activas ordenadas por posición y nombre. |
| `PATCH` | `/api/panel/categories` | Guarda el orden de las secciones. Body `{ "order": [id, ...] }` con **todas** las categorías; escribe `position` = 1..n. Devuelve 409 si la lista no coincide con las categorías actuales. |
| `POST` | `/api/panel/upload` | Subida de imágenes a Directus (`POST /files`) con validación de tipo (JPG, PNG, WebP) y peso (< 10 MB). |

### Orden de secciones (`/panel/secciones`)

* Pantalla para reordenar las categorías arrastrando filas o con las flechas subir/bajar; el cambio se aplica al tocar **Guardar orden**.
* El orden (`categories.position`) se usa en la portada, el menú superior y el pie del diario; se refleja en unos segundos sin deploy.
* **Permiso necesario en Directus:** el rol de quien ordena debe tener permiso de **update** sobre la colección `categories` (al menos el campo `position`). Sin ese permiso, el panel muestra un aviso de falta de permiso (403).

---

## 4. Pantallas y Experiencia de Usuario

### A. Acceso Editorial (`/panel/login`)
* Formulario limpio y austero con logo oficial de Jujuy247.
* Validación y manejo de errores con alertas claras.
* Redirección inmediata a `/panel` tras autenticación exitosa.

### B. Listado de Noticias (`/panel`)
* **Barra lateral de navegación:** Acceso directo a *Noticias*, *Crear noticia* y enlace directo para abrir el diario online en pestaña nueva. Muestra el avatar y nombre del usuario conectado, junto con el botón de cierre de sesión.
* **Barra de control y filtros:**
  * Pestañas rápidas: `Todas` | `Publicadas` | `Borradores`.
  * Buscador en tiempo real por título o bajada.
  * Selector desplegable para filtrar por sección.
* **Tabla de noticias:**
  * Título y slug.
  * Chip indicador si la nota está destacada en **Portada**.
  * Sección en color rojo de acento.
  * Estado con badge de color: `Publicada` (verde) o `Borrador` (gris neutro).
  * Fecha formateada.
  * Acciones rápidas: *Ver en la web* (si está publicada), *Editar* y *Eliminar* con modal de confirmación.

### C. Editor de Noticias (`/panel/nueva` y `/panel/[id]`)
Distribución periodística en dos columnas:

1. **Lienzo Principal (Izquierda):**
   * **Título:** Entrada tipográfica amplia estilo titular periodístico.
   * **URL amigable (Slug):** Generación automática a partir del título con previsualización de ruta.
   * **Bajada / Copete:** Campo para el resumen que acompaña a la nota en portada y listados.
   * **Cuerpo del artículo (Markdown):**
     * Barra de herramientas superior con accesos directos: **Negrita**, *Cursiva*, **Subtítulo H2**, **Cita**, **Lista con viñetas** y **Enlace**.
     * Contador en vivo de palabras y caracteres.
     * Soporte nativo de Markdown compatible con el renderizado del portal público.
   * **Video de YouTube:** Campo con validación inmediata de enlaces (`watch?v=`, `youtu.be/`, `/shorts/`) con advertencia en caso de URL inválida.
   * **Optimización para Google (SEO):** Acordeón colapsable con simulador visual del resultado de búsqueda de Google.

2. **Panel Lateral de Configuración (Derecha):**
   * **Sección:** Selector vinculado a las categorías reales de Directus.
   * **Portada:** Checkbox para destacar la noticia en el inicio del diario (`front_page: true`).
   * **Foto Principal:** Zona de carga para arrastrar o seleccionar imágenes. Al subir, se conecta con `/api/panel/upload`, almacena el archivo en Directus y muestra una miniatura con botón para quitarla y campo de texto para epígrafe/pie de foto.
   * **Lista de Comprobaciones:** Guía visual con tildes que valida si el título, el cuerpo y la foto están listos antes de publicar.

3. **Barra Inferior Flotante (Sticky Actions):**
   * Indicador del estado de guardado (*Borrador guardado*, *Guardando...*, *Tenés cambios sin guardar*).
   * **Vista previa:** Abre el modal de previsualización idéntico a la publicación final.
   * **Guardar borrador:** Guarda los cambios con `status: 'draft'`.
   * **Publicar noticia:** Abre un diálogo de confirmación y publica en la web con `status: 'published'`.

### D. Vista Previa Integrada (`ArticlePreviewModal`)
* Renderiza el artículo en pantalla completa utilizando los mismos componentes y tipografías que el diario público.
* Muestra una barra superior fija de aviso: *"Vista previa editorial · Esta noticia se encuentra en borrador y no es visible al público"*.
* Permite al redactor verificar cabecera, titulares, bajada, foto con epígrafe, desarrollo en markdown y reproductor de YouTube antes de publicar.

---

## 5. Validación y Pruebas

Las pruebas se ejecutan con `node --test scripts/*.test.mjs` y la compilación con `npm run build`. El render del flyer y las pantallas con sesión se revisan además en el navegador, porque esas pruebas no cubren el dibujo en Canvas.

---

## 6. Dirección A: Mesa de redacción (noviembre de 2026)

Esta sección reemplaza lo descripto arriba sobre barra lateral, encabezado, pestañas y barra flotante del editor. El diseño aprobado es la dirección A del lienzo «Panel Jujuy247 y Estudio de Flyers».

* **Navegación:** barra de 76 px con Noticias, Flyers, Diario y Salir (`PanelNav`). En celular pasa a la parte inferior.
* **Tema:** claro u oscuro con `data-theme` en `.panel-body-wrapper`, guardado en `localStorage` (`panel-theme`). Sin elección previa, sigue al sistema. Los colores son variables `--panel-*` definidas al inicio de `panel.css`. La vista previa de una noticia queda siempre en claro, como el diario.
* **Noticias:** los contadores son los filtros (`EDITORIAL_VIEWS` en `lib/panel-views.mjs`) y se calculan en el servidor con `GET /api/panel/articles/stats`, de modo que no dependen de las notas cargadas. El listado acepta `view` y pagina con «Cargar más noticias».
* **Editor:** las acciones viven en la barra superior. En una nota publicada no existe «Guardar borrador»: hay «Actualizar», que conserva la fecha de publicación, y «Pasar a borrador», ambas con confirmación.

### Estudio de Flyers (`/panel/flyers?noticia=ID` o `/panel/flyers?libre`)

* **Render:** Canvas 2D nativo en el navegador, a 1080×1350. `lib/flyer/render.js` dibuja y `lib/flyer/layout.mjs` calcula cortes de línea, tamaños y encuadre. La vista previa y el archivo exportado son el mismo lienzo.
* **Texto sin límites:** título y bajada no tienen tope de caracteres ni de renglones. El bloque crece hacia arriba desde la base y, si no entra, baja de tamaño por escalones (título de 60 a 18 px, bajada de 30 a 16 px) hasta caber debajo de la etiqueta superior. Una palabra más ancha que el flyer se parte solo si no entra ni al tamaño mínimo. Únicamente un texto enorme, que no cabe ni en letra mínima, muestra un aviso, y aun así se puede exportar. Para exportar solo hacen falta un título y una foto.
* **Diseños de portada:** cinco, en `lib/flyer/templates.mjs` (geometría y cajas de texto) y `render.js` (dibujo). **Clásico** (foto completa, título abajo), **Franja** (foto arriba y título sobre un bloque negro que crece con el texto), **Último momento** (banda roja y cada línea del titular sobre un recuadro blanco; la etiqueta superior se suma a la banda), **Declaración** (comillas rojas; la bajada pasa a ser «Quién lo dijo» y se firma con raya) y **Recuadro claro** (fondo blanco, foto enmarcada y logo oscuro `logo3.png`; las placas del carrusel también salen claras). Cada miniatura del selector se dibuja con los textos y la foto actuales.
* **Carrusel:** el formato «Carrusel» suma placas detrás de la portada. «Armar con el desarrollo de la nota» lee el `content` de la noticia (`lib/flyer/carousel.mjs`): separa por subtítulos `##`, junta párrafos hasta unos 420 caracteres por placa, corta entre oraciones y arma hasta 8 placas, que después se editan, reordenan o quitan. Cada placa lleva un subtítulo opcional, el texto (cada renglón nuevo es un párrafo) y foto a elección: ninguna, la de portada u otra subida a mano. La placa final «Leé la nota completa en www.jujuy247.com.ar» es opcional. El total no pasa de 20 placas, el máximo de Instagram. El filtro de foto se aplica a todo el carrusel. La descarga es un ZIP sin compresión (`lib/flyer/zip.mjs`) con `01.png`, `02.png`, etc.; «Copiar placa» copia la que está en pantalla. Las fotos subidas a placas no se guardan al recargar: los textos sí.
* **Flyer libre:** la opción «Flyer libre» del selector, o `?libre` en la dirección, arma un flyer sin noticia asociada: textos en blanco, etiquetas vacías y foto subida a mano. Sus textos se guardan en `localStorage` con la clave `flyer-draft:v1:libre`, y el archivo toma el nombre del título.
* **Datos:** el flyer se arma con la noticia, pero editarlo no la modifica. Los ajustes quedan por noticia en `localStorage` (`flyer-draft:v1:ID`); una foto reemplazada no se sube a Directus ni se conserva al recargar.
* **Fotos:** `GET /api/panel/flyer-image?id=` exige sesión, entrega la imagen en el mismo origen y fija el tamaño en el servidor para no superar el límite de respuesta de Vercel.
* **Marca:** `public/logo3-white.png` es el logo oficial `logo-main3(fix-size white-text).png`. `public/isotipo.png` e `isotipo-white.png` son recortes de los logos oficiales.
* **Filtros:** la foto sale a color por defecto. El selector ofrece Color, Vívido, Cálido, Frío, Blanco y negro y Sepia, con una miniatura de cada uno (`lib/flyer/filters.mjs`; `drawPhoto` en `render.js`). Se arman con modos de fusión del canvas porque Safari no aplica `ctx.filter`. Los borradores guardados antes con `gray: true` vuelven a color, porque ese valor era el predeterminado y no una elección.
* **Exportación:** PNG o WebP, y copia al portapapeles solo en PNG. WebP se deshabilita si el navegador no lo genera.

## 7. Fecha, imágenes y galerías en la noticia (noviembre de 2026)

* **Fecha de publicación:** en Ajustes del editor, en hora de Argentina (`datetime-local`). Se guarda en UTC en `published_at`. Si una nota sin publicar no tiene fecha, al publicarla se usa la del momento. Una nota publicada conserva la suya salvo que se cambie. No se aceptan fechas futuras, ni en el editor ni en la API (`validatePublishedAtInput` en `lib/datetime.js`): el diario no programa notas y las mostraría de inmediato.
* **Imagen en el cuerpo:** el botón «Imagen» sube el archivo con `/api/panel/upload` e inserta `![](URL "Epígrafe")` donde está el cursor. El título de la imagen es el epígrafe que ve el lector.
* **Galería:** el botón «Galería» sube varias fotos e inserta un bloque en el mismo Markdown, sin campos nuevos en Directus:

  ````
  ```galeria
  ![Epígrafe de la foto](https://…/assets/ID)
  ```
  ````

  `GalleryAwarePre` lo reconoce en el diario y en las vistas previas del panel, y `ArticleGallery` muestra la grilla y el visor a pantalla completa, que se usa con flechas, teclado y deslizando en el celular. Las miniaturas se piden achicadas a Directus (`?width=`). Formato y lectura en `lib/article-gallery.mjs`.

## 8. Destacada del diario y créditos (diciembre de 2026)

> **Antes de publicar esta versión** hay que crear dos campos en Directus, una sola vez:
>
> ```bash
> cd frontend
> DIRECTUS_URL=https://directus-production-244d.up.railway.app DIRECTUS_ADMIN_TOKEN=<token de admin> node scripts/directus-add-fields.mjs --dry-run
> DIRECTUS_URL=https://directus-production-244d.up.railway.app DIRECTUS_ADMIN_TOKEN=<token de admin> node scripts/directus-add-fields.mjs
> ```
>
> Crea `articles.home_featured` (boolean) y `articles.cover_credit` (texto) y los suma a la lectura pública de `articles`. Se puede correr más de una vez: no repite lo que ya existe. El token se genera en Directus → perfil del administrador → *Token* (guardar el usuario después de generarlo). Mientras el script no corra, todo sigue funcionando y las noticias se guardan, pero Directus **descarta** «Destacada del diario» y «Crédito de la foto»: no tienen efecto hasta crear los campos.

**Fechas de publicación.** `published_at` es un dateTime *sin zona*: Directus guarda la hora tal cual la recibe y el sitio la lee como hora de Argentina. Hasta diciembre de 2026 el panel la mandaba en UTC, así que cada guardado de una nota publicada la corría 3 h hacia adelante. Ahora el panel y la API la mandan en hora de Argentina sin zona (`toDirectusDateTime` en `lib/datetime.js`). Las notas guardadas antes pueden tener la hora corrida; se corrigen a mano desde el editor si hace falta.

### Destacada del diario
* Switch **«Destacada del diario»** en *Ubicación en portada*. La nota encabeza la portada durante **24 h desde su fecha de publicación**, o hasta que se desmarque, lo que pase primero.
* Si hay varias vigentes, se muestra la publicada más recientemente. Si no hay ninguna, la portada usa la regla anterior (primera noticia de la primera sección).
* El editor indica hasta cuándo queda destacada y avisa si la nota ya tiene más de 24 h. La lista muestra la etiqueta «Destacada del diario» mientras está vigente.
* El switch anterior pasó a llamarse **«Destacar en su sección»** (campo `front_page`, sin cambios de comportamiento).
* Lógica: `lib/home-featured.mjs` (el corte de 24 h se calcula con `parsePublishedAt`, igual que las fechas que ve el lector) y `getHomeFeaturedArticle` en `lib/directus.js`.

### Créditos
* **Créditos / Fuente** de la noticia: campos existentes `source_name` y `source_url` (enlace opcional). Se muestran arriba de la nota como «Fuente: …».
* **Crédito de la foto principal**: campo `cover_credit`, debajo de la foto como «Foto: …».
* **Fotos del cuerpo y galerías**: el texto de cada foto admite `Epígrafe | Crédito`. Lo que está a la derecha de la primera `|` es el crédito y se muestra como «Foto: …». Sin `|` es solo epígrafe (notas anteriores). Los textos de ejemplo «Epígrafe» y «Crédito» no se publican si quedan sin reemplazar. Lógica en `lib/image-credit.mjs`.

## 9. Publicar en redes (diciembre de 2026)

Desde el Estudio de Flyers, **Publicar en redes** lleva la placa o el carrusel a Facebook e Instagram y deja el enlace a la noticia en el primer comentario. Solo funciona con noticias ya publicadas en el diario.

### Uso
* El diálogo propone un texto y un primer comentario por red; los dos se editan. Si el comentario queda vacío, no se comenta.
* Facebook hace clickeable el enlace del comentario. **Instagram lo muestra como texto**: no se puede tocar.
* El historial de la noticia muestra el resultado por red, quién publicó y el enlace al post. Si falla solo el comentario, **Reintentar** repite el comentario y no el post.
* Si se cortó la conexión y no se sabe si salió, el panel pide revisar la red antes de reintentar. Si la noticia ya se publicó en esa red, pide confirmación.

### Cómo funciona
* `lib/social/service.mjs` tiene las reglas; `facebook.mjs` e `instagram.mjs` hablan con la Graph API; `store.mjs` guarda el historial en Directus; `context.js` une todo con la sesión del panel.
* `GET` y `POST /api/panel/social/posts`, y `POST /api/panel/social/posts/[id]/retry`. Cada red se publica en un pedido aparte.
* Las placas se exportan en JPEG de 1080×1350 y se suben a Directus. Meta las descarga desde `NEXT_PUBLIC_DIRECTUS_URL/assets/ID`, así que esa dirección tiene que ser pública y con HTTPS.
* Una publicación no se duplica por doble clic (`idempotency_key` única) ni por reintentos simultáneos (`social_post_claims`, clave única por intento).
* El límite de 300 caracteres del primer comentario en Instagram es un margen propio: la documentación consultada no publica uno.

### Puesta en marcha
1. Crear las tablas, una sola vez, con el rol de quienes publican:

   ```bash
   cd frontend
   DIRECTUS_URL=<Directus> DIRECTUS_ADMIN_TOKEN=<token de admin> node scripts/directus-social-schema.mjs --roles=<Rol> --dry-run
   DIRECTUS_URL=<Directus> DIRECTUS_ADMIN_TOKEN=<token de admin> node scripts/directus-social-schema.mjs --roles=<Rol>
   ```

2. Cargar las variables `SOCIAL_*` y `META_*` de `.env.local.example`. El token es del usuario del sistema, con permisos `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_read_user_content`, `instagram_basic`, `instagram_content_publish` e `instagram_manage_comments`.
3. Comprobar la conexión, sin publicar nada: `node --env-file=.env.local scripts/social-check.mjs`.
4. Publicar de verdad exige `SOCIAL_DRY_RUN=0`. Con otro valor, o sin la variable, todo se simula.

Mientras la app de Meta esté en modo Desarrollo, lo que publica solo lo ven quienes tienen un rol en ella. Para el público hay que pasarla a modo Activo.
