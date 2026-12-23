# Inicio de Trovio — revisión visual

Source visual truth: `.codex-attachments/135bc8a4-0096-4e95-abf4-285b6ed208c9/` imágenes 1000306717–1000306720.
Implementation: `tmp/automotive/screenshots/mobile-home-top.png`, `mobile-home-results.png`, `mobile-home-footer.png`, y capturas `desktop-home-*.png`.
Viewport: móvil 360 × 640 CSS, escritorio 1360 × 900 CSS. Referencias 720 × 1280 px; normalizadas a 360 px de ancho (densidad 2), excluyendo el navegador del teléfono. Capturas de implementación a densidad 1. No se reproduce la interfaz del navegador.
State: catálogo público cargado, sin sesión, consentimiento necesario, filtros iniciales. Se conservan los datos actuales del catálogo: precios, orden, cantidad y productos pueden diferir de los ejemplos.

## Comparison evidence

Comparaciones conjuntas abiertas: `tmp/automotive/screenshots/home-comparison.png`, `home-cards-comparison.png`, `home-footer-comparison.png`. La primera alinea la portada desde la cabecera; las siguientes incluyen las regiones de catálogo y cierre en diferentes posiciones de desplazamiento. Se revisaron también las capturas individuales de escritorio y móvil.

- Tipografía: Manrope existente, título en negrita con énfasis verde, jerarquía legible y títulos de piezas con salto de línea natural.
- Espaciado: buscador superpuesto, filtros de marca/modelo en dos columnas, ordenar a todo el ancho, catálogo de dos columnas móvil/cuatro escritorio, cierre con llamada a registrar negocio y pie con enlaces de dos columnas.
- Colores: portada azul oscuro #092f40, acento verde #47d5ae, superficies claras y llamada verde pálido. Se conserva el contraste de texto existente.
- Imágenes: fotografías reales actuales, completas con object-fit contain; etiquetas de condición y demo. La prueba espera que cargue la primera fotografía antes de capturar resultados. Sin generación ni sustitución de fotografías de productos.
- Contenido: textos de portada, buscador, sección, llamada y pie coinciden en intención y contenido con la referencia. Se eliminó la nota decorativa de escritorio y la línea adicional del pie. Se conservan autos donantes como resultados complementarios cuando hay una búsqueda de vehículo/pieza.

## Comparison history

1. P2: portada móvil demasiado alta. Se redujeron tamaño del párrafo, altura de cabecera y espacios inferiores. `home-comparison.png` muestra la portada y el inicio del buscador alineados con la referencia.
2. P2: tarjetas anteriores de una columna y demasiado contenido. Se implementó la variante compacta con dos columnas, sin descripción ni ficha del vendedor; esos datos siguen disponibles en el detalle. `mobile-home-results.png` verifica fotos y estructura compacta.
3. P2: espacios adicionales en filtros. Se quitó el padding de details dentro del buscador.

## Functional verification

Pruebas de navegador pasadas en móvil y escritorio: búsqueda por nombre, páginas 1/2 y página activa, limpiar filtros, modelo dependiente de marca, preferencias de analítica, navegación a registro del negocio. Sin errores JavaScript de página. Sin desbordamiento horizontal. Verificación adicional en navegador integrado de cabecera, portada y selects. Preflight: 24 pruebas frontend, 56 backend, validaciones de scripts, build y SSR correctos.

## Findings

Sin P0/P1/P2 pendientes. Los ejemplos muestran distintas densidades de tarjetas y cabeceras; se usa una cabecera consistente y controles de tamaño accesible. El número de páginas muestra solamente páginas conocidas por la API, sin inventar resultados.

## Follow-up polish

P3: las imágenes de referencia tienen distinta densidad de texto; la implementación conserva la fuente y los controles del sistema actual para mantener consistencia con las otras pantallas.

final result: passed

## Contacto y ubicación — 13 de diciembre de 2026

Nueva revisión independiente: `docs/qa/store-contact-location.md`. Referencias: las dos imágenes inline del detalle facilitadas por el propietario. Capturas: `tmp/store-contact/desktop-detail.png`, `mobile-detail.png`, `desktop-gps.png`, `mobile-gps.png`. Se conservó íntegro el informe previo de inicio. Resultado visual: passed.
