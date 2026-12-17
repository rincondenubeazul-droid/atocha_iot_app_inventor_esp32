# Notas Orbi

Espacio de trabajo todo-en-uno: páginas anidadas, editor de bloques, bases de datos con vistas, colaboración en tiempo real e IA. Interfaz en español, preparada para más idiomas.

> Proyecto en desarrollo por fases. Estado actual, decisiones y convenciones: [`CLAUDE.md`](./CLAUDE.md). Plan completo: [`docs/fase-0/PLAN.md`](./docs/fase-0/PLAN.md).

## Requisitos

- Node.js 22 o superior y pnpm 10 (`corepack enable`).
- Docker (para Supabase local).

## Arranque local

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm db:start        # Supabase local: API :54321, Mailpit :54324
pnpm dev             # http://localhost:3000
```

Los emails de confirmación, recuperación e invitación llegan a Mailpit: <http://127.0.0.1:54324>.

¿Solo quieres probarla en Windows? Guía paso a paso: [`docs/PROBAR-EN-WINDOWS.md`](./docs/PROBAR-EN-WINDOWS.md).

App de Android para Google Play: [`docs/GOOGLE-PLAY.md`](./docs/GOOGLE-PLAY.md).

## Comprobaciones

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test   # código
pnpm db:test                                                       # RLS y RPC (pgTAP)
pnpm build && pnpm test:e2e                                        # flujo crítico (Playwright + axe)
```

## Estructura

```
apps/web          Next.js (App Router): landing, auth, app y páginas legales
packages/db       Tipos de la base de datos generados por Supabase
packages/shared   Constantes, códigos de error y esquemas Zod compartidos
supabase/         Configuración, migraciones, seed y tests pgTAP
docs/             Plan y modelo de datos
```
