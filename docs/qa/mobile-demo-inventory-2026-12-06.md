# Inventario demo y validación móvil

Se prepara una demostración persistente con los tres accesos solicitados por el propietario: comprador, desarmaduría y tienda de repuestos. La carga de producción solo admite las identidades exactas enumeradas en `MOBILE_DEMO_ACCOUNTS` y exige sus marcadores demo en Firebase Auth y Neon. No crea usuarios ni eleva permisos. Las claves se actualizan en Firebase Auth mediante una variable de entorno; no se almacenan como texto plano en Neon ni en el repositorio.

## Datos de ejemplo

- 32 piezas, 16 por negocio, con 4 autos donantes.
- 26 publicaciones disponibles, 2 vendidas, 2 borradores, 1 pausada y 1 archivada.
- Portalones, alternadores, radiadores, focos, parachoques, espejos, puertas y capós se repiten entre negocios con precios y condiciones diferentes. Hay casos A cotizar, piezas sueltas y varios vehículos, años y comunas.
- La migración `032-piece-conditions.sql` admite Nuevo y En desarme junto con Buen estado, Con detalles y Para reparar o repuestos. La condición también se valida en filtros y respuestas.
- Las ilustraciones, los negocios y sus publicaciones están identificados como DEMO. No hay teléfonos, RUT ni direcciones reales. Los negocios quedan activos para permitir las pruebas desde el catálogo. Las páginas de ejemplo usan `noindex` y se excluyen del sitemap y del marcado comercial.
- La carga reutiliza IDs estables, comprueba los dueños y conserva el inventario de otros usuarios. Su repetición restaura esos ejemplos. No se ejecuta automáticamente durante el despliegue.

## Ensayo y pruebas

Se utilizó la rama QA existente `rfc-auto-validation-mvp-cleanup-20261206`, con Firebase Auth Emulator. Neon rechazó crear otra rama por su límite; se conservaron los respaldos existentes y las conexiones de producción. La migración se aplicó allí antes de producción, conservando los conteos previos del inventario.

Las pruebas de backend verifican las cinco condiciones, validación de respuestas, restricción SQL, filtros, IDs estables, rechazo de cuentas y negocios sin marcador demo, aislamiento de dueños y repetición sin duplicados. También verifican que los ejemplos no generen páginas indexables ni ofertas comerciales y que las piezas reales mantengan su SEO.

Las pruebas móviles usan Chrome/Chromium y Safari/WebKit con vistas de 320, 360, 390 y 430 px. Cubren búsqueda, filtros de las cinco condiciones, cuatro portalones comparables, carga de ilustraciones, detalle, continuidad de la lista, ingreso del vendedor, edición de borradores y paginación. Se comprueba ausencia de desbordamiento horizontal y controles de filtro con texto de 16 px y al menos 44 px de alto. La revisión visual detectó controles nativos de Safari de 23 px; se corrigieron con apariencia y tamaños explícitos. La medición final fue aproximadamente 50 px.

El circuito móvil existente también pasó sus cinco escenarios: lista anónima persistente; auto, lote, pieza, foto y venta; solicitud a dos negocios con respuestas parciales/completas; registro directo y bloqueo/desbloqueo; filtros de publicaciones independientes. Estos escenarios escriben solo en QA, sin crear cotizaciones ficticias en producción para verificar el despliegue.

Se ejecutaron además las pruebas de scripts, frontend, backend, build y SSR. Las capturas, trazas y credenciales quedan en `tmp/`, ignorado por Git. Las comprobaciones posteriores a la publicación utilizan lecturas del catálogo y el acceso a las cuentas demo autorizadas.
