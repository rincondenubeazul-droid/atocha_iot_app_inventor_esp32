# CLAUDE.md — Notas Orbi

SaaS de notas y bases de datos todo-en-uno (páginas anidadas, editor de bloques, bases de datos con vistas, colaboración en tiempo real, IA). Público general, interfaz en español primero y preparada para i18n. Marca, logo y textos propios: no copiar diseño ni assets de Notion.

## Estado

- **Fase 1 (fundaciones, auth y workspaces): terminada. Fase 2 (editor de bloques): en curso** (OK del usuario el 2026-12-15).
- Plan y decisiones: `docs/fase-0/PLAN.md` · Modelo de datos: `docs/fase-0/MODELO-DATOS.md` · SQL de referencia: `docs/fase-0/schema.sql` (la fuente de verdad ya son las migraciones de `supabase/migrations/`).
- Rama de trabajo: `claude/notion-saas-mvp-7qqwl4`.
- **Nombre del producto: Notas Orbi** (elegido por el usuario; se configura con `NEXT_PUBLIC_APP_NAME`). Pendiente: dominio y comprobación de marca antes del lanzamiento.
- Respuestas por defecto a las preguntas de `PLAN.md` §9 (el usuario dijo «continúa» sin contestarlas; **confirmar antes de la fase que dependa de cada una**): monorepo en este repositorio; Hocuspocus en Fly.io (F4); 10 €/miembro/mes por workspace (F6); Opus 5.5 + Voyage (F5); límites de plan propuestos; todo en la UE + Upstash, Resend, Sentry y PostHog; email con contraseña + Google.
- Pendiente arrastrado a la Fase 7: exportación de datos y borrado de cuenta (la política de privacidad los promete «antes del lanzamiento»), textos legales definitivos (hay marcadores `[TITULAR]`, `[NIF]`, `[EMAIL_PRIVACIDAD]`…), Lighthouse CI, CSP con nonce/SRI.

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
- **Monorepo**: pnpm + Turborepo. Hoy: `apps/web`, `packages/db` (tipos generados), `packages/shared` (constantes, códigos de error y esquemas Zod compartidos), `supabase/`. Llegarán `packages/editor-schema` (F2), `apps/collab` (F4) y `packages/config` si hace falta compartir configuración.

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
| `pnpm dev` | Web en `http://localhost:3000` |
| `pnpm build` · `pnpm --filter web start` | Build de producción y servidor |
| `pnpm format` · `pnpm format:check` | Prettier |
| `pnpm lint` · `pnpm typecheck` | ESLint y TypeScript |
| `pnpm test` | Tests unitarios (Vitest) |
| `pnpm test:e2e` | E2E (Playwright + axe) contra `pnpm start` |

Arranque local: `cp apps/web/.env.example apps/web/.env.local` → `pnpm db:start` → `pnpm dev`. Los emails de confirmación e invitación se ven en Mailpit (`http://127.0.0.1:54324`).

Notas prácticas:

- `supabase` es una devDependency: fuera de los scripts de pnpm usar `pnpm exec supabase …`. `supabase status -o env` da `API_URL`, `SECRET_KEY`, `PUBLISHABLE_KEY` y `MAILPIT_URL`.
- `supabase migration new <nombre> </dev/null` (sin redirigir la entrada estándar se queda esperando en entornos no interactivos).
- En el sandbox de Claude Code en la nube: `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` y `SUPABASE_TELEMETRY_DISABLED=1` para `db:start`.
- E2E: necesitan Supabase local arrancado y `pnpm build` hecho; los usuarios de prueba se crean con la API de administración usando `SECRET_KEY` (de `supabase status`, no de `.env.local`) y los emails se leen de Mailpit. Si el Chromium instalado no coincide con Playwright 1.66: `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium pnpm test:e2e`.
- E2E y Cache Components: Next mantiene la página anterior montada y oculta (`<Activity>`), así que hay que usar localizadores por rol (`getByRole`), que ignoran el contenido oculto.
- Google: crear credenciales OAuth, exportar `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`/`_SECRET`, poner `"enabled": true` en `supabase/config.jsonc` y `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`.
- CI (`.github/workflows/ci.yml`): `checks` (formato, lint, tipos, unitarios, guardia de `@blocknote/xl-*`), `database` (lint del esquema, pgTAP, deriva de tipos), `e2e` y `secrets` (gitleaks). Dependabot semanal.
