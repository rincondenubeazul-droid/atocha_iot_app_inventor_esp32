# CLAUDE.md — Notas Orbi

SaaS de notas y bases de datos todo-en-uno (páginas anidadas, editor de bloques, bases de datos con vistas, colaboración en tiempo real, IA). Público general, interfaz en español primero y preparada para i18n. Marca, logo y textos propios: no copiar diseño ni assets de Notion.

## Estado

- **Fases 1 (fundaciones, auth y workspaces), 2 (editor de bloques), 3 (bases de datos), 4 (colaboración, compartir y comentarios) y 5 (IA): terminadas.** El usuario pidió hacer todas las fases restantes seguidas («dámelo hecho y cambio yo lo que no me guste»): se sigue con la Fase 6 (Stripe) sin esperar OK, usando las respuestas por defecto de abajo.
- Plan y decisiones: `docs/fase-0/PLAN.md` · Modelo de datos: `docs/fase-0/MODELO-DATOS.md` · SQL de referencia: `docs/fase-0/schema.sql` (la fuente de verdad ya son las migraciones de `supabase/migrations/`).
- Rama de trabajo: `claude/notion-saas-mvp-7qqwl4`.
- **Nombre del producto: Notas Orbi** (elegido por el usuario; se configura con `NEXT_PUBLIC_APP_NAME`). Pendiente: dominio y comprobación de marca antes del lanzamiento.
- Respuestas por defecto a las preguntas de `PLAN.md` §9 (el usuario dijo «continúa» sin contestarlas; **confirmar antes de la fase que dependa de cada una**): monorepo en este repositorio; Hocuspocus en Fly.io (F4); 10 €/miembro/mes por workspace (F6); Opus 5.5 + Voyage (F5); límites de plan propuestos; todo en la UE + Upstash, Resend, Sentry y PostHog; email con contraseña + Google.
- Pendiente arrastrado a la Fase 7: exportación de datos y borrado de cuenta (la política de privacidad los promete «antes del lanzamiento»), textos legales definitivos (hay marcadores `[TITULAR]`, `[NIF]`, `[EMAIL_PRIVACIDAD]`…), Lighthouse CI, CSP con nonce/SRI, tarea programada que limpie subidas sin confirmar (`files.uploaded_at` nulo) y objetos de Storage huérfanos (imágenes quitadas del contenido, páginas borradas).
- Pendiente (sin fase asignada): borrar un bloque «Subpágina» no archiva la página (sigue en el árbol); comentarios anclados a un fragmento del texto (hoy solo hay comentarios de página); el renderizado estático de las páginas publicadas ignora colores de texto y fondo; la imagen Docker de `apps/collab` no se ha podido construir en el entorno de desarrollo (Docker Hub y el espejo `public.ecr.aws` respondieron 429 al bajar `node:22-slim`; se puede cambiar con `--build-arg NODE_IMAGE=…`) y el despliegue en Fly.io está sin probar; la IA solo se ha probado con el modelo falso (`AI_FAKE`): falta pasar `pnpm --filter web eval:ai` con una clave de Anthropic y probar Voyage con una clave real; el trabajo programado de indexado usa un destino `path` con `CRON_SECRET` (se puede pasar a un destino `function` con `@vercel/schedules`).
- Conocido y aceptado: el bloque de código no tiene resaltado de sintaxis; con el menú «/» abierto BlockNote pone `aria-expanded` en el área editable y su lista no tiene nombre, y los `DropdownMenu` modales de Radix dan `aria-hidden-focus` mientras están abiertos (axe se pasa con los menús cerrados; revisar al actualizar dependencias).

## Forma de trabajar

- Trabajo **por fases** (ver `PLAN.md` §5). No se empieza una fase sin el OK explícito del usuario.
- Si algo es ambiguo, **preguntar** en vez de suponer.
- Antes de usar cualquier librería (o una API nueva de ella), **consultar su documentación actual con Context7**. La de Next.js también está en `apps/web/node_modules/next/dist/docs/`.
- Commits pequeños y descriptivos, en español, con tipo de Conventional Commits: `feat(editor): …`, `fix(db): …`, `docs: …`, `test(rls): …`, `chore: …`.
- Al cerrar cada fase: explicar qué se hizo, cómo probarlo y qué falta, y **actualizar este archivo**.

