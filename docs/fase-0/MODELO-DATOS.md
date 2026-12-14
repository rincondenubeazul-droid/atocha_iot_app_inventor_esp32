# Modelo de datos y permisos

SQL completo: [`schema.sql`](./schema.sql). En la Fase 1 se divide en migraciones (`supabase/migrations/`) y cada política se cubre con tests pgTAP.

## 1. Esquemas

| Esquema | Uso |
|---|---|
| `public` | Tablas de la aplicación, expuestas por la API de datos de Supabase **siempre con RLS** |
| `private` | Helpers de permisos, triggers, colas internas (`index_queue`) e idempotencia de Stripe (`stripe_events`). No expuesto por la API |
| `extensions` | `pgcrypto`, `citext`, `unaccent`, `pg_trgm`, `vector` |

## 2. Tablas

| Área | Tabla | Notas |
|---|---|---|
| Usuarios | `profiles` | 1:1 con `auth.users`; se crea por trigger al registrarse |
| | `legal_acceptances` | Versión de términos/privacidad aceptada y cuándo |
| Workspaces | `workspaces` | `plan` lo sincroniza solo el webhook de Stripe |
| | `workspace_members` | Roles `owner`, `admin`, `member`. Los invitados **no** son miembros |
| | `workspace_invitations` | Token de un solo uso; se guarda su hash SHA-256; ligado al email invitado |
| Páginas | `pages` | Árbol (`parent_id`) + `path` con ancestros; `kind` página o base de datos; sección privada (`private_owner_id`); papelera (`archived_at`) |
| | `page_contents` | 1:1 con `pages`: `ydoc` (Yjs), `blocks` (snapshot BlockNote), `plain_text`, `search` (tsvector) |
| Permisos | `page_members` | Permiso explícito (`view` < `comment` < `edit` < `full_access`) sobre una página y su subárbol |
| | `share_links` | Enlaces con permiso; `allow_anonymous` = publicado en la web (solo `view`) |
| Bases de datos | `database_properties` | Esquema de la BD; exactamente una propiedad `title` |
| | `database_views` | Tabla, tablero o calendario; filtros, orden, agrupación y columnas en `config` |
| | `page_relations` | Valores de propiedades de tipo relación |
| Comentarios | `comment_threads`, `comments`, `comment_reactions` | El ancla al texto vive en el documento (marca de comentario de BlockNote con el id del hilo) |
| Archivos | `files` | Metadatos; binarios en el bucket privado `workspace-files` |
| IA | `page_chunks` | Fragmentos + embedding `vector(1024)`; sin acceso directo (solo RPC) |
| | `ai_conversations`, `ai_messages` | Chats privados de cada usuario |
| | `usage_events`, `usage_counters` | Libro de consumo inmutable + contador mensual para límites |
| Facturación | `plan_limits`, `billing_customers`, `subscriptions` | Escritura solo desde el servidor |
| Cumplimiento | `audit_log`, `data_requests` | Auditoría de acciones sensibles; solicitudes de exportación y borrado |

## 3. Páginas y bases de datos

- **Una base de datos es una página** con `kind = 'database'`. Puede ser de página completa o *inline* (`is_inline`, incrustada en otra página mediante un bloque personalizado del editor).
- **Las filas son páginas hijas** de la base de datos: el trigger rellena `database_id`; tienen título (`pages.title`, la propiedad `title`), contenido propio y `properties`.
- **Codificación de `properties`** (`{"<property_id>": valor}`), validada por trigger además de con Zod en la app:

| Tipo | Valor JSON |
|---|---|
| `text` | `"cadena"` (≤ 20.000 caracteres) |
| `number` | `42.5` |
| `select` | `"<id de opción>"` (las opciones están en `database_properties.config.options`) |
| `date` | `{"start": "2027-01-15", "end": null}` (o fecha-hora ISO) |
| `checkbox` | `true` / `false` |
| `title` | no se guarda aquí: es `pages.title` |
| `relation` | no se guarda aquí: filas de `page_relations` |

- Borrar una propiedad elimina su valor de todas las filas (trigger). Cambiar el tipo de una propiedad se hará con una RPC que convierta los valores en la misma transacción.
- **Orden** entre hermanos, propiedades y vistas: índices fraccionales (`position text collate "C"`), de modo que mover un elemento solo actualiza esa fila.
- **Consulta de vistas** (Fase 3): `query_database_rows(view_id, cursor, limit)`, función `security invoker` (respeta RLS) que traduce `config.filter` y `config.sorts` a SQL con operadores en lista blanca por tipo de propiedad (p. ej. número: `=`, `≠`, `<`, `≤`, `>`, `≥`, vacío; fecha: antes, después, entre; select: es, no es) y literales escapados con `format('%L')`. El calendario añade un rango de fechas; el tablero agrupa por una propiedad select.

## 4. Modelo de permisos

Nivel de acceso efectivo de un usuario sobre una página (`private.page_access`):

1. Si la página está en **su sección privada** (`private_owner_id = yo`) → `full_access`.
2. Si es una página **de workspace** y **soy miembro** del workspace → `full_access` (en el MVP los miembros no tienen restricciones por página).
3. Si no, el **máximo permiso explícito** (`page_members`) concedido sobre la página **o cualquiera de sus ancestros** (`page_id = any(path)`).
4. Si nada aplica → sin acceso.

Lo que se puede hacer con cada nivel:

