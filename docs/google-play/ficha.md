# Ficha de Google Play — Notas Orbi

Textos para copiar en Play Console (**Crecimiento de usuarios → Presencia en Google Play → Ficha principal de Play Store**). Son un borrador: cámbialos a tu gusto, pero respeta los límites de caracteres.

## Detalles de la aplicación

**Nombre de la aplicación** (máx. 30 caracteres):

```
Notas Orbi
```

**Descripción breve** (máx. 80 caracteres):

```
Notas, documentos y bases de datos con tu equipo, en tiempo real y con IA.
```

**Descripción completa** (máx. 4000 caracteres):

```
Notas Orbi reúne en un solo sitio todo lo que sabe tu equipo: notas, documentos, tareas y bases de datos.

ESCRIBE COMO QUIERAS
• Editor de bloques: títulos, listas, tareas, citas, código, imágenes y desplegables.
• Escribe «/» para insertar cualquier bloque sin levantar las manos del teclado.
• Páginas dentro de páginas para ordenar tus proyectos como prefieras.
• Iconos y portadas para encontrar cada cosa de un vistazo.

ORGANIZA CON BASES DE DATOS
• Tablas con texto, números, fechas, selecciones, casillas y relaciones.
• Vista de tablero para seguir el estado de cada tarea.
• Vista de calendario para tus fechas de entrega.
• Filtros, orden y búsqueda para quedarte con lo que importa.

TRABAJA EN EQUIPO
• Edición en tiempo real: ves los cambios y el cursor de los demás al momento.
• Comentarios con respuestas y reacciones.
• Comparte una página con quien quieras, con permiso para ver, comentar o editar.
• Publica una página en la web con un enlace.

PREGÚNTALE A LA IA
• Resume, reescribe o continúa un texto con un toque.
• Pregunta por lo que ya habéis escrito y recibe respuestas con enlaces a las páginas de las que salen.
• La IA solo lee las páginas a las que tienes acceso.

TUS DATOS SON TUYOS
• Datos alojados en la Unión Europea.
• Exporta todo tu contenido (Markdown y CSV) cuando quieras.
• Borra tu cuenta y tus datos desde la propia aplicación.
• Analítica solo si das tu consentimiento.

Empieza gratis, sin tarjeta. El plan gratuito incluye espacios de trabajo, páginas, bases de datos, colaboración y créditos de IA cada mes.
```

> Si el plan Pro se gestiona solo desde la web (ver «Pagos» en `docs/GOOGLE-PLAY.md`), **no menciones precios ni la suscripción** en la ficha: Google lo puede interpretar como una invitación a pagar fuera de Google Play.

## Recursos gráficos

| Recurso | Archivo | Requisito de Google Play |
|---|---|---|
| Icono de la aplicación | `apps/web/public/icons/play-store-512.png` | PNG de 512 × 512, máx. 1 MB |
| Gráfico destacado | `docs/google-play/grafico-destacado.png` | PNG o JPEG de 1024 × 500, sin transparencia |
| Capturas de teléfono | `docs/google-play/capturas/1-inicio.png` … `6-menu.png` | De 2 a 8 imágenes, 1080 × 1920 (9:16) |

Orden recomendado de las capturas:

1. `1-inicio.png`: inicio del espacio de trabajo con las páginas recientes.
2. `2-pagina.png`: una página con encabezados, listas y tareas.
3. `3-tablero.png`: base de datos en vista de tablero.
4. `4-tabla.png`: la misma base de datos en vista de tabla.
5. `5-ia.png`: preguntar a la IA, con la fuente citada.
6. `6-menu.png`: menú lateral con el árbol de páginas.

Las capturas salen de los datos de demostración en un móvil de 360 × 640 a 3× (1080 × 1920). El gráfico destacado y los iconos se generan con `node apps/web/scripts/generate-icons.mjs` a partir de los SVG de `apps/web/assets/`.

## Categoría y contacto

- **Tipo**: Aplicación. **Categoría**: Productividad.
- **Etiquetas** (hasta 5): Notas, Productividad, Colaboración, Gestión de proyectos, Documentos.
- **Email de contacto**: el de soporte (obligatorio y público). **Sitio web**: tu dominio.
- **Política de privacidad**: `https://TU-DOMINIO/legal/privacidad`.
