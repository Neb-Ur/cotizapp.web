# Validación del MVP automotriz de Trovio

Fecha: 4 de diciembre de 2026. Alcance: [RFC 0001](../rfc/0001-mvp-desarmadurias-y-repuestos.md), con la decisión explícita del propietario de dejar como TODO los correos transaccionales.

Este informe registra el corte automotriz de los commits `261c206` y `1f5a528`. La limpieza posterior retira los contratos de las herramientas de transferencia SQL obsoletas junto con esas herramientas; los contratos del MVP siguen ejecutándose. El workflow indica las comprobaciones actuales.

## Resultado y cobertura

Se implementaron los recorridos de comprador, negocio y administración. Las pruebas locales pasaron: 14 contratos de scripts, 7 pruebas de frontend, 41 pruebas de backend y 8 recorridos de navegador (cuatro escenarios, cada uno en escritorio y móvil). La compilación de producción y las comprobaciones SSR también pasaron. El workflow vuelve a ejecutar los contratos y la compilación antes de publicar.

| Área | Evidencia comprobada |
| --- | --- |
| Descubrimiento | Búsqueda anónima, sin resultados, lista manual y continuidad tras recarga; filtros por aplicación frente a origen, OEM normalizado y ordenación de precios con «A cotizar» separado |
| Acceso | Registro, enlace de verificación, regreso al contexto, sesión persistente, bloqueo de envío sin correo verificado, aceptación de condiciones y redirecciones internas seguras |
| Incorporación | Formulario público, revisión con evidencia privada, invitación de un uso, registro comprador, verificación y activación; otro correo o invitación revocada no obtiene permisos |
| Inventario | Auto donante, pieza suelta, lote con publicación y borrador incompleto, aplicación independiente del origen, fotografía real procesada, disponibilidad, agotada y conflicto de revisión |
| Solicitudes | Una solicitud con varias líneas y varios negocios, creación atómica, idempotencia y rechazo de contenido diferente con el mismo identificador |
| Respuesta | Inventario o descripción manual, respuestas parciales, cantidades, aplicación condicionada, importes finales, vigencia e historial de revisiones inmutable |
| Comparación | Subtotal parcial distinto de cobertura completa; cierre y conservación del estado al recargar |
| Privacidad | Rechazo de acceso entre cuentas; un vendedor elegido no puede leer las fotos de respuesta de otro; adjuntos privados sin URLs públicas; datos de incorporación protegidos |
| Operación | Suspensión y reverificación sin destruir inventario, soporte, exportación, solicitud de eliminación, vencimiento y limpieza; cola con transporte inyectado para probar reintentos |
| Corte | Código especializado de construcción retirado de main, APIs anteriores 410, rutas privadas noindex, rutas inexistentes 404, metadatos y sitemap automotrices |

Los recorridos de navegador están en [e2e/automotive.spec.ts](../../e2e/automotive.spec.ts). Los contratos de negocio y permisos están en [automotive-mvp.test.mjs](../../functions/tests/automotive-mvp.test.mjs). Se inspeccionaron las capturas de la lista móvil, el inventario móvil y la comparación en escritorio: sin desbordamiento horizontal en los tamaños probados.

## Entorno de prueba y límites

El backend de contratos usa PostgreSQL PGlite independiente por fixture. Los recorridos de navegador usan una copia Neon efímera de producción, `rfc-auto-validation-20261204` (`br-calm-wind-b6i1b27i`), y Firebase Auth Emulator en `127.0.0.1:9099`. Las cuatro identidades de fixture y las incorporaciones de prueba existen solo allí; no se crean cuentas de QA en Firebase de producción.

La segunda ejecución completa de navegador utiliza las credenciales del rol SQL de ejecución real, redirigidas exclusivamente al endpoint de QA. Se comprueba que pertenece a `findi_backend`. Esto detectó una dependencia indebida de la comprobación de salud sobre el registro de migraciones del propietario; se corrigió usando las columnas requeridas del esquema y se agregó una prueba con `SET ROLE findi_backend`.

