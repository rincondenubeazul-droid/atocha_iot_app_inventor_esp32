# [NOMBRE] — Plan técnico del MVP (Fase 0)

> Estado: **pendiente de aprobación**. No se escribe código de producto hasta tu OK.
> Documentos de esta fase:
> - `PLAN.md` (este): arquitectura, decisiones, estructura del repo, fases, riesgos y preguntas.
> - [`MODELO-DATOS.md`](./MODELO-DATOS.md): modelo de datos, permisos y RLS explicados.
> - [`schema.sql`](./schema.sql): esquema SQL completo propuesto (validado en Postgres 16 con pgvector; ver `validacion/`).

---

## 0. Resumen

- **Producto**: espacio de trabajo todo-en-uno (páginas anidadas, editor de bloques, bases de datos con vistas, colaboración en tiempo real, IA) para público general, en español primero.
- **Arquitectura**: Next.js 16 en Vercel + Supabase (Postgres con RLS, Auth, Storage, Realtime) + **un servidor de colaboración Yjs (Hocuspocus) desplegado aparte**, porque Vercel no mantiene WebSockets.
- **Editor**: **BlockNote** (sobre Tiptap/ProseMirror) por tiempo de salida al mercado y por su modelo de bloques; solo paquetes con licencia MPL-2.0.
- **Seguridad**: RLS en todas las tablas desde la primera migración, con un modelo de permisos por árbol de páginas ya probado (45 comprobaciones automáticas superadas sobre el borrador).
- **Esfuerzo estimado del MVP**: **54–74 días de desarrollo** (≈ 11–15 semanas de una persona senior a tiempo completo), más tu tiempo de revisión y de alta de cuentas.

---

## 1. Arquitectura

```mermaid
flowchart LR
  U[Navegador] -->|HTTPS| V["Vercel · Next.js 16<br/>RSC · Server Actions · Route Handlers · Cron"]
  U -->|WebSocket Yjs| C["Servidor de colaboración<br/>Hocuspocus · Fly.io (UE)"]
  U -->|Broadcast privado| SR[(Supabase Realtime)]
  U -->|Subida directa con URL firmada| ST[(Supabase Storage)]
  V -->|supabase-js con JWT del usuario → RLS| DB[("Supabase Postgres (UE)<br/>RLS · pgvector · pg_cron")]
  C -->|estado Yjs + snapshot JSON| DB
  DB -->|realtime.send · solo ids| SR
  V --> A[API de Anthropic]
  V --> VO[Voyage AI · embeddings]
  V <-->|Checkout · Portal · webhooks| S[Stripe]
  V --> R[Upstash Redis · rate limit]
  V --> M[Resend · emails]
  V -.-> O[Sentry · PostHog UE]
```

### Componentes

| Componente | Responsabilidad | Dónde |
|---|---|---|
| `apps/web` (Next.js 16, App Router) | Landing, app, Server Actions, API de IA, webhooks de Stripe, cron de indexado, exportaciones | Vercel (región `fra1`) |
| `apps/collab` (Hocuspocus) | Sincronización Yjs, presencia y cursores, persistencia del documento | Fly.io (región Frankfurt), 1 instancia al inicio |
| Supabase | Postgres (datos + RLS + pgvector + pg_cron), Auth (email + Google), Storage (bucket privado), Realtime (Broadcast) | Proyecto en UE (Frankfurt) |
| Stripe | Suscripciones, Checkout, Customer Portal, Stripe Tax | — |
| Anthropic | Resumir, reescribir, continuar, chat | API |
| Voyage AI | Embeddings para RAG (Anthropic no ofrece endpoint de embeddings; Voyage es el proveedor que recomienda) | API |
| Upstash Redis | Rate limiting de API de IA, auth y endpoints públicos | Región UE |
| Resend | Emails transaccionales (invitaciones, avisos) y SMTP de Supabase Auth | — |
| Sentry / PostHog | Errores (web + collab) / analítica de producto (solo con consentimiento) | Regiones UE |

### Flujos principales

