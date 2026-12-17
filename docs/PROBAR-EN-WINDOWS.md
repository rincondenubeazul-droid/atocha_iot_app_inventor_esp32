# Probar Notas Orbi en tu ordenador con Windows

Esta guía instala la aplicación completa en tu PC para que la pruebes tú: editor, bases de datos, colaboración en tiempo real, comentarios y una IA de prueba. Todo funciona solo en tu ordenador: no se publica nada y no hace falta crear cuentas.

- **Tiempo**: unos 30–45 minutos la primera vez, casi todo esperando descargas. Después basta con 2 comandos.
- **Espacio**: unos 10 GB libres en el disco.
- **Requisitos**: Windows 10 (22H2) u 11, 8 GB de RAM o más y permisos de administrador.

Los comandos se escriben en **PowerShell**. Para abrirlo, pulsa la tecla Windows, escribe `PowerShell` y pulsa Enter. Cópialos uno a uno, pégalos con clic derecho y pulsa Enter.

---

## 1. Instalar los programas (solo la primera vez)

### 1.1 Docker Desktop

Docker ejecuta la base de datos de la aplicación.

1. Descárgalo de <https://www.docker.com/products/docker-desktop/> e instálalo con las opciones por defecto (usa WSL 2).
2. Reinicia el PC si te lo pide.
3. Abre **Docker Desktop**, acepta las condiciones y espera a que abajo a la izquierda ponga «Engine running». No hace falta crear una cuenta: puedes saltar ese paso.

> Si dice que falta WSL o la virtualización, abre PowerShell **como administrador** (clic derecho → «Ejecutar como administrador»), escribe `wsl --install`, reinicia y vuelve a abrir Docker Desktop.

### 1.2 Node.js

1. Descarga la versión **LTS** (22 o superior) de <https://nodejs.org/es/download> e instálala con las opciones por defecto.
2. Comprueba en una ventana **nueva** de PowerShell que se ha instalado:

   ```powershell
   node -v
   ```

   Debe mostrar `v22…` o un número mayor.

### 1.3 Git

Descárgalo de <https://git-scm.com/download/win> e instálalo con las opciones por defecto.

### 1.4 pnpm

`pnpm` instala las librerías del proyecto. En PowerShell:

```powershell
npm install -g pnpm@10
```

Si PowerShell dice que «la ejecución de scripts está deshabilitada», ejecuta esto, responde `S` y repite el comando anterior:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

---

## 2. Descargar el proyecto (solo la primera vez)

Usa una carpeta con una ruta corta. En Windows las rutas largas dan problemas.

```powershell
git config --global core.longpaths true
cd C:\
git clone -b claude/notion-saas-mvp-7qqwl4 https://github.com/rincondenubeazul-droid/atocha_iot_app_inventor_esp32.git orbi
cd C:\orbi
pnpm install
```

`pnpm install` tarda unos minutos.

---

## 3. Arrancar la base de datos y configurar (solo la primera vez)

Con Docker Desktop abierto:

```powershell
cd C:\orbi
pnpm db:start
```

La primera vez descarga varias imágenes de Docker y puede tardar 10–20 minutos. Al terminar muestra una lista de direcciones y claves.

Después crea los archivos de configuración copiando los de ejemplo:

```powershell
Copy-Item apps\web\.env.example apps\web\.env.local
Copy-Item apps\collab\.env.example apps\collab\.env
pnpm exec supabase status -o env
```

El último comando muestra varias líneas. Busca la que empieza por `SECRET_KEY=` y copia su valor, lo que hay entre comillas y empieza por `sb_secret_`. Comprueba también que `PUBLISHABLE_KEY` coincide con la que viene en el archivo (`sb_publishable_ACJW…`). Si no coincide, cópiala igual.

### 3.1 Archivo de la web

```powershell
notepad apps\web\.env.local
```

Cambia estas dos líneas y guarda con Ctrl+G (o Ctrl+S):