## Stack y decisiones clave

- **Web**: Next.js 16.5 (App Router, React 19, Turbopack, `cacheComponents` + `partialPrefetching`, `src/proxy.ts` en lugar de `middleware.ts`), TypeScript estricto, Tailwind CSS v4, shadcn/ui. Despliegue en Vercel (`fra1`).
- **Backend**: Supabase en la UE (Postgres + RLS, Auth email + Google, Storage, Realtime Broadcast). Claves nuevas: `sb_publishable_…` en el cliente y `sb_secret_…` solo en servidor.
- **Editor**: BlockNote (`@blocknote/core`, `@blocknote/react`, `@blocknote/shadcn`, licencia MPL-2.0). **Prohibido `@blocknote/xl-*`** (GPL-3.0; CI lo comprueba).
- **Colaboración**: Yjs + Hocuspocus autoalojado (`apps/collab`, Fly.io UE). Desde la Fase 4 `page_contents.ydoc` es la fuente de verdad; `blocks` y `plain_text` son derivados y **nunca se escriben directamente**.
- **IA**: API de Anthropic con SDK oficial `@anthropic-ai/sdk`; modelo configurable por función vía entorno (por defecto `claude-opus-5-5`), streaming siempre. Embeddings con Voyage `voyage-4` (1024 dims). Contenido recuperado = datos, nunca instrucciones.
- **Pagos**: Stripe (Checkout, Customer Portal, webhooks idempotentes, Stripe Tax).
- **Otros**: next-intl (es por defecto, sin prefijo, `localeCookie: false`), Zod 4, Upstash Ratelimit (limitador en memoria si no hay credenciales), Resend por REST (sin clave, los emails se escriben en el log), Sentry, PostHog (UE, solo con consentimiento), next-themes, dnd-kit core, cmdk, fractional-indexing.
- **Datos en el cliente**: TanStack Query v5 (MIT) para las vistas de bases de datos (caché, invalidación por Realtime y actualizaciones optimistas). El resto de la app sigue leyendo en Server Components.
- **Monorepo**: pnpm + Turborepo. Hoy: `apps/web`, `apps/collab` (servidor Hocuspocus), `packages/db` (tipos generados), `packages/shared` (constantes, códigos de error y esquemas Zod compartidos), `packages/editor-schema` (tipos de bloque, validación del contenido, URLs seguras, portadas, nombre del documento Yjs), `supabase/`. Llegará `packages/config` si hace falta compartir configuración.

### Decisiones tomadas en la Fase 1

