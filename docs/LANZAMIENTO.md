# Checklist de lanzamiento — Notas Orbi

Lo que falta para abrir el producto al público, en orden. Cada punto dice **qué** hay que hacer, **dónde** y **cómo comprobarlo**. Lo marcado con 🔴 bloquea el lanzamiento.

## 1. Marca y dominio

- [ ] 🔴 **Comprobar la marca** «Notas Orbi» en la OEPM (España) y la EUIPO (UE), clases 9 y 42. Si está ocupada, el nombre se cambia con `NEXT_PUBLIC_APP_NAME` y `EMAIL_FROM`, y en los textos de `messages/es.json` donde aparezca a mano.
- [ ] 🔴 **Comprar el dominio** (por ejemplo `notasorbi.com` o `.es`) y apuntarlo a Vercel (Project → Settings → Domains). Redirigir `www` al dominio principal.
- [ ] Poner `NEXT_PUBLIC_SITE_URL=https://<dominio>` en Vercel (Production). Se usa en enlaces absolutos, `sitemap.xml`, `robots.txt`, canónicas, Open Graph y emails.
- [ ] Logo definitivo: hoy es un SVG propio (`src/components/layout/logo.tsx` y `src/app/icon.svg`). Si un diseñador hace otro, sustituir esos dos archivos y revisar la imagen social (`/api/og`).

## 2. Infraestructura (todo en la UE)

- [ ] 🔴 **Supabase**: proyecto en Fráncfort (`eu-central-1`), plan Pro (copias diarias y PITR opcional).
  - `pnpm exec supabase link --project-ref <ref>` y luego `pnpm exec supabase db push` para aplicar las migraciones.
  - Auth → URL Configuration: *Site URL* = dominio; *Redirect URLs* = `https://<dominio>/auth/callback` y `https://<dominio>/auth/confirm`.
  - Auth → Email templates: copiar las plantillas de `supabase/templates/` (o revisarlas allí).
  - Auth → SMTP: usar Resend (ver §3); sin SMTP propio Supabase limita a unos pocos emails por hora.
  - Activar Google (Auth → Providers) con las credenciales OAuth y `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`.
  - Comprobar que `pg_cron` está activo (`purge-trash`, `purge-expired-invitations`).
- [ ] 🔴 **Vercel**: proyecto con raíz `apps/web`, región `fra1` (ya en `vercel.json`) y todas las variables de `apps/web/.env.example` en Production y Preview. `AI_FAKE` **no** se pone en producción.
  - Schedules (`vercel.json`): `ai-index` (cada 15 min) y `files-cleanup` (diario, 02:41 UTC). Necesitan `CRON_SECRET` (cadena aleatoria de 32+ caracteres). Comprobar en el panel → Schedules que se ejecutan.
- [ ] 🔴 **Servidor de colaboración** (`apps/collab`) en Fly.io, Fráncfort:
  - `fly launch --no-deploy` con `apps/collab/fly.toml`, `fly secrets set SUPABASE_URL=… SUPABASE_SECRET_KEY=… COLLAB_ALLOWED_ORIGINS=https://<dominio>` y `fly deploy`.
  - Dominio `collab.<dominio>` con certificado (`fly certs add`) y `NEXT_PUBLIC_COLLAB_URL=wss://collab.<dominio>` en Vercel.
  - Pendiente conocido: la imagen Docker no se ha podido construir en el entorno de desarrollo. Hay que probar el primer `fly deploy` con calma.
- [ ] **Upstash Redis** (región UE) para el rate limit compartido: `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`. Sin ellas, cada instancia de Vercel tiene su propio límite en memoria.

## 3. Emails transaccionales

- [ ] 🔴 **Resend**: verificar el dominio (SPF, DKIM y DMARC en el DNS) y crear la clave → `RESEND_API_KEY`. `EMAIL_FROM="Notas Orbi <hola@<dominio>>"`.
- [ ] Configurar el SMTP de Supabase con Resend (host `smtp.resend.com`, usuario `resend`, contraseña = la clave) para confirmación de cuenta y recuperación de contraseña.
- [ ] Probar uno a uno: registro, recuperar contraseña, invitación a un workspace, compartir una página por email y aviso de pago fallido. Mirar que no caigan en spam (Gmail y Outlook).
- [ ] DMARC con `p=quarantine` cuando los informes salgan limpios.

