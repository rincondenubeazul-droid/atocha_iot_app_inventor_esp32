# Publicar Notas Orbi en Google Play

La app de Android es una **Trusted Web Activity (TWA)**: abre la web ya desplegada a pantalla completa, sin barra de direcciones, con Chrome por debajo. No hay una segunda base de código: todo lo que cambies en la web llega al momento a la app. Solo hay que generar un `.aab` nuevo si cambian el icono, el nombre, el dominio o la versión.

Piezas que ya están en el repositorio:

| Pieza | Dónde |
|---|---|
| Manifiesto web, iconos, *service worker* y página sin conexión | `apps/web/src/app/manifest.ts`, `apps/web/public/icons/`, `apps/web/public/sw.js`, `/sin-conexion` |
| Digital Asset Links (`/.well-known/assetlinks.json`) | `apps/web/src/app/api/android/assetlinks/route.ts`, configurado con variables de entorno |
| Detección de la app y pagos ocultos dentro de ella | `apps/web/src/features/pwa/` |
| Proyecto Android (Bubblewrap) | `apps/android/` (se genera en CI; no hay proyecto de Gradle en el repo) |
| Workflow que compila y firma el `.aab` y el `.apk` | `.github/workflows/android.yml` («App Android») |
| Textos, capturas, icono y gráfico de la ficha | `docs/google-play/` |

## 0. Antes de empezar

1. **La web tiene que estar desplegada en tu dominio con HTTPS** (Vercel, Supabase en la nube y el servidor de colaboración en Fly.io): ver `docs/LANZAMIENTO.md`. Sin dominio no se puede generar la app.
2. **Cuenta de desarrollador de Google Play**: <https://play.google.com/console/signup>. Pago único de 25 USD y verificación de identidad (DNI y, en cuentas personales, un teléfono Android).
3. **Cuentas personales nuevas**: antes de publicar en producción, Google exige una **prueba cerrada con al menos 12 testers durante 14 días seguidos**. Cuenta con esas dos semanas. Las cuentas de organización (empresa con número D-U-N-S) no tienen este requisito.
4. **Decide el identificador del paquete**. Por defecto es `com.notasorbi.app`. **No se puede cambiar nunca** una vez subido a Play.

## 1. Crear la clave de subida (una sola vez)

Con ella se firma cada `.aab` que subes. Google vuelve a firmar la app con su propia clave («Firma de apps de Google Play»), así que si la pierdes se puede pedir un cambio, pero guárdala bien.