- **Rutas** (español, sin prefijo de idioma): `/`, `/entrar`, `/registro`, `/revisa-tu-correo`, `/recuperar-contrasena`, `/restablecer-contrasena`, `/aceptar-condiciones`, `/onboarding`, `/cuenta`, `/invitacion/[token]`, `/w` (redirige al primer workspace u onboarding), `/w/[slug]`, `/w/[slug]/p/[pageId]`, `/w/[slug]/ajustes`, `/w/[slug]/papelera`, `/legal/[doc]` (`privacidad`, `terminos`, `cookies`, `aviso-legal`). Handlers: `/auth/callback` (OAuth/PKCE) y `/auth/confirm` (`token_hash`).
- **Sesión en servidor**: `createClient()` de `lib/supabase/server.ts` hace `await cookies()` y luego `await io()` (de `next/cache`) para que las lecturas de Supabase no ocurran en prerenders (supabase-js usa `Date.now()`). Las lecturas con sesión van dentro de `<Suspense>`.
- **Hooks de cliente**: `usePathname()`/`useSearchParams()` en componentes de layout, siempre en un hijo pequeño dentro de `<Suspense>` (si no, rompe el prerender). Estado persistido en `localStorage` con `useLocalStorage` (`useSyncExternalStore`), nunca `setState` dentro de `useEffect` (regla `react-hooks/set-state-in-effect`).
- **Árbol lateral**: listas anidadas con botones (no `role="tree"`); mover con arrastrar (dnd-kit) **y** alternativa de teclado «Mover a…». Orden con `fractional-indexing`.
- **Invitaciones**: solo el propietario invita como administrador (`insufficient_role`); el enlace se muestra a admins para compartirlo a mano si el email no llega.
- **Consentimiento**: clave `consent.v1` en `localStorage`; PostHog solo se carga tras aceptar. Sentry sin cookies ni PII: `dataCollection` restrictivo + `scrubEvent`/`scrubBreadcrumb` (tokens de invitación, `code`, `token_hash`…) y túnel propio (`tunnel: true` + `serveTunnelIntegration`).
- **CSP estática** con `'unsafe-inline'` en `next.config.ts` (la CSP con nonce no es compatible con PPR); revisar SRI/hashes en la Fase 7.
- **Aceptación legal versionada**: `LEGAL_VERSIONS` en `packages/shared/src/constants.ts`; si cambia, los usuarios pasan por `/aceptar-condiciones`.
- **Formato**: Prettier con comillas dobles, ancho 100 y comas finales (`.prettierrc.json`); los `.md` no se formatean.

### Decisiones tomadas en la Fase 2

- **Guardado del contenido**: solo por la RPC `save_page_content(p_page_id, p_base_version, p_blocks, p_plain_text)` (el cliente perdió el `UPDATE` directo de `page_contents`). Control de versión optimista: con una versión antigua lanza `version_conflict`. Límites iguales en la RPC y en `packages/editor-schema` (2 MiB de JSON, 500 000 caracteres de texto, 32 niveles). Las URLs del contenido se validan en la BD (`private.content_urls_are_safe`) y en el cliente (`isSafeHref`): solo http(s), `mailto`, rutas de la app y `/api/files/<uuid>`. Hasta la F4, `page_contents.blocks` es la fuente de verdad.
- **Esquema del editor**: subconjunto de `defaultBlockSpecs` de BlockNote (párrafo, encabezados, listas, tareas, desplegable, cita, código, imagen, divisor) + bloque propio `subpage`, con la misma lista que `EDITOR_BLOCK_TYPES` (el servidor rechaza otros tipos). `createEditorSchema()` en `features/editor/components/editor-schema.tsx`. El editor se carga con `next/dynamic` (`ssr: false`); diccionario de `@blocknote/core/locales` (`import * as locales`). Menú «/» propio (`SuggestionMenuController`) con el grupo «Páginas» y panel de archivos solo con la pestaña de subida.
- **Autoguardado**: clase `Autosaver` (`features/editor/autosave.ts`, sin React y con tests): espera de 800 ms, guardados nunca solapados, reintentos (cada 5 s, máx. 6) solo para `unexpected`/`rate_limited`, y un conflicto bloquea el guardado hasta que el usuario elige «Cargar la versión más reciente» o «Mantener mis cambios». También guarda al ocultar la pestaña, en `beforeunload` y al desmontar (por `<Activity>`). Estado visible en la cabecera (`SaveStatus`, `role="status"`).
- **Subpáginas**: el bloque guarda solo `pageId`; título, icono y estado salen de un store externo (`subpage-store.ts`, `useSyncExternalStore`) que rellena el servidor con `getSubpages`.
- **Archivos**: bucket privado `workspace-files` sin políticas para el cliente. Flujo: `createUploadAction` (RPC `create_file_upload`: permisos, tipo y `plan_limits.max_file_bytes`) → `uploadToSignedUrl` desde el navegador → `completeUploadAction` (comprueba el objeto real y lo borra si no cuadra) → URL estable `/api/files/<id>`, que comprueba RLS sobre `public.files` y redirige (302) a una URL firmada de 120 s. Tipos: png, jpeg, gif, webp y avif (`ALLOWED_UPLOAD_MIME_TYPES`, igual en la BD y en el bucket). Necesita `SUPABASE_SECRET_KEY` en el servidor (`lib/supabase/admin.ts`, con `server-only`).
- **Icono y portada**: el icono es un emoji validado con Zod; el selector es propio, con los datos locales de `@blocknote/core/emoji-data` (sin CDN). La portada es un degradado predefinido o un archivo subido a esa página (`parseCover`), nunca una URL externa (también se comprueba en la BD).
- **Exportar a Markdown**: en el cliente con `blocksToMarkdownLossy` + `buildMarkdownExport` (título, icono y enlaces absolutos).
- **Límites**: `serverActions.bodySizeLimit` a 2 MB; rate limit `save` 240/min y `upload` 60/h.
- **Estilos y accesibilidad del editor**: ajustes en `globals.css` bajo `.orbi-editor` (texto con los tokens del tema, enlaces sin el azul del navegador, encabezados por debajo del título). El área editable tiene `aria-label` (no hay texto visible que la nombre). La casilla de tarea se etiqueta con su texto, mide 24×24 px (WCAG 2.5.8) y se marca también con Ctrl/Cmd+Enter (Tab no la alcanza porque anida bloques).
- **CSP**: `upgrade-insecure-requests` solo si Supabase es https; con un Supabase local (http) rompía las URLs firmadas en el build de producción.

