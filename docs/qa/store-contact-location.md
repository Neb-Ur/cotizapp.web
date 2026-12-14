# Contacto y ubicación del negocio

Referencia visual: las dos imágenes adjuntas por el propietario en la conversación del 13 de diciembre de 2026 (escritorio 1448 × 1086 y móvil 941 × 1672). Son referencias inline; no se dispone de esos originales como archivos locales. La comparación fue visual, no por diferencia de píxeles.

Implementación revisada: `tmp/store-contact/desktop-detail.png` (1360 × 900, página completa), `mobile-detail.png` (390 × 844, página completa), `desktop-gps.png` y `mobile-gps.png`. Artefactos de QA locales, excluidos de Git. Se esperó la decodificación de la foto antes de capturar. También se abrió la ficha local en Chrome con Computer Use.

Se conservaron Manrope, navegación y fotografías actuales del catálogo. La ficha usa galería a la izquierda en escritorio, datos y contacto a la derecha; en móvil se apilan. La foto completa conserva su proporción dentro del marco reservado y no se recorta para imitar la referencia. Miniaturas seleccionables, ampliación con foco atrapado y cierre por Escape. La tarjeta verde reúne nombre, correo verificado, teléfono, WhatsApp y ubicación; móvil añade acciones fijas con espacio para el área segura.

El fixture local identifica una publicación DEMO. Teléfono, dirección y coordenadas de ese fixture son ficticios; no se guardaron en producción. Para probar tres miniaturas el fixture repite la misma fotografía existente. Las publicaciones muestran únicamente sus propias fotos reales guardadas, incluidas las imágenes sintéticas previamente etiquetadas como demo.

## Iteraciones

1. Se movió el contacto a la columna de información y se sustituyó la galería vertical por foto principal y miniaturas.
2. La primera captura móvil se tomó antes de terminar la descarga de la foto. Se añadió espera de decodificación y se repitió la captura.
3. En 390 px el botón de Maps reducía excesivamente el espacio del texto de comuna. Se pasó a una segunda fila; se formateó el teléfono chileno y se reservó espacio bajo el pie para la barra móvil.
4. Se añadieron iconos oficiales Phosphor, con licencia incluida. Se comprobaron ancho sin desbordamiento y enlaces accionables de al menos 44 px de alto.

## Comportamiento y datos

- GPS solo al pulsar el botón, con permiso del navegador; no hay seguimiento. Errores y permisos denegados mantienen disponible la dirección manual.
- Alta y edición del negocio usan el mismo selector, permiten revisar el punto en Maps y quitarlo.
- Se validan rangos, tipos y finitud de coordenadas en servidor; se guardan seis decimales.
- Se reutiliza el perfil JSON existente: punto privado en `auto_private.location`, punto público en `auto_profile.location` únicamente al publicar dirección y ubicación. No requiere tablas ni migraciones nuevas.
- Maps prefiere el punto GPS; usa dirección, comuna, ciudad y Chile si no hay punto. Una comuna sola no se presenta como dirección exacta.
- Sin teléfono o ubicación publicados, no se generan enlaces ficticios. WhatsApp depende de la opción del negocio y lleva la pieza, referencia y enlace de consulta.

## Verificación

Pruebas automatizadas: componentes de GPS, guardado del perfil desde Angular, persistencia y privacidad con PostgreSQL local PGlite; flujos Playwright de galería, Maps, teléfono/WhatsApp, datos ausentes, GPS permitido/denegado y skeleton/reintento en escritorio y móvil. Se ejecutó además el preflight de producción con build, SSR y contratos existentes.

Resultado visual final: **passed**. Se verificó estructura responsive y legibilidad con los datos actuales; no se afirma una reproducción exacta de fotos o texto acortado del mockup.