1. **Leer y escribir datos**: los Server Components y Server Actions usan el cliente de Supabase con el JWT del usuario, así que **toda lectura o escritura pasa por RLS**. La *secret key* de Supabase solo se usa en módulos `server-only` concretos (webhooks, cron, exportación, servidor de colaboración).
2. **Editar una página** (desde la Fase 4): el navegador abre un WebSocket con el servidor de colaboración enviando el access token de Supabase; el servidor verifica el JWT con el JWKS del proyecto, consulta `private.page_access_for_user()` y abre la conexión en solo lectura si el permiso es `view` o `comment`. Hocuspocus guarda el estado Yjs con debounce y, a la vez, un snapshot JSON (`blocks`) y el texto plano (`plain_text`) para búsqueda, IA, exportación y páginas públicas.
3. **Cambios en el árbol y en las bases de datos**: triggers de Postgres emiten por Realtime Broadcast **solo ids** a canales privados (`ws:<id>`, `user:<id>`, `db:<id>`, `page:<id>`); el cliente vuelve a pedir los datos por la API, con RLS. Así nunca se filtran títulos de páginas privadas a otros miembros.
4. **IA**: Route Handler con streaming → rate limit (Upstash) → reserva atómica de créditos en BD → llamada a Anthropic → ajuste del consumo con los tokens reales. El chat recupera fragmentos con `match_page_chunks()`, que **aplica los permisos del usuario dentro de la propia BD**.
5. **Facturación**: Checkout → webhook firmado e idempotente → `subscriptions` → `workspaces.plan`. Los límites viven en `plan_limits` y se aplican **en la BD** (trigger de páginas, función de créditos), no solo en la UI.

---

## 2. Decisiones técnicas

### 2.1 Editor: BlockNote (frente a Tiptap)

| Criterio | BlockNote | Tiptap "a pelo" |
|---|---|---|
| UX de bloques tipo Notion (menú "/", asa de arrastre, menú lateral, anidado, barra de formato) | De serie | Hay que construirla (semanas), o pagar la plantilla Notion-like |
| Bloques pedidos (texto, títulos, listas, tareas, cita, código, imagen, divisor) y atajos Markdown | De serie | Extensiones + trabajo de UI |
| Modelo de documento | JSON de bloques con id estable → ideal para trocear (RAG), exportar y anclar comentarios | ProseMirror JSON genérico |
| Colaboración Yjs | Integrada (`withCollaboration`), utilidades Yjs ↔ bloques en servidor (`@blocknote/server-util`) | Integrada |
| Comentarios | `CommentsExtension` con `ThreadStore` intercambiable | Comentarios gestionados de Tiptap son de pago (Cloud) |
| Integración con nuestro stack | Paquete `@blocknote/shadcn` | — |
| Flexibilidad extrema | Menor, pero expone el editor Tiptap subyacente y API de bloques personalizados | Máxima |
| Licencia | Núcleo **MPL-2.0** (apto para SaaS cerrado). Los paquetes `@blocknote/xl-*` (IA, PDF, DOCX) son **GPL-3.0** o licencia comercial | Núcleo MIT; extensiones básicas antes Pro ya son abiertas (drag handle, unique-id…) |

**Decisión**: BlockNote. Reglas: **prohibido instalar `@blocknote/xl-*`** (lo controla CI). La IA la implementamos nosotros (de todas formas la necesitamos con Anthropic, límites por plan y RAG). La exportación PDF/DOCX queda fuera del MVP (Markdown sí, con la API del núcleo). Fijamos versión exacta porque su API sigue evolucionando.

### 2.2 Resto de decisiones