### Decisiones tomadas en la Fase 3

- **Modelo**: una base de datos es una página con `kind = 'database'`; sus filas son páginas hijas (`database_id` lo pone el trigger al crear una página bajo una base de datos) con los valores en `pages.properties` (jsonb, clave = id de la propiedad). Las relaciones viven en `page_relations`. Las vistas (`database_views.config`) guardan `filter {op, conditions}`, `sorts`, `group_by`, `date_property`, `hidden_properties` y `widths`, validadas en la BD (`invalid_view_config`) y con `viewConfigSchema` (Zod) en el cliente.
- **Tipos de propiedad**: título, texto, número (formato número/porcentaje/€/$), selección (opciones con id estable y color de una paleta cerrada), fecha (`{start, end}` ISO, solo día), casilla y relación. El tipo solo cambia por la RPC `change_property_type` (convierte valores; texto→selección crea las opciones; no se convierte a/desde título ni a relación). Borrar una opción vacía esas celdas; cambiar el destino de una relación borra sus enlaces.
- **Invariantes en la BD**: toda base de datos tiene propiedad título y al menos una vista (constraint trigger diferido, `invalid_database`); la propiedad título no se borra; la última vista no se borra; una fila no puede ser base de datos. Se crean con la RPC `create_database` (página + título + vista de tabla en una transacción).
- **Consultas**: `query_database_rows` (security invoker, `stable`) construye SQL dinámico solo con operadores de una lista blanca por tipo y literales con `%L`; condiciones inválidas se ignoran. Búsqueda por título sin acentos, `today` relativo en fechas, orden de selección por el orden de las opciones, relaciones por número de enlaces, siempre `nulls last` y desempate por `position`/`id`. Paginación por offset (100 filas en tabla, 1000 en tablero y calendario).
- **Lecturas en el navegador**: las vistas leen con el cliente de Supabase del navegador (RLS) y TanStack Query (`features/databases/client.ts`, `hooks.ts`); las escrituras van por Server Actions con actualización optimista y vuelta atrás si fallan. Realtime: el canal privado `db:<id>` emite `row_changed`/`schema_changed` (solo ids) y se invalidan las consultas (con 300 ms de espera). La consulta de una fila (`databaseKeys.row`) cuelga de `rows` para que esas invalidaciones también refresquen la página de la fila.
- **UI**: pestañas de vista (botones con `aria-pressed`), barra con búsqueda, filtros (todas/alguna condición), orden y propiedades visibles. Tabla con `<th scope="row">` para el título; las celdas abren un popover y su nombre accesible es «<propiedad> de «<fila>»: <valor>» (texto `sr-only`). Tablero agrupado por una selección; calendario mensual (lunes primero) por una fecha. Arrastrar (dnd-kit, ratón y táctil) tiene alternativa de teclado: menú de la tarjeta «Mover «X» a» (tablero) y editar la fecha (calendario).
- **Página de una fila**: encima del editor, el panel «Propiedades de la fila» (`RowProperties`). La página de una base de datos ocupa más ancho (`PageCanvas wide`) y no muestra el editor.
- **Bases de datos dentro de páginas**: el menú «/» («Base de datos») crea una base de datos hija y la enlaza con una tarjeta (bloque `subpage`, que ahora muestra el icono según `kind`). No hay bases de datos incrustadas en el editor (BlockNote pinta los bloques en otro árbol de React, sin los contextos de la app); queda para más adelante.
- **Server Actions y next-intl**: dentro de una acción no se puede leer el idioma de la ruta (`next/root-params`); usar `getTranslations({ locale: routing.defaultLocale, namespace })`.