## 4. Pagos (Stripe)

- [ ] 🔴 Activar la cuenta de Stripe (datos fiscales y bancarios del titular).
- [ ] Crear el producto «Pro» con dos precios por unidad (miembro): 10 €/mes y 96 €/año → `STRIPE_PRICE_PRO_MONTHLY` y `STRIPE_PRICE_PRO_YEARLY`.
- [ ] **Stripe Tax**: registrar el alta en IVA (España y, si aplica, la ventanilla única OSS de la UE) y activar el cálculo automático.
- [ ] **Customer Portal**: permitir cambiar de plan entre los dos precios, actualizar el método de pago, ver facturas y cancelar (al final del periodo).
- [ ] Webhook `https://<dominio>/api/stripe/webhook` con los eventos de `.env.example` → `STRIPE_WEBHOOK_SECRET`.
- [ ] 🔴 Pasada completa en **modo de prueba** con `stripe listen --forward-to localhost:3000/api/stripe/webhook`: Checkout, vuelta a la app, cambio de asientos al invitar o quitar a alguien, portal, cancelación y pago fallido (tarjeta `4000 0000 0000 0341`). Es lo único de pagos que no se ha probado contra Stripe real.
- [ ] Repetir un Checkout en modo real con una tarjeta propia y reembolsarlo.

## 5. IA

- [ ] 🔴 `ANTHROPIC_API_KEY` (consola de Anthropic, organización de la empresa) con límite de gasto mensual.
- [ ] `VOYAGE_API_KEY` para los embeddings. Sin ella la búsqueda del chat usa texto completo.
- [ ] Pasar `pnpm --filter web eval:ai` con la clave real (cuesta unos céntimos) y leer los resultados.
- [ ] Revisar que el precio por crédito (`features/ai/pricing.ts`) coincide con la tarifa vigente de los modelos.

## 6. Legal (RGPD y LSSI)

- [ ] 🔴 Rellenar los marcadores de `messages/es.json` (namespace `legal`): `[TITULAR]`, `[NIF]`, `[DOMICILIO]`, `[EMAIL_PRIVACIDAD]` y los plazos `[N]`. Buscar `[` en ese bloque.
- [ ] 🔴 Revisión por un abogado de privacidad, términos, cookies y aviso legal. Puntos marcados con «[Revisar…]»: transferencias internacionales, condiciones de Anthropic, desistimiento y reembolsos.
- [ ] Quitar el aviso «Borrador provisional…» (`legal.draftNotice`).
- [ ] Firmar los contratos de encargo del tratamiento (DPA) con Supabase, Vercel, Fly.io, Resend, Sentry, PostHog, Upstash, Anthropic, Voyage AI y Stripe, y guardarlos.
- [ ] Registro de actividades del tratamiento (art. 30 RGPD) con la lista de la política de privacidad.
- [ ] Si los textos cambian **después** del lanzamiento: subir `LEGAL_VERSIONS` (`packages/shared/src/constants.ts`) para que todos vuelvan a aceptarlos.
- [ ] Ya hecho en la app: banner de cookies con rechazo al mismo nivel, exportación ZIP de todos los datos y borrado de cuenta desde «Tu cuenta».

## 7. Landing, precios y SEO

- [x] Landing (`/`), precios (`/precios`), `sitemap.xml`, `robots.txt`, canónicas, Open Graph (`/api/og`) y datos estructurados (JSON-LD).
- [x] Lighthouse CI en cada push: rendimiento ≥ 0,9 (mediana de 3), accesibilidad y SEO = 1.
- [ ] Alta en Google Search Console y Bing Webmaster Tools con el dominio; enviar el sitemap.
- [ ] Comprobar la vista previa al compartir el enlace (LinkedIn Post Inspector, depurador de Facebook, X).
- [ ] Revisar los textos de la landing y las FAQ cuando el precio sea definitivo (`PLAN_FEATURES` y `PRO_PRICE_EUR` en `packages/shared` deben coincidir con `plan_limits` y con Stripe).