| Tema | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| Framework | Next.js 16 (App Router, React 19, Turbopack, `proxy.ts`), TypeScript estricto | — | Pedido; se fija la última versión estable al iniciar la Fase 1 |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) + lucide | — | Accesibilidad de base (Radix) y control del diseño propio |
| Monorepo | pnpm workspaces + Turborepo | Repo único | El servidor de colaboración comparte el esquema del editor con la web |
| Colaboración | **Hocuspocus autoalojado en Fly.io (UE)** | Liveblocks / Tiptap Cloud (gestionados, de pago por uso) · Supabase Realtime como transporte Yjs (sin persistencia ni garantías de orden) | Open source (MIT), datos en la UE, coste bajo; contra: un segundo servicio que operar |
| Fuente de verdad del contenido | Fase 2: `blocks` (JSON). **Desde la Fase 4: `ydoc` (Yjs)**, y `blocks`/`plain_text` pasan a ser derivados | Bloques como filas en Postgres | Filas por bloque + CRDT = conflictos y complejidad; el snapshot cubre búsqueda, IA y SSR |
| Permisos | Miembros del workspace → acceso total a páginas de workspace; sección privada por usuario; permisos explícitos por página que heredan los descendientes (`path`) | Permisos por página para todo | Cubre el MVP con RLS rápida; los permisos finos para miembros, después |
| Filtros y orden de BD | RPC `query_database_rows` en SQL con **lista blanca** de operadores por tipo, `format('%L')`, paginación por cursor y `security invoker` (respeta RLS) | Filtrar en el cliente | Escala, pagina y funciona igual en tabla, tablero y calendario |
| Realtime de datos | Broadcast privado desde triggers con **solo ids** | Postgres Changes | Escala mejor y evita filtrar datos de páginas privadas |
| i18n | `next-intl`, `localePrefix: 'as-needed'` (español sin prefijo, `/en` en el futuro), mensajes ICU | — | Estándar en App Router; SEO con `hreflang` |
| Validación | Zod en **todas** las fronteras (Server Actions, Route Handlers, args de RPC, variables de entorno) | — | Pedido |
| Rate limiting | `@upstash/ratelimit` (Redis UE) | Contadores en Postgres | No carga la BD y funciona en funciones serverless |
| Embeddings | Voyage `voyage-4` (1024 dims, multilingüe) | OpenAI / modelos locales | Recomendado por Anthropic, buena calidad en español |
| IA (modelos) | Configurables por función vía entorno; **por defecto `claude-opus-5-5`** en todo (ver §2.3) | — | Tú decides el equilibrio calidad/coste |
| Emails | Resend (también como SMTP de Supabase Auth) | SMTP por defecto de Supabase | El SMTP por defecto de Supabase no sirve para producción |
| Observabilidad | Sentry (sin PII, sin replay) + PostHog UE (tras consentimiento) + logs estructurados (pino) en collab | — | Pedido; compatible con RGPD |
| Tests | Vitest (unitarios), pgTAP (`supabase test db`) para RLS, Playwright (E2E + axe) | — | Las políticas RLS se prueban como código |

### 2.3 IA: modelos, coste y límites

Precios por millón de tokens (API de Anthropic): Opus 5.5 4 $/20 $ · Sonnet 5.5 2 $/10 $ · Haiku 5.5 0,10 $/0,50 $.

| Acción (supuesto de tokens) | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 |
|---|---|---|---|
| Reescribir / resumir selección (1,5 k entrada, 0,5 k salida) | ≈ 0,016 $ | ≈ 0,008 $ | ≈ 0,0004 $ |
| Pregunta al chat RAG (10 k entrada, 0,8 k salida) | ≈ 0,056 $ | ≈ 0,028 $ | ≈ 0,0014 $ |

*(Estimaciones; el razonamiento interno consume tokens de salida adicionales, que se minimizan con `effort: low` en acciones simples.)*

- **Unidad de límite**: 1 crédito = 0,001 $ de coste real de API. Se reserva una estimación antes de llamar y se ajusta con los tokens reales después. La UI muestra "% de IA usado este mes", independiente del modelo.
- **Propuesta**: Free 300 créditos/mes (≈ 0,30 $ de coste máximo por workspace); Pro 6.000 créditos/mes por workspace (≈ 6 $). Con Opus 5.5 en todo, Pro equivale a unas 370 acciones inline o unas 100 preguntas al chat al mes.
- **Optimización**: caché de prompts en el prompt de sistema y el historial del chat; `effort` bajo en acciones simples; `max_tokens` por acción; streaming siempre.
- **Seguridad**: el contenido recuperado del workspace se trata como **datos, no instrucciones** (defensa ante prompt injection en páginas compartidas); el chat no tiene herramientas con efectos en el MVP; la salida se renderiza como Markdown saneado.
- **Privacidad**: la API de Anthropic no entrena con los datos de la API; habrá que declararla como subencargado (transferencia internacional) en la política de privacidad.