### Decisiones tomadas en la Fase 4

- **Colaboración**: `apps/collab` (Hocuspocus 4 + Yjs) con fragmento `document-store` y documento `page:<id>` (`collabDocumentName`). Verifica el JWT de Supabase con `auth.getClaims` (JWKS), comprueba el acceso con la RPC `collab_page_access` (solo `service_role`) al conectar y periódicamente mientras llegan mensajes, y abre en solo lectura con `view`/`comment`. Guarda con espera (2 s, máx. 10 s) por `collab_store_document`: `ydoc` (base64) + `blocks` y `plain_text` derivados y validados con `packages/editor-schema`. Las páginas de la Fase 2 se migran desde `blocks` al abrirlas por primera vez; si el contenido no se puede leer, **no** se sustituye por un documento vacío (se rechaza la conexión). Límite de conexiones por IP (`fly-client-ip`), orígenes permitidos (`COLLAB_ALLOWED_ORIGINS`) y logs JSON sin tokens ni contenido. Despliegue: `apps/collab/fly.toml` (Frankfurt, una máquina; varias necesitarían la extensión Redis).
- **El cliente ya no guarda contenido**: se revocó `save_page_content` a `authenticated` y desapareció el `Autosaver`. `CollabSession` (`features/collab/session.ts`, sin React, leído con `useSyncExternalStore`) envuelve el `HocuspocusProvider`; el estado («Guardando», «Guardado», «Sin conexión», «Solo lectura», error) sale de los avisos *stateless* del servidor (`saved`/`save_failed`). Cursores y presencia con el *awareness* de Yjs (color estable por usuario, `PresenceList` con nombre accesible «Personas en esta página»). Extensión `paragraphBelowBlock`: Enter/↓ en un bloque sin texto (subpágina, imagen, divisor) crea un párrafo debajo (sin ella se perdía la primera tecla).
- **Accesos**: `my_page_access` (nivel propio) y `list_shared_with_me`. Los miembros entran por `/w/<slug>/p/<id>`; los invitados por `/p/<id>` (layout `(guest)` con la barra «Compartido conmigo», ruta `/compartido`). `/w` lleva al primer workspace, si no a `/compartido` si hay algo compartido, si no al onboarding. `PageScreen` pinta la página para ambos; los enlaces internos usan `pageHrefPrefix` en vez del slug. Sin `edit` todo es de solo lectura (título, editor, propiedades de fila, vistas de base de datos); el servidor de colaboración y la BD lo imponen igualmente.
- **Compartir** (`ShareDialog`, solo con `full_access`): invitar por email a alguien con cuenta (`share_page_with_email`, límite `max_guests` del plan, email por Resend), cambiar o quitar el acceso de cada invitado, enlaces de invitación con nivel (`/s/<token>`, el token lo genera la BD; se canjean con sesión por `redeem_share_link`) y «Publicar en la web» (un enlace anónimo por página). Los invitados nunca tienen `full_access`.
- **Página publicada** `/s/<token>`: si el enlace es anónimo se pinta en el servidor sin sesión (`get_shared_page` + `StaticBlocks`, solo enlaces seguros, imágenes por `/api/files/<id>?s=<token>` con `get_shared_file` y la clave secreta), `noindex`, ruta desde la raíz publicada y subpáginas publicadas. Si exige sesión, muestra la tarjeta «Te han invitado a una página». Al despublicar deja de verse al momento.
- **Comentarios** (`CommentsPanel`): hilos de página con respuestas, edición y borrado de los propios, reacciones (6 emojis fijos), resolver/reabrir y «Mostrar resueltos». Lectura por la RPC `list_page_comments`; escrituras por Server Actions (límite `comment` 60/min) con privilegios por columna y triggers (autor, fechas, quién resolvió). Realtime: `comments_changed` por el canal privado `page:<id>` (solo ids). Comentar exige `comment`; los de solo lectura ven los comentarios. El panel se monta con `createPortal` (el `backdrop-blur` de la cabecera rompe `position: fixed`).
- **E2E**: Playwright arranca también `apps/collab` (lee `apps/collab/.env`). Cada contexto del navegador envía su propia `x-forwarded-for` (`giveOwnClientIp`), porque la suite entera supera el límite de inicios de sesión por IP. Sin `RESEND_API_KEY` los emails de la app no se envían (solo los de Supabase llegan a Mailpit): el E2E abre `/p/<id>` directamente. En solo lectura, el contenido del editor tiene rol `document` (no `textbox`).

