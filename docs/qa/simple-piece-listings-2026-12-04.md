# Simplificación del inventario y filtros del MVP

Fecha: 4 de diciembre de 2026. Decisión del propietario: una publicación por pieza física, sin catálogo maestro de piezas ni matrices de compatibilidad. El alcance vigente está en las secciones 6–8 del [RFC 0001](../rfc/0001-mvp-desarmadurias-y-repuestos.md).

## Cambio implementado

La migración `029-simple-piece-listings.sql` agrega un vehículo de referencia por pieza (marca, modelo, año exacto) y sugerencias compartidas de marca/modelo. Las publicaciones siguen siendo independientes por negocio y unidad. Los nombres de pieza son libres, con sugerencias opcionales.

Las condiciones son Buen estado, Con detalles y Para reparar o repuestos. Las dos últimas requieren describir el daño al publicar o responder una oferta disponible. La disponibilidad se limita a Disponible/Vendida; pausar, archivar o guardar borrador controla la visibilidad por separado. No hay cantidades editables por publicación ni cambio automático a una tercera disponibilidad por antigüedad.

El buscador muestra marca y modelo dependiente. Más filtros agrupa año exacto, condición, comuna del piloto de Santiago y precio mínimo/máximo. Cambiar marca limpia modelo; los filtros se conservan en la URL y se pueden limpiar. Sin resultados se puede quitar explícitamente el año o ampliar la comuna. Precio ascendente y descendente colocan A cotizar al final; un rango de precio excluye esas publicaciones.

La migración conserva las aplicaciones históricas y archiva condición, disponibilidad y cantidad anteriores en `details`. No elimina publicaciones ni medios, ni modifica respuestas históricas. Una pieza usada antigua no se clasifica automáticamente como Buen estado. Las columnas de aplicaciones históricas no participan en la búsqueda ni en la carga nueva.

## Verificación

- Preflight: 14 contratos de scripts, 7 pruebas de frontend, compilación de producción, 13 comprobaciones SSR y 35 pruebas de backend, todas aprobadas.
- Navegador: 10 recorridos aprobados, cinco escenarios en escritorio y móvil, contra una rama Neon aislada y Firebase Auth Emulator. La ejecución final usa el rol SQL de producción apuntando exclusivamente a QA.
- Contratos nuevos: dos portalones del mismo vehículo con negocio, condición y precio independientes; filtros exactos; acentos y mayúsculas; exclusión de A cotizar; ambos órdenes de precio; venta y republicación; rechazo de rangos inválidos; migración de hechos históricos y ejecución repetida por hash.
- Recorridos conservados: incorporación/revisión/activación, autos donantes, lotes con borradores, pieza suelta, procesamiento real de fotos, cotización a dos negocios y comparación parcial/completa.
- Se inspeccionaron capturas de escritorio y móvil; sin desbordamiento horizontal en los tamaños comprobados.

La rama `rfc-auto-validation-simple-20261204` (`br-divine-surf-b6g3ojpr`) deriva de producción, recibió la migración sin pérdida de filas y vence el 6 de diciembre de 2026 a las 23:00 UTC. Auth usa el emulador local; S3 se simula en memoria y Sharp procesa imágenes reales. No se crean fixtures ni cuentas de prueba en producción.

## Publicación

El respaldo `before-simple-listings-20261204` (`br-soft-math-b636c7es`) se verificó en estado ready, hijo de producción `br-morning-shape-b6sdpo2g`, sin compute. Vence el 18 de diciembre de 2026 a las 23:00 UTC. Antes del despliegue se registraron los conteos de las 72 tablas existentes: 19 usuarios, 5 negocios históricos y ninguna publicación automotriz todavía.

El workflow de producción conserva la configuración desplegada, verifica los hashes, aplica 029 y publica Functions y Hosting. El smoke exige `automotive-mvp-v2`, las sugerencias compartidas, consultas con los filtros nuevos y rechazo de un rango de precios inválido. Las comprobaciones de producción son de lectura o rechazo sin efectos.

La compatibilidad se confirma directamente con el negocio. No se amplía un año a otros años ni se promete homologación automática. El envío de correo transaccional continúa como el TODO aprobado del RFC original.