En Windows, con un JDK instalado (por ejemplo, Temurin 17 de <https://adoptium.net>), abre PowerShell en una carpeta **fuera del repositorio**:

```powershell
keytool -genkeypair -v -keystore upload-key.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Te pide una contraseña del almacén, tu nombre y organización y, al final, la contraseña de la clave. Puedes usar la misma para las dos.

Copia la huella SHA-256 de la clave; la necesitarás en el paso 4:

```powershell
keytool -list -v -keystore upload-key.jks -alias upload
```

Guarda `upload-key.jks` y las contraseñas en un gestor de contraseñas. **Nunca lo subas al repositorio**: `.gitignore` ya ignora `*.jks` y `*.keystore`.

## 2. Guardar la clave en GitHub

Convierte la clave a base64:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload-key.jks")) | Set-Clipboard
```

En GitHub: **Settings → Secrets and variables → Actions → New repository secret**, crea:

| Secreto | Valor |
|---|---|
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | Lo que acabas de copiar |
| `ANDROID_KEYSTORE_PASSWORD` | Contraseña del almacén |
| `ANDROID_KEY_PASSWORD` | Contraseña de la clave |
| `ANDROID_KEY_ALIAS` | Opcional; solo si no usaste `upload` |

## 3. Generar la app

En GitHub: **Actions → App Android → Run workflow**, rellena:

- **host**: tu dominio, sin `https://` (por ejemplo, `notasorbi.com`).
- **version_name**: la versión que ven los usuarios (`1.0.0`).
- **version_code**: un entero que **siempre tiene que subir** en cada envío a Play (1, 2, 3…).
- **package_id**: el identificador del paso 0.

Tarda unos 5 minutos. Al terminar, descarga el artefacto `notas-orbi-android-…` (abajo, en la página de la ejecución). Contiene:

- `app-release-bundle.aab`: el que se sube a Google Play.
- `app-release-signed.apk`: para instalarlo directamente en tu móvil y probar.
- `twa-manifest.json`: la configuración con la que se generó.

## 4. Primera subida a Play Console

1. **Crear aplicación**: nombre «Notas Orbi», idioma predeterminado Español (España), tipo **Aplicación**, **Gratis**. Acepta las declaraciones.
2. **Prueba → Prueba interna → Crear versión**. Acepta la **Firma de apps de Google Play** y sube el `.aab`. Añádete como tester con tu cuenta de Google.
3. **Copia la huella de Google**: **Prueba y publicación → Configuración de la aplicación → Integridad de la aplicación → Firma de apps**. Copia el «Certificado de clave de firma de la aplicación → huella digital del certificado SHA-256».
4. **Configura la web** en Vercel (Project → Settings → Environment Variables, entorno Production):

   ```
   ANDROID_PACKAGE_NAME=com.notasorbi.app
   ANDROID_SHA256_CERT_FINGERPRINTS=<huella de Google>,<huella de tu clave de subida>
   ```

   La de Google sirve para la app que se instala desde Play; la de tu clave, para el `.apk` que instalas a mano. Vuelve a desplegar.
5. **Comprueba** que `https://TU-DOMINIO/.well-known/assetlinks.json` devuelve un JSON con tu paquete y las dos huellas. También puedes usar la herramienta de Google: <https://developers.google.com/digital-asset-links/tools/generator>.
6. Instala la app desde el enlace de la prueba interna. **Si ves la barra de direcciones arriba, la huella o el paquete no coinciden**: revisa los pasos 4 y 5 (Chrome guarda la comprobación un tiempo: borra los datos de la app y vuelve a abrirla).

## 5. Ficha de Play Store y formularios

Los textos y las imágenes están en `docs/google-play/ficha.md`. Además, en **Política → Contenido de la aplicación**:

- **Política de privacidad**: `https://TU-DOMINIO/legal/privacidad`.
- **Acceso a la aplicación**: «Todas las funciones o algunas están restringidas». Da a Google una cuenta de prueba (email y contraseña) con un espacio de trabajo con contenido de ejemplo, para que puedan revisar la app.
- **Anuncios**: no contiene anuncios.
- **Clasificación de contenido**: categoría «Todas las demás tipos de aplicación». Responde **sí** a que los usuarios pueden interactuar o compartir contenido entre ellos (comentarios, páginas compartidas y publicadas) y a que la app tiene contenido generado por IA. Sin violencia, sexo, apuestas, etc.
- **Público objetivo**: la app no está dirigida a niños. Lo más sencillo es marcar solo «18 años o más». Los términos permiten usarla desde los 14 años, pero marcar franjas de menores obliga a cumplir requisitos adicionales de Google. Si quieres incluir la franja de 16 a 17, revísalos antes.
- **Seguridad de los datos** (resumen; revísalo con la política de privacidad):

  | Tipo de dato | ¿Se recoge? | Finalidad | ¿Opcional? |
  |---|---|---|---|
  | Nombre y dirección de correo | Sí | Gestión de la cuenta, funciones de la app | No |
  | Fotos (imágenes que subes) y otro contenido del usuario (páginas, comentarios, conversaciones con la IA) | Sí | Funciones de la app | No |
  | Registros de fallos y diagnósticos (Sentry) | Sí | Rendimiento de la app | No |
  | Interacciones con la app (PostHog) | Sí | Analítica | Sí, solo con consentimiento |
  | Información de pago | No (se paga en la web, con Stripe) | — | — |

  - **¿Se comparten datos con terceros?** No: Supabase, Anthropic, Voyage, Sentry, PostHog, Resend y Fly.io actúan como encargados del tratamiento, y Google no lo considera «compartir».
  - **Cifrados en tránsito**: sí.
  - **Los usuarios pueden pedir que se eliminen sus datos**: sí.
- **Eliminación de la cuenta**: Google pide un enlace web donde se pueda solicitar el borrado. Usa `https://TU-DOMINIO/cuenta` (sección «Eliminar cuenta», tras iniciar sesión) e indica que el borrado es inmediato y elimina los espacios de trabajo propios y sus páginas.
- **Apps financieras, salud, gubernamentales, noticias**: no aplica.

## 6. Contenido generado por usuarios y por IA

Google Play exige que, en apps con IA generativa o con contenido que los usuarios comparten, se pueda **denunciar contenido ofensivo sin salir de la app**. Notas Orbi lo cubre así:

- En las respuestas de la IA (panel del editor y chat): botón «Informar de esta respuesta».
- En las páginas publicadas en la web (`/s/<token>`): enlace «Denunciar esta página».

Las denuncias se guardan en la tabla `content_reports` (solo las ve el equipo, con la clave secreta) y, si está configurado `SUPPORT_EMAIL`, llega un aviso por email. Revísalas con regularidad: Google puede pedir pruebas de que se atienden.

## 7. Pagos

Las políticas de Google Play obligan a vender las suscripciones de contenido digital con **Google Play Billing** (en el Espacio Económico Europeo también se permite la facturación alternativa con elección del usuario, con requisitos adicionales). Para no depender de eso en la primera versión:

- **Dentro de la app no se puede contratar ni gestionar el plan Pro**: la sección «Facturación» de los ajustes muestra solo el plan actual y el aviso «La suscripción no se puede contratar ni gestionar desde la app de Android». En la web, Stripe funciona igual que siempre.
- Los usuarios que pagan en la web tienen Pro también en la app (es la misma cuenta).
- No menciones precios ni el plan Pro en la ficha de Play.

Si más adelante quieres vender Pro dentro de la app, hay que integrar Google Play Billing con la Digital Goods API en la TWA y conciliarlo con Stripe en el servidor. Es un proyecto aparte.

## 8. Prueba cerrada y producción

1. **Prueba → Prueba cerrada**: crea una pista, sube el mismo `.aab` (o uno nuevo con `version_code` mayor) y añade al menos **12 testers** (lista de emails o un grupo de Google). Tienen que **aceptar la invitación** desde el enlace y mantener la app instalada **14 días seguidos**.
2. Pasados los 14 días, en el **Panel** aparece «Solicitar acceso a producción». Google hace unas preguntas sobre la prueba (cuántos testers, qué cambiaste con sus comentarios).
3. Con el acceso concedido: **Producción → Crear versión**, sube el `.aab`, elige países (empieza por España o por la UE) y envía a revisión. La primera revisión suele tardar entre unos días y una semana.

## 9. Actualizaciones

- **Cambios de la web** (funciones, textos, arreglos): basta con desplegar la web. No hace falta tocar Google Play.
- **Cambios de la app** (icono, nombre, colores, dominio o cada cierto tiempo para mantener el `targetSdk` que exige Google): ejecuta otra vez el workflow con un `version_code` mayor y sube el `.aab` nuevo.
- Para regenerar los iconos y el gráfico destacado: `node apps/web/scripts/generate-icons.mjs`.

## Problemas frecuentes

| Problema | Causa y solución |
|---|---|
| Se ve la barra de direcciones en la app | `assetlinks.json` no tiene el paquete o la huella correcta (paso 4). Comprueba la URL y borra los datos de la app. |
| El workflow falla en «Recuperar la clave de subida» | Falta el secreto `ANDROID_UPLOAD_KEYSTORE_BASE64`. |
| El workflow falla al firmar | Contraseñas o alias incorrectos en los secretos. |
| Play rechaza el `.aab` por el número de versión | `version_code` tiene que ser mayor que el de la última subida. |
| Play pide un `targetSdk` más reciente | Actualiza `BUBBLEWRAP_VERSION` en el workflow y vuelve a generar la app. |
| Al abrir la app sin conexión sale «No hay conexión» | Es lo esperado: la app necesita internet. |