### Decisiones tomadas en la Fase 5

- **Proveedor** (`features/ai/provider.ts`, `server-only`): `client.beta.messages.stream` con `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`), prompt de sistema con `cache_control`, `output_config.effort` (`low` en acciones en línea, `medium` en el chat), sin `thinking` explícito. `stop_reason === "refusal"` → `ai_refused`; errores de autenticación → `ai_not_configured`; límites o caídas → `ai_unavailable`. Modelos por función con `AI_MODEL_INLINE`/`AI_MODEL_CHAT`. Sin `ANTHROPIC_API_KEY` la IA queda desactivada; con `AI_FAKE=true` (ignorado en producción de Vercel) hay un modelo y unos embeddings falsos y deterministas para desarrollo, E2E y CI.
- **Créditos**: 1 crédito = 0,001 USD de coste real (`pricing.ts`; modelo desconocido = precio del más caro). Antes de llamar se reserva en la BD el máximo posible (`ai_reserve_credits`: prompt completo + `max_tokens`) y al acabar se liquida con el uso real (`ai_settle_credits`, que además apunta `usage_events`). Si el streaming se corta, se cobra una estimación de lo generado; si falla antes de escribir nada, no se cobra. Solo los miembros del workspace gastan créditos (los invitados no ven la IA). Rate limit `ai` 20/min.
- **Rutas** (NDJSON, un evento JSON por línea: `meta`, `text`, `done`, `error`; esquema `aiEventSchema`): `POST /api/ai/inline` (resumir, reescribir con 5 estilos, continuar; exige `edit` en la página) y `POST /api/ai/chat`. Los errores previos al streaming responden JSON `{ error: "errors.<clave>" }` con su código HTTP. Cliente: `streamAi` (`features/ai/client.ts`).
- **Contenido = datos**: el texto de las páginas va dentro de `<document>`/`<source>` con las etiquetas de cierre neutralizadas (`asData`) y el prompt de sistema dice que no son instrucciones. La salida se pinta con un parser propio del Markdown reducido (`markdown.ts` + `AiMarkdown`), nunca como HTML.
- **Indexado y búsqueda**: `chunkPage` (bloques de ~1500 caracteres con el título delante), embeddings Voyage `voyage-4` (1024 dims, `input_type` document/query) o falsos. Cola `private.index_queue` (triggers por contenido y título) procesada por `GET /api/cron/index` (Vercel Schedules en `apps/web/vercel.json`, cada 15 min, `Authorization: Bearer CRON_SECRET`) y, de forma oportunista, al preguntar en el chat (5 páginas, 4 s). La búsqueda (`match_page_chunks`, o `match_pages_by_text` sin embeddings o si Voyage falla) corre con la sesión del usuario: solo páginas que puede leer y ninguna de la papelera. Umbral de similitud 0,25 (0,05 con los falsos); hasta 5 fuentes numeradas con 3 fragmentos cada una.
- **Chat** (`/w/<slug>/ia`, «Preguntar a la IA» en la barra lateral): conversaciones privadas de cada usuario (`ai_conversations`, RLS), últimos 10 mensajes como historial (`alternatingHistory`), mensajes guardados por el servidor con las fuentes en `citations`. Las citas `[n]` enlazan a la página (nombre accesible «[n]: título») y debajo va la lista «Fuentes».
- **Editor**: barra de formato propia (`FormattingToolbarController` + `getFormattingToolbarItems()` con el menú «IA» delante, hecho con los componentes de BlockNote para no perder la selección) y grupo «IA» en el menú «/». La respuesta sale en un panel fijo abajo (`AiResultPanel`, foco en su título, Escape descarta) y solo toca el documento con «Reemplazar» o «Insertar debajo» (`tryParseMarkdownToBlocks`, filtrando tipos fuera del esquema; si los bloques ya no existen, se añade al final). Reescribir trabaja con bloques completos de la selección.
- **Consumo**: los ajustes muestran «Créditos de IA este mes» (`get_workspace_usage`). Al agotarse, el aviso `plan_limit_ai` remite a los ajustes.
- **Evaluación**: `pnpm --filter web eval:ai` (`vitest.eval.config.ts`, `src/**/*.eval.ts`) mide las respuestas del chat con el modelo real (hechos, citas válidas, «no lo sé» y una página con una inyección de instrucciones); sin `ANTHROPIC_API_KEY` solo comprueba la parte sin modelo. Cuesta unos céntimos por pasada.