---

## 3. Modelo de datos (resumen)

Detalle completo en [`MODELO-DATOS.md`](./MODELO-DATOS.md) y SQL en [`schema.sql`](./schema.sql).

```mermaid
erDiagram
  workspaces ||--o{ workspace_members : tiene
  workspaces ||--o{ pages : contiene
  pages ||--o{ pages : "hijas (parent_id)"
  pages ||--|| page_contents : contenido
  pages ||--o{ database_properties : "si es BD"
  pages ||--o{ database_views : "si es BD"
  database_properties ||--o{ page_relations : relación
  pages ||--o{ page_members : "permisos explícitos"
  pages ||--o{ share_links : enlaces
  share_links ||--o{ page_members : "concedidos por enlace"
  pages ||--o{ comment_threads : hilos
  comment_threads ||--o{ comments : comentarios
  pages ||--o{ page_chunks : "fragmentos RAG"
  workspaces ||--o{ subscriptions : facturación
  workspaces ||--o{ usage_counters : consumo
```

Claves: una **base de datos es una página** (`kind = 'database'`) y sus **filas son páginas hijas** con `properties` (JSONB validado por trigger); `path uuid[]` con todos los ancestros permite comprobar permisos heredados con un índice GIN; columnas de sistema protegidas por privilegios de columna + triggers.

---

## 4. Estructura del repositorio

```
.
├── CLAUDE.md                      # decisiones, convenciones y comandos (vivo)
├── apps/
│   ├── web/                       # Next.js 16
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── [locale]/
│   │   │   │   │   ├── (marketing)/       # landing, precios, legal (estático, SEO)
│   │   │   │   │   ├── (auth)/            # entrar, registro, recuperar contraseña
│   │   │   │   │   ├── (app)/             # requiere sesión
│   │   │   │   │   │   ├── onboarding/
│   │   │   │   │   │   └── w/[workspaceSlug]/
│   │   │   │   │   │       ├── p/[pageId]/      # página o base de datos
│   │   │   │   │   │       ├── ajustes/         # miembros, facturación, datos personales
│   │   │   │   │   │       └── papelera/
│   │   │   │   │   └── s/[token]/         # página publicada (pública)
│   │   │   │   ├── api/                   # ai/, stripe/webhook, cron/, files/[id], export/
│   │   │   │   ├── auth/callback/route.ts
│   │   │   │   ├── sitemap.ts · robots.ts
│   │   │   ├── features/          # por dominio: workspaces, pages, editor, databases,
│   │   │   │                      # sharing, comments, ai, billing, privacy
│   │   │   │                      #   (actions.ts · queries.ts · schemas.ts · components/)
│   │   │   ├── components/ui/     # shadcn/ui
│   │   │   ├── lib/               # supabase/{server,browser,admin}.ts, env.ts, ratelimit.ts,
│   │   │   │                      # analytics.ts, errors.ts
│   │   │   ├── i18n/              # routing.ts, request.ts
│   │   │   └── proxy.ts           # refresco de sesión, i18n, cabeceras de seguridad
│   │   ├── messages/es.json
│   │   └── e2e/                   # Playwright
│   └── collab/                    # Hocuspocus (Node) · Dockerfile · fly.toml
│       └── src/{index,auth,persistence}.ts
├── packages/
│   ├── editor-schema/             # esquema BlockNote compartido + conversión Yjs ↔ bloques ↔ texto
│   ├── shared/                    # Zod compartido (propiedades, filtros, vistas), errores, constantes
│   ├── db/                        # tipos generados de Supabase (database.types.ts)
│   └── config/                    # tsconfig, eslint, prettier
├── supabase/
│   ├── config.toml
│   ├── migrations/                # derivadas de docs/fase-0/schema.sql
│   ├── tests/                     # pgTAP: una batería por tabla/política
│   └── seed.sql                   # datos de demo para local y E2E
├── docs/                          # plan, ADRs, legal (borradores), runbooks
└── .github/workflows/             # ci.yml, e2e.yml, deploy-collab.yml, db-migrate.yml
```