| Acción | view | comment | edit | full_access |
|---|---|---|---|---|
| Ver página, subpáginas, contenido, propiedades | ✓ | ✓ | ✓ | ✓ |
| Comentar y reaccionar | | ✓ | ✓ | ✓ |
| Editar contenido, propiedades, vistas; crear subpáginas; mover a la papelera | | | ✓ | ✓ |
| Compartir (permisos y enlaces) y borrar definitivamente desde la papelera | | | | ✓ |

**Invitados**: usuarios sin membresía en el workspace, con acceso solo a lo compartido. Un enlace `comment`/`edit` exige sesión; al abrirlo se crea su `page_members` vinculado al enlace, de modo que **borrar el enlace revoca esos accesos** (`on delete cascade`).

**Publicar en la web**: enlace `view` con `allow_anonymous`. La lectura anónima se hace con la RPC `get_shared_page(token, page_id)`, que solo devuelve la página enlazada o sus descendientes no archivados. Las imágenes se sirven con URLs firmadas generadas por el servidor.

### Cómo se protege `pages`

- **Lectura**: tres políticas permisivas (miembro y no privada · privada mía · `path && mis páginas concedidas`), todas con subconsultas que Postgres evalúa una vez por sentencia.
- **Escritura**: `WITH CHECK` se evalúa **después** de los triggers `BEFORE`, es decir, con el `path` ya recalculado; por eso mover una página a un lugar sin permiso falla.
- **Columnas de sistema** (`path`, `database_id`, `created_by`, `last_edited_by`, fechas): sin privilegio de escritura para `authenticated`, y además el trigger las recalcula o restaura.
- **Movimientos**: el trigger impide ciclos y cambios de workspace; otro trigger propaga `path`, sección privada y papelera a todo el subárbol.
- **Límite del plan**: trigger `BEFORE INSERT` que cuenta páginas del workspace (con un *advisory lock* para evitar carreras) y lanza `plan_limit_pages`.

### Errores que la app traduce

Los errores de negocio se lanzan con `SQLSTATE P0001` y un mensaje-clave (`plan_limit_pages`, `plan_limit_ai`) que la app mapea a textos de i18n y a la invitación a mejorar de plan.

## 5. Ciclo de vida del contenido

| Fase | Fuente de verdad | Quién escribe |
|---|---|---|
| 2 (editor sin colaboración) | `page_contents.blocks` | Server Action con control de versión optimista (`version`) |
| 4 en adelante | `page_contents.ydoc` | Solo el servidor de colaboración; deriva `blocks` y `plain_text` en cada guardado. Se retira el permiso de `UPDATE` a `authenticated` |

En la primera apertura tras la Fase 4, el servidor convierte `blocks` a Yjs (`blocksToYXmlFragment`). Cualquier cambio de contenido iniciado por el servidor (p. ej. insertar texto generado por la IA) se aplica **a través del documento Yjs**, nunca escribiendo `blocks` directamente.

## 6. Tiempo real

Triggers que llaman a `realtime.send()` con **solo identificadores** en canales privados; la política sobre `realtime.messages` usa `private.can_read_topic()`:

| Canal | Quién puede escuchar | Eventos |
|---|---|---|
| `ws:<workspace_id>` | Miembros | `page_changed` (páginas de workspace) |
| `user:<user_id>` | Ese usuario | `page_changed` (sus páginas privadas) |
| `db:<database_id>` | Quien puede ver la BD | `row_changed`, `schema_changed` |
| `page:<page_id>` | Quien puede ver la página | `comments_changed` |

Los clientes no pueden emitir (no hay política de `INSERT`). La presencia y los cursores del editor van por Yjs (awareness), no por Supabase.

## 7. IA

- **Indexado**: al cambiar `plain_text` (comparando `content_hash`) un trigger encola la página en `private.index_queue`. Un job programado trocea por bloques (~400–600 tokens), calcula embeddings con Voyage (`voyage-4`, 1024 dimensiones) y reemplaza los fragmentos de esa página.
- **Recuperación**: `match_page_chunks(workspace_id, embedding, n)` filtra por workspace y **por permisos del usuario** dentro de la BD. Se combinará con búsqueda por texto (`page_contents.search`) para preguntas con nombres propios.
- **Consumo**: `private.reserve_ai_credits(workspace_id, créditos)` bloquea el contador del mes y falla con `plan_limit_ai` si no hay saldo. Solo la invoca el servidor (no tiene permiso `authenticated`). Tras la respuesta se registra en `usage_events` el consumo real y se ajusta el contador.

## 8. Validación del borrador

`validacion/` contiene unos *stubs* mínimos de Supabase y una prueba (pgTAP) con 45 comprobaciones: aislamiento entre workspaces, sección privada, invitados de solo lectura, movimientos y ciclos, herencia de la sección privada, papelera en cascada, validación de propiedades, enlaces públicos, invitaciones ligadas al email, límite de páginas y de créditos de IA. Además se comprobó que la búsqueda vectorial devuelve fragmentos al propietario y ninguno a un usuario ajeno. Todas pasan en Postgres 16 + pgvector.

Para repetirla (con un Postgres local que tenga `pgvector` y `pgtap`):

```bash
createdb mvp
psql -d mvp -f docs/fase-0/validacion/supabase_stubs.sql
psql -d mvp -f docs/fase-0/schema.sql
psql -d mvp -f docs/fase-0/validacion/rls_smoke_test.sql   # todas las líneas deben ser "ok"
```

En la Fase 1 esto se sustituye por `supabase start` + `supabase test db` con la imagen real de Supabase.