Las fotos se procesan con Sharp real. El límite S3 se simula en memoria en la API local; los adjuntos privados se guardan y consultan en PostgreSQL. Las pruebas no demuestran un correo recibido ni una escritura nueva en R2 de producción. El navegador utiliza un bundle de producción estable servido localmente, sin recargas de Vite durante el recorrido.

Se actualizaron dependencias con correcciones compatibles. `npm audit --omit=dev` quedó sin alertas en el frontend y con seis alertas moderadas transitivas en el backend (cadena Google SDK, rimraf/glob/minimatch), sin alertas altas o críticas de ejecución. Estas alertas no equivalen a una prueba de explotación de Trovio y requieren seguimiento de las actualizaciones del SDK.

## Conservación y despliegue

La rama [legacy/ferreterias-maestros-2026-12-04](https://github.com/Neb-Ur/cotizapp.web/tree/legacy/ferreterias-maestros-2026-12-04) está publicada y apunta a `75293d901baf693d7c2c59a9ce30c6450b8ef2f8`. La automatización de producción solo publica main.

Se creó y verificó el respaldo Neon `before-auto-cutover-20261204` (`br-icy-brook-b69bigum`), hijo de producción `br-morning-shape-b6sdpo2g`, en estado ready y sin compute. Su vencimiento configurado es el 18 de diciembre de 2026 a las 22:00 UTC. Es un respaldo temporal para el corte; los datos históricos también permanecen en sus tablas originales.

Antes de migrar producción se registraron los conteos de todas las tablas, incluidos 19 usuarios, 5 negocios históricos, 957 productos, 3.624 ofertas, 560 registros de medios, 1 acuerdo y 0 cotizaciones históricas. En la copia de validación, aplicar las migraciones conservó los conteos originales. Las migraciones 001–026 se verifican con un manifiesto SHA-256; las nuevas son 027 y 028. No se convierten ferreterías ni productos de construcción en oferta automotriz.

Durante la publicación se corrigió el permiso de metadatos del secreto SQL histórico y se ubicó el mantenimiento en `southamerica-east1`: Cloud Scheduler admite São Paulo y no Santiago. La API permanece en `southamerica-west1`. Véase la [lista oficial de regiones de Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/locations).

El despliegue conserva la configuración actual de Neon y R2. Se prepararon secretos de migración e invitaciones sin guardar sus valores en Git y se autorizaron los dominios `trovio.cl` y `www.trovio.cl` para los enlaces de Firebase Auth. No se configuró un proveedor de correo transaccional.

La entrega se publica por [Trovio CI/CD](https://github.com/Neb-Ur/cotizapp.web/actions/workflows/firebase-mvp-ci.yml). Después del despliegue se ejecuta [smoke-production.mjs](../../scripts/smoke-production.mjs): salud del esquema, catálogo y directorio reales, canónicas, sitemap, dominio anterior retirado, páginas inexistentes y acceso anónimo rechazado. También se contrasta el identificador de release de la API con el commit publicado y se comparan los conteos y las conexiones preservadas. Estas comprobaciones son de lectura y rechazo, sin fixtures en producción. La comprobación real detectó canónicas de prerender que apuntaban todas a la portada; se corrigieron por ruta y ficha y se ampliaron las comprobaciones SSR para prevenir la regresión. Tras migrar producción se verificaron las 59 tablas históricas sin disminuciones de filas y sin identidades de QA.

## TODO aprobado y piloto

El único alcance del RFC que el propietario pospuso expresamente es el envío de avisos transaccionales. La bandeja de solicitudes y respuestas está disponible; administración copia y comparte las invitaciones. La cola no marca esos mensajes como enviados. La interfaz, el README y el RFC documentan la situación. Firebase Auth conserva verificación y recuperación de acceso.

Para comenzar el piloto se deben incorporar negocios reales desde administración. No se generan inventarios ni contactos de demostración en producción. Las metas de tiempo de publicación y respuesta del RFC son hipótesis del piloto; estas pruebas técnicas no las presentan como resultados medidos.