**CI (GitHub Actions)**: `lint` + `typecheck` + `vitest` → `supabase start` + `db reset` + `supabase test db` + `db lint` → build + Playwright (Chromium) contra Supabase local → Lighthouse CI en la landing. Además: Dependabot, `pnpm audit`, escaneo de secretos (gitleaks) y una regla que falla si aparece `@blocknote/xl-`.
**Entornos**: local (Supabase CLI en Docker) · staging (proyecto Supabase aparte + previews de Vercel) · producción. Las migraciones se aplican a producción desde CI en `main` con aprobación manual.

---

## 5. Fases, entregables y estimación

Estimaciones en días de desarrollo efectivos (una persona senior). Cada fase termina con: resumen de lo hecho, cómo probarlo, qué falta y `CLAUDE.md` actualizado.

| Fase | Alcance | Días |
|---|---|---|
| **0. Plan** | Este documento, esquema SQL validado, estructura del repo, `CLAUDE.md` | hecho |
| **1. Fundaciones, auth y workspaces** | Monorepo, CI, entornos; migraciones + pgTAP; registro/entrada con email (verificación, recuperación) y Google; onboarding y creación de workspace; invitaciones por email y gestión de miembros; árbol lateral (secciones Workspace/Privado, crear, renombrar, arrastrar para mover, papelera, búsqueda rápida por título); i18n; tema claro/oscuro; Sentry y PostHog con banner de cookies; páginas legales provisionales | 8–11 |
| **2. Editor de bloques** | BlockNote + shadcn; todos los bloques pedidos, menú "/", arrastrar, atajos Markdown; título, icono y portada; bloque "subpágina"; imágenes a Storage (URL firmada + ruta `/api/files/[id]` con permisos); guardado con control de versión optimista; exportar a Markdown | 6–8 |
| **3. Bases de datos** | Crear BD (página o inline); propiedades título, texto, número, select, fecha, checkbox, relación; vistas tabla (virtualizada, edición en celda), tablero (agrupar por select, arrastrar) y calendario (mensual, arrastrar fechas); filtros y orden por vista; RPC de consulta paginada; fila abierta como página; tiempo real de filas | 12–16 |
| **4. Colaboración y compartir** | Servidor Hocuspocus (auth JWT, permisos, solo lectura, persistencia); migración de `blocks` a Yjs; cursores y presencia; comentarios (hilos, resolver, reacciones); diálogo de compartir (invitar por email, enlace con permisos, publicar en la web, revocar); página pública `/s/[token]` | 9–12 |
| **5. IA** | Resumir, reescribir y continuar en el editor con streaming; cola de indexado + embeddings; chat del workspace con citas; créditos por plan, rate limit y panel de consumo; evaluación mínima con un workspace semilla | 7–10 |
| **6. Facturación** | Stripe Checkout (mensual/anual), Customer Portal, webhooks idempotentes, sincronización de plan y asientos, comportamiento al bajar de plan, Stripe Tax, avisos de pago fallido | 4–6 |
| **7. Endurecimiento y lanzamiento** | Exportación ZIP y borrado de cuenta (RGPD); textos legales definitivos; landing, precios y SEO; Lighthouse > 90; auditoría WCAG AA; revisión de seguridad; prueba de carga del collab; checklist de lanzamiento | 7–10 |
| **Total** | | **54–74** |

