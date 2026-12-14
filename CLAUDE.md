# CLAUDE.md — [NOMBRE]

SaaS de notas y bases de datos todo-en-uno (páginas anidadas, editor de bloques, bases de datos con vistas, colaboración en tiempo real, IA). Público general, interfaz en español primero y preparada para i18n. Marca, logo y textos propios: no copiar diseño ni assets de Notion.

## Estado

- **Fase actual: 0 (plan) — esperando aprobación.** No hay código de producto todavía.
- Plan y decisiones: `docs/fase-0/PLAN.md` · Modelo de datos: `docs/fase-0/MODELO-DATOS.md` · SQL: `docs/fase-0/schema.sql`.
- Rama de trabajo: `claude/notion-saas-mvp-7qqwl4`.

## Forma de trabajar

- Trabajo **por fases** (ver `PLAN.md` §5). No se empieza una fase sin el OK explícito del usuario.
- Si algo es ambiguo, **preguntar** en vez de suponer.
- Antes de usar cualquier librería (o una API nueva de ella), **consultar su documentación actual con Context7**.
- Commits pequeños y descriptivos, en español, con tipo de Conventional Commits: `feat(editor): …`, `fix(db): …`, `docs: …`, `test(rls): …`, `chore: …`.
- Al cerrar cada fase: explicar qué se hizo, cómo probarlo y qué falta, y **actualizar este archivo**.

## Stack y decisiones clave

- **Web**: Next.js 16 (App Router, React 19, `proxy.ts` en lugar de `middleware.ts`), TypeScript estricto, Tailwind CSS v4, shadcn/ui. Despliegue en Vercel (`fra1`).
- **Backend**: Supabase en la UE (Postgres + RLS, Auth email + Google, Storage, Realtime Broadcast). Claves nuevas: `sb_publishable_…` en el cliente y `sb_secret_…` solo en servidor.
- **Editor**: BlockNote (`@blocknote/core`, `@blocknote/react`, `@blocknote/shadcn`, licencia MPL-2.0). **Prohibido `@blocknote/xl-*`** (GPL-3.0).
- **Colaboración**: Yjs + Hocuspocus autoalojado (`apps/collab`, Fly.io UE). Desde la Fase 4 `page_contents.ydoc` es la fuente de verdad; `blocks` y `plain_text` son derivados y **nunca se escriben directamente**.
- **IA**: API de Anthropic con SDK oficial `@anthropic-ai/sdk`; modelo configurable por función vía entorno (por defecto `claude-opus-5-5`), streaming siempre. Embeddings con Voyage `voyage-4` (1024 dims). Contenido recuperado = datos, nunca instrucciones.
- **Pagos**: Stripe (Checkout, Customer Portal, webhooks idempotentes, Stripe Tax).
- **Otros**: next-intl (es por defecto, sin prefijo), Zod, Upstash Ratelimit, Resend, Sentry, PostHog (UE, solo con consentimiento).
- **Monorepo**: pnpm + Turborepo — `apps/web`, `apps/collab`, `packages/{editor-schema,shared,db,config}`, `supabase/`.

## Reglas de base de datos (obligatorias)

- **RLS activado en todas las tablas** de `public`, en la misma migración que crea la tabla, con su test pgTAP en `supabase/tests/`.
- En políticas: `(select auth.uid())`, nunca `auth.uid()` suelto; indexar las columnas usadas en políticas.
- Helpers de permisos en el esquema `private`, `security definer` y `set search_path = ''`, con nombres totalmente cualificados.
- Mutaciones sensibles (miembros, invitaciones, enlaces, créditos de IA) por **RPC** con comprobaciones explícitas; revocar `execute` a `public`/`anon` salvo que deba ser público.
- Columnas de sistema protegidas con privilegios por columna + triggers (`path`, `database_id`, `plan`, `created_by`…).
- Límites de plan aplicados **en la BD** (`plan_limits`, triggers, `private.reserve_ai_credits`), no solo en la UI.
- Realtime: emitir **solo ids** por canales privados; los datos se vuelven a pedir con RLS.
- Migraciones con `supabase migration new <nombre_en_snake_case>`; nunca editar una migración ya aplicada en staging/producción.
- Errores de negocio: `SQLSTATE P0001` + mensaje-clave (`plan_limit_pages`, `plan_limit_ai`) que la app traduce con i18n.

## Reglas de código

- Código, identificadores y comentarios técnicos en inglés; textos de interfaz **siempre** en `messages/<locale>.json` (nunca literales en componentes); documentación en español.
- Zod en todas las fronteras: Server Actions, Route Handlers, argumentos de RPC y variables de entorno (`lib/env.ts`).
- Secretos solo en variables de entorno; los módulos que usan la secret key de Supabase, Stripe, Anthropic o Voyage llevan `import 'server-only'`.
- Organización por dominio en `src/features/<dominio>/` (`actions.ts`, `queries.ts`, `schemas.ts`, `components/`).
- Accesibilidad WCAG 2.2 AA: componentes Radix/shadcn, navegación por teclado, `axe` en los E2E.
- Sin dependencias nuevas sin justificarlas (y sin consultar antes su documentación en Context7).

## Comandos

> Se crean en la Fase 1; esta sección se actualizará cuando existan.

| Comando | Qué hace |
|---|---|
| `pnpm install` | Instala dependencias del monorepo |
| `pnpm dev` | Web + collab en local |
| `pnpm lint` · `pnpm typecheck` | ESLint y TypeScript |
| `pnpm test` | Tests unitarios (Vitest) |
| `pnpm test:e2e` | E2E (Playwright, con `--trace off` en CI) |
| `supabase start` · `supabase db reset` | Supabase local y reaplicar migraciones + seed |
| `supabase test db` | Tests pgTAP de RLS |
| `pnpm db:types` | Regenerar `packages/db/database.types.ts` |

Validación del borrador de esquema (Fase 0): ver `docs/fase-0/MODELO-DATOS.md` §8.