## 8. Soporte

- [ ] Buzón `soporte@<dominio>` (y `privacidad@<dominio>` para el RGPD) con respuesta en menos de 48 h laborables.
- [ ] Enlazar el soporte en el pie de página y en el menú de la cuenta. Hoy solo están los enlaces legales.
- [ ] Página de estado sencilla (por ejemplo, Better Stack o Instatus) con chequeos de `/`, `/api/health` (crear si hace falta) y del servidor de colaboración.
- [ ] Respuestas preparadas: no llega el email de confirmación, recuperar acceso, borrar cuenta, factura con NIF y cancelar Pro.

## 9. Copias de seguridad y recuperación

- [ ] 🔴 Supabase Pro: copias diarias (7 días). Valorar PITR si el volumen lo justifica.
- [ ] Copia lógica semanal fuera de Supabase: `pg_dump` cifrado a un bucket en la UE (por ejemplo, una GitHub Action programada con `supabase db dump`). Storage no entra en las copias de Supabase: sincronizar el bucket `workspace-files` (rclone o la API de S3 de Supabase).
- [ ] 🔴 **Ensayo de restauración**: restaurar una copia en un proyecto nuevo, apuntar un Preview a él y abrir páginas con imágenes. Apuntar cuánto tarda.
- [ ] Documentar el plazo de sobrescritura de copias en la política de privacidad (`[N] días`).

## 10. Observabilidad y seguridad

- [ ] Sentry (región UE): `NEXT_PUBLIC_SENTRY_DSN`, más `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` y `SENTRY_PROJECT` para subir source maps. Alertas por email para errores nuevos.
- [ ] PostHog (UE): `NEXT_PUBLIC_POSTHOG_KEY`. Solo se carga tras aceptar la analítica.
- [ ] Alertas de gasto en Vercel, Supabase, Anthropic, Voyage y Fly.io.
- [ ] Activar la protección de ramas en GitHub (CI obligatoria en `main`) y Dependabot (ya configurado).
- [ ] Revisar las cabeceras con securityheaders.com y la CSP en la consola del navegador en producción.
- [ ] Rotar las claves que se hayan usado en pruebas y guardar las de producción solo en Vercel, Fly.io y el gestor de contraseñas del equipo.

## 11. App de Android (Google Play)

Guía completa: `docs/GOOGLE-PLAY.md`. Textos e imágenes de la ficha: `docs/google-play/`.

- [ ] Cuenta de desarrollador de Google Play (25 USD) verificada.
- [ ] Identificador del paquete decidido (por defecto `com.notasorbi.app`; no se puede cambiar después).
- [ ] Clave de subida creada y guardada fuera del repositorio; secretos `ANDROID_*` en GitHub.
- [ ] Workflow «App Android» ejecutado con el dominio de producción; `.aab` subido a prueba interna.
- [ ] `ANDROID_PACKAGE_NAME` y `ANDROID_SHA256_CERT_FINGERPRINTS` en Vercel; `/.well-known/assetlinks.json` responde y la app se abre sin barra de direcciones.
- [ ] `SUPPORT_EMAIL` configurado y alguien revisa la tabla `content_reports`.
- [ ] Ficha, seguridad de los datos, clasificación de contenido, público objetivo y cuenta de prueba para la revisión.
- [ ] Prueba cerrada con 12 testers durante 14 días (cuentas personales) y solicitud de acceso a producción.

## 12. Día del lanzamiento

- [ ] Despliegue de producción desde `main` con la CI en verde.
- [ ] Prueba de humo en producción con una cuenta nueva: registro, crear página, escribir, subir imagen, base de datos, invitar, comentar, IA, pasar a Pro y cancelar, exportar y borrar la cuenta.
- [ ] Vigilar Sentry, los logs de Vercel y Fly.io y los webhooks de Stripe durante las primeras horas.