**Cómo se probará cada fase** (criterios de aceptación resumidos):
- F1: registrarse con email y con Google, crear workspace, invitar a otra cuenta, crear/mover/archivar/restaurar páginas, ver que un usuario ajeno no ve nada (`pnpm test`, `supabase test db`, E2E de registro).
- F2: escribir una página con todos los tipos de bloque, reordenar, subir imagen, recargar y comprobar que todo persiste; exportar a Markdown.
- F3: crear una BD de tareas, añadir propiedades, filtrar, ordenar y cambiar entre tabla, tablero y calendario; los cambios aparecen en otra pestaña.
- F4: dos navegadores editan la misma página a la vez con cursores visibles; un invitado de solo lectura no puede editar; una página publicada se ve sin sesión.
- F5: resumir y reescribir con streaming; el chat responde con citas solo de páginas a las que el usuario tiene acceso; al agotar créditos aparece el aviso de mejora de plan.
- F6: pagar con tarjeta de prueba, el workspace pasa a Pro al instante; cancelar desde el portal y volver a Free al final del periodo.

---

## 6. Riesgos

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| 1 | Servidor de colaboración fuera de Vercel (otro despliegue, WebSockets, escalado) | Alto | Hocuspocus con health checks y reinicio automático; 1 instancia → Redis para escalar; si cae, el editor pasa a solo lectura con aviso |
| 2 | Pérdida o divergencia de contenido Yjs ↔ snapshot | Alto | Yjs es la única fuente de verdad desde la Fase 4; **ningún proceso escribe `blocks` directamente**; snapshots periódicos de `ydoc` para recuperación; tests de ida y vuelta |
| 3 | Errores en RLS (fugas entre workspaces) | Crítico | Tests pgTAP por política en CI; helpers `security definer` con `search_path = ''`; privilegios por columna; revisión de los *advisors* de Supabase |
| 4 | Rendimiento de RLS con árboles grandes | Medio | `path` + índice GIN, `(select auth.uid())`, funciones cacheadas por sentencia; medir con `explain analyze` en datos sintéticos (10 k páginas) |
| 5 | Consultas de BD sobre JSONB lentas o inseguras | Medio | RPC con lista blanca y `%L`; índice GIN; límite de filas en Free; paginación por cursor |
| 6 | Búsqueda vectorial filtrada por workspace con HNSW devuelve pocos resultados | Medio | pgvector ≥ 0.8 con `iterative_scan`, o búsqueda exacta por workspace (rápida a esta escala); validar en la Fase 5 |
| 7 | Coste de IA por encima del ingreso | Alto | Créditos basados en coste real, reserva atómica, rate limit, modelo configurable por función, alertas de gasto |
| 8 | Prompt injection a través de páginas compartidas | Medio | Contenido recuperado como datos; sin herramientas con efectos; nunca se mezcla con instrucciones de sistema |
| 9 | Licencias del editor (GPL en `xl-*`) | Medio | Prohibido por CI; IA y exportaciones propias |
| 10 | Cumplimiento RGPD / fiscal (IVA UE, facturación) | Alto | Datos en la UE; DPA con cada subencargado; Stripe Tax; si la sociedad es española, revisar con asesor el calendario vigente de VERI\*FACTU y si las facturas de Stripe son suficientes; textos legales revisados por abogado |
| 11 | Verificación de la app de Google OAuth y entregabilidad de emails | Medio | Empezar la verificación de marca de Google y el dominio de envío (SPF/DKIM/DMARC) en la Fase 1, no al final |
| 12 | Alcance (Notion es enorme) | Alto | Lista explícita de "fuera del MVP" (§8); cualquier añadido requiere tu OK |
| 13 | API de BlockNote aún en evolución | Bajo | Versión fijada, tests E2E del editor y actualización controlada |
| 14 | Inserción de subárboles en una sola sentencia (detectado en la validación) | Bajo | Crear páginas de una en una; duplicar/importar subárboles mediante RPC dedicada |

---

## 7. Calidad, seguridad y legal (transversal)