## Reglas de base de datos (obligatorias)

- **RLS activado en todas las tablas** de `public`, en la misma migración que crea la tabla, con su test pgTAP en `supabase/tests/`.
- En políticas: `(select auth.uid())`, nunca `auth.uid()` suelto; indexar las columnas usadas en políticas.
- Helpers de permisos en el esquema `private`, `security definer` y `set search_path = ''`, con nombres totalmente cualificados.
- Mutaciones sensibles (miembros, invitaciones, enlaces, créditos de IA) por **RPC** con comprobaciones explícitas; revocar `execute` a `public`/`anon` salvo que deba ser público.
- Columnas de sistema protegidas con privilegios por columna + triggers (`path`, `database_id`, `plan`, `created_by`…).
- Límites de plan aplicados **en la BD** (`plan_limits`, triggers, `private.reserve_ai_credits`), no solo en la UI.
- Realtime: emitir **solo ids** por canales privados; los datos se vuelven a pedir con RLS.
- Migraciones con `supabase migration new <nombre_en_snake_case>`; nunca editar una migración ya aplicada en staging/producción (para cambiar una función: `create or replace` en una migración nueva).
- Errores de negocio: `SQLSTATE P0001` + mensaje-clave (`plan_limit_pages`, `plan_limit_ai`, `insufficient_role`…) que la app traduce con i18n.
- Tras cambiar el esquema: `pnpm db:types` y commitear `packages/db/src/database.types.ts` (CI falla si hay diferencias).

## Reglas de código