```
SUPABASE_SECRET_KEY=sb_secret_…   ← pega aquí la clave copiada
AI_FAKE=true                       ← activa la IA de prueba (no gasta dinero)
```

### 3.2 Archivo del servidor de colaboración

```powershell
notepad apps\collab\.env
```

Pega la misma clave en `SUPABASE_SECRET_KEY=` y guarda.

---

## 4. Abrir la aplicación (cada vez que quieras probarla)

1. Abre **Docker Desktop** y espera a «Engine running».
2. En PowerShell:

   ```powershell
   cd C:\orbi
   pnpm db:start
   pnpm dev
   ```

3. Abre en el navegador **<http://localhost:3000>**.

Deja PowerShell abierto mientras pruebas. Si Windows pregunta si permites que Node.js use la red, elige **redes privadas** y acepta.

La primera vez que abres cada pantalla tarda unos segundos, porque se prepara en ese momento. Las siguientes van rápidas.

### Cuentas de prueba

Ya vienen creadas, con el espacio de trabajo «Demo» y algunas páginas:

| Email | Contraseña | Papel |
|---|---|---|
| `ana@demo.local` | `Demo-12345` | Propietaria |
| `bruno@demo.local` | `Demo-12345` | Miembro |

También puedes registrarte con cualquier email, aunque no exista. Los correos de confirmación no salen de tu PC: se ven en **<http://127.0.0.1:54324>** (Mailpit).

### Para cerrarla

- En PowerShell pulsa **Ctrl+C** (si pregunta, responde `S`).
- Para apagar la base de datos y liberar memoria, ejecuta `pnpm db:stop`. Los datos se conservan para la próxima vez.

---

## 5. Qué probar

- **Páginas**: crea páginas y subpáginas en la barra lateral, arrástralas para reordenarlas, ponles icono y portada, y mándalas a la papelera y recupéralas.
- **Editor**: escribe `/` para ver los bloques (títulos, listas, tareas, código, imágenes…). También puedes subir una imagen.
- **Bases de datos**: escribe `/base de datos` en una página. Añade propiedades (selección, fecha, número…) y cambia entre las vistas tabla, tablero y calendario.
- **Tiempo real**: abre una ventana de incógnito (Ctrl+Mayús+N), entra como `bruno@demo.local` en la misma página y escribe a la vez en las dos ventanas.
- **Comentarios y compartir**: usa los botones de la cabecera de la página.
- **IA**: selecciona texto y pulsa «IA» en la barra de formato, o abre «Preguntar a la IA» en la barra lateral. Es una IA **de prueba**: responde con textos fijos, solo para ver cómo funciona. La IA real necesita una clave de Anthropic, y eso cuesta dinero.
- **Cuenta**: en «Cuenta» puedes descargar todos tus datos en un ZIP y borrar la cuenta.
- **Pagos**: en local están desactivados («Los pagos no están configurados»). Para probarlos hacen falta claves de Stripe en modo de prueba.

---

## 6. Si algo falla

| Problema | Solución |
|---|---|
| `pnpm db:start` dice que no encuentra Docker | Abre Docker Desktop y espera a «Engine running». |
| «pnpm no se reconoce como comando» | Cierra PowerShell y abre uno nuevo. Si sigue igual, repite el paso 1.4. |
| Un puerto ya está en uso (3000, 1234 o 54321…) | Cierra otras ventanas de PowerShell con la app abierta. Si no se arregla, reinicia el PC. |
| El editor dice «Sin conexión» | Revisa que `SUPABASE_SECRET_KEY` esté en los **dos** archivos del paso 3, y reinicia con Ctrl+C y `pnpm dev`. |
| Las imágenes no se suben | Falta `SUPABASE_SECRET_KEY` en `apps\web\.env.local`. |
| Quieres empezar de cero con los datos de ejemplo | `pnpm db:reset`. Borra todo lo que hayas creado. |
| Para traer la última versión del código | `git pull` y después `pnpm install`. |

Si te atascas, copia el mensaje de error de PowerShell y pégamelo en el chat.