- **Seguridad**: RLS en todas las tablas; mutaciones sensibles por RPC; secretos solo en variables de entorno validadas con Zod al arrancar; `import 'server-only'` en módulos con secret keys; CSP con nonce, HSTS, `frame-ancestors 'none'`; webhooks con firma verificada e idempotencia; subidas con tipo y tamaño validados y URLs firmadas de vida corta; rate limit en auth, IA, compartir y exportación; registro de auditoría de acciones sensibles; Dependabot y escaneo de secretos.
- **RGPD**: datos en la UE; banner de cookies con consentimiento previo (PostHog solo tras aceptar; Sentry sin cookies ni PII); registro de aceptación de términos y privacidad por versión; exportación completa (ZIP con Markdown + JSON + archivos) y borrado de cuenta (con transferencia o borrado de workspaces de los que seas único propietario); papelera con purga a 30 días; inventario de subencargados (Supabase, Vercel, Fly.io, Stripe, Anthropic, Voyage, Upstash, Resend, Sentry, PostHog).
- **Accesibilidad (WCAG 2.2 AA)**: primitivas Radix; árbol lateral con patrón ARIA *tree* y teclado completo; contraste verificado en los tokens de color; `prefers-reduced-motion`; axe en los E2E de páginas clave.
- **Rendimiento y SEO**: landing estática (SSG), `next/font`, `next/image`, JS mínimo en marketing; editor cargado bajo demanda; tablas virtualizadas; metadata, Open Graph, `sitemap.xml`, `robots.txt`, `hreflang` y datos estructurados; Lighthouse CI con umbral 90.
- **Analítica de producto**: eventos `signup_completed`, `workspace_created`, `page_created`, `database_created`, `ai_action_used`, `share_link_created`, `checkout_started`, `subscription_activated`, sin contenido de usuario en las propiedades.

---

## 8. Alcance

**Añadidos pequeños que propongo dentro del MVP** (los incluyo salvo que digas lo contrario): búsqueda rápida por título (Cmd/Ctrl+K), papelera con restauración, exportar página a Markdown, tema oscuro.

**Fuera del MVP**: plantillas; historial de versiones; menciones y notificaciones; BD con fórmulas, rollups, multiselección, personas y relaciones bidireccionales; importar desde otras herramientas; modo sin conexión; apps móviles; API pública; SSO/SAML; permisos por página entre miembros; exportar a PDF/DOCX.

---

## 9. Preguntas para ti (necesito respuesta antes de la Fase 1)

1. **Nombre y dominio**: ¿qué nombre de trabajo usamos en lugar de `[NOMBRE]`? ¿Tienes dominio?
2. **Repositorio**: este repo se llama `atocha_iot_app_inventor_esp32` y su README describe un prototipo IoT. ¿Construimos aquí el monorepo (sustituyendo el README) o prefieres un repositorio privado nuevo con el nombre del producto? *(Recomiendo uno nuevo; puedo crearlo yo.)*
3. **Colaboración**: ¿OK a Hocuspocus autoalojado en Fly.io (necesitarás cuenta), o prefieres un servicio gestionado de pago (Liveblocks / Tiptap Cloud) para no operar servidor?
4. **Facturación**: ¿suscripción **por workspace con precio por miembro** (recomendado; propuesta: 10 €/miembro/mes o 8 €/mes en anual) o por usuario? ¿Moneda EUR? ¿En qué **país está la entidad que factura**? (afecta a IVA, facturación y textos legales)
5. **Modelos de IA**: por defecto uso `claude-opus-5-5` en todas las funciones. ¿Lo mantenemos, o prefieres un modelo más barato para las acciones inline (p. ej. Haiku 5.5, unas 40 veces más barato) y reservar Opus para el chat? ¿OK a Voyage AI como proveedor de embeddings?
6. **Límites de planes**: ¿confirmas Free = 300 páginas (las filas de BD cuentan), 3 miembros, 10 invitados, 300 créditos de IA/mes, archivos de 5 MB; Pro = ilimitado, 100 invitados, 6.000 créditos/mes, archivos de 100 MB?
7. **Región y proveedores**: ¿OK a todo en la UE (Supabase Frankfurt, Vercel `fra1`, Fly.io Frankfurt) y a Upstash, Resend, Sentry y PostHog como proveedores adicionales?
8. **Registro**: ¿email con contraseña + Google, o prefieres enlace mágico por email en lugar de contraseña?