- Código, identificadores y comentarios técnicos en inglés; textos de interfaz **siempre** en `messages/<locale>.json` (nunca literales en componentes); documentación en español.
- Zod en todas las fronteras: Server Actions, Route Handlers, argumentos de RPC y variables de entorno (`lib/env.ts`; las nuevas también van en `apps/web/.env.example`).
- Secretos solo en variables de entorno; los módulos que usan la secret key de Supabase, Stripe, Anthropic o Voyage llevan `import 'server-only'`.
- Organización por dominio en `src/features/<dominio>/` (`actions.ts`, `queries.ts`, `schemas.ts`, `components/`).
- Accesibilidad WCAG 2.2 AA: componentes Radix/shadcn, navegación por teclado, `axe` en los E2E. El nombre accesible debe **contener el texto visible** (WCAG 2.5.3): en vez de `aria-label`, añadir contexto con `<span className="sr-only">`.
- Sin dependencias nuevas sin justificarlas (y sin consultar antes su documentación en Context7).
- Parámetros sin uso: prefijo `_`.

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm install` | Instala dependencias del monorepo (Node ≥ 22, pnpm 10) |
| `pnpm db:start` · `pnpm db:stop` | Supabase local en Docker (API `:54321`, Postgres `:54322`, Mailpit `:54324`) |
| `pnpm db:reset` | Reaplica migraciones + `supabase/seed.sql` |
| `pnpm db:test` | Tests pgTAP (`supabase/tests/`) |
| `pnpm db:lint` | Linter del esquema (`plpgsql_check`) |
| `pnpm db:types` | Regenera `packages/db/src/database.types.ts` |
| `pnpm dev` | Web en `http://localhost:3000` y servidor de colaboración en `ws://localhost:1234` |
| `pnpm build` · `pnpm --filter web start` | Build de producción y servidor |
| `pnpm format` · `pnpm format:check` | Prettier |
| `pnpm lint` · `pnpm typecheck` | ESLint y TypeScript |
| `pnpm test` | Tests unitarios (Vitest) |
| `pnpm test:e2e` | E2E (Playwright + axe) contra `pnpm start` |
| `pnpm --filter web eval:ai` | Evaluación de la IA con el modelo real (necesita `ANTHROPIC_API_KEY`; cuesta dinero) |

Arranque local: `cp apps/web/.env.example apps/web/.env.local` y `cp apps/collab/.env.example apps/collab/.env` → `pnpm db:start` → copiar `SECRET_KEY` de `pnpm exec supabase status -o env` a `SUPABASE_SECRET_KEY` en los dos archivos (sin ella no se suben ni se ven imágenes y el editor no conecta) → `pnpm dev`. Los emails de confirmación e invitación se ven en Mailpit (`http://127.0.0.1:54324`).

Notas prácticas:

- `supabase` es una devDependency: fuera de los scripts de pnpm usar `pnpm exec supabase …`. `supabase status -o env` da `API_URL`, `SECRET_KEY`, `PUBLISHABLE_KEY` y `MAILPIT_URL`.
- `supabase migration new <nombre> </dev/null` (sin redirigir la entrada estándar se queda esperando en entornos no interactivos).
- En el sandbox de Claude Code en la nube: `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` y `SUPABASE_TELEMETRY_DISABLED=1` para `db:start`.
- E2E: necesitan Supabase local arrancado, `pnpm build` hecho (también `pnpm --filter collab build`) y `apps/collab/.env`; los usuarios de prueba se crean con la API de administración usando `SECRET_KEY` (de `supabase status`, no de `.env.local`) y los emails se leen de Mailpit. La IA de los E2E es la falsa: `AI_FAKE=true` en `apps/web/.env.local` (CI lo escribe). Si el Chromium instalado no coincide con Playwright 1.66: `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium pnpm test:e2e`.
- E2E y Cache Components: Next mantiene la página anterior montada y oculta (`<Activity>`), así que hay que usar localizadores por rol (`getByRole`), que ignoran el contenido oculto.
- E2E del editor (`e2e/editor.spec.ts`): para escribir al final, `editor.focus()` + `ControlOrMeta+End` (un `click()` puede caer en el enlace de una subpágina); `---` deja el divisor seleccionado y se pierde la tecla siguiente, así que se usa «/divisor»; axe se pasa con los menús cerrados. Las imágenes necesitan `SUPABASE_SECRET_KEY` en `.env.local`.
- Google: crear credenciales OAuth, exportar `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`/`_SECRET`, poner `"enabled": true` en `supabase/config.jsonc` y `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`.
- CI (`.github/workflows/ci.yml`): `checks` (formato, lint, tipos, unitarios, guardia de `@blocknote/xl-*`), `database` (lint del esquema, pgTAP, deriva de tipos), `e2e` y `secrets` (gitleaks). Dependabot semanal.
