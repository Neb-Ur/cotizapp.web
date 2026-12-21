# Trovio Business

## Alcance del despliegue

La migración 039 es aditiva. La venta sigue cerrada. El catálogo de cobro conserva Gratis, Crecimiento y Profesional. La capacidad Business se evalúa con la suscripción de la empresa y su fecha de pago vigente. Business cuesta $79.990 CLP al mes. Mostrar el precio no genera cargos.

En una cuenta habilitada, abrir Sucursales desde el menú. Crear las sedes, configurar cada teléfono y habilitar por separado WhatsApp. Para compartir una pieza, buscarla por nombre o código, abrirla, seleccionar Compartir aquí y asignar unidades explícitas. El precio local puede heredar el general, fijarse o quedar en consulta. Hacer principal define qué inventario sobrevive públicamente al vencimiento sin mover unidades.

En Equipo se puede copiar una invitación por correo y rol. El destinatario necesita una sesión verificada con el mismo correo. Un nuevo enlace sustituye al anterior. Tras una interrupción del plan, revisar y habilitar las sedes y volver a invitar al personal. El historial se conserva.

## Evidencia local

| Comprobación | Resultado |
| --- | --- |
| PostgreSQL 15.8 aislado | 38 archivos de migración verificados dos veces. La segunda ejecución omite los hashes coincidentes. |
| Actualización con datos previos | Se comprobó la conservación de la ficha y la lectura con el rol de backend tras actualizar desde 038. |
| Dos conexiones de PostgreSQL | Solo una de dos altas obtuvo la quinta sede. Solo una venta descontó la última unidad. |
| Alternador | El precio general cambió de $60.000 a $65.000. Quilicura conservó $55.000 hasta la venta. El catálogo filtrado por Maipú excluyó el precio ajeno. |
| Acceso por HTTP | Rechazo de enlace reemplazado, cuenta sin verificar, sede ajena, cambio de precio global por empleado, evento de otra empresa y lote mixto. La revocación bloqueó inventario y métricas. |
| Chromium de escritorio y móvil | Se verificaron la selección previa al contacto, los destinos de teléfono y WhatsApp, la edición del precio base y la venta. Los datos iniciales se prepararon mediante el servicio local. |
| Suscripciones existentes | Los escenarios aislados usan un proveedor simulado para consentimientos, recuperación, renovaciones, rechazo, cancelación, reembolso, duplicados y reversas. |

La prueba con EXPLAIN ANALYZE ordenó 10.000 piezas por precio y devolvió 25. Se comparó la misma consulta con una y cinco sedes. Las cifras son de una ejecución local, sin garantía de latencia en Neon.

| Sedes | Tiempo | Bytes de las filas SQL serializadas | Mayor ordenamiento en memoria |
| --- | ---: | ---: | ---: |
| 1 | 381 ms | 27.633 | 1.088 kB |
| 5 | 599 ms | 44.197 | 1.088 kB |

Se reproduce con `npm run preflight:production`, `sh functions/tests/recurring-pg.sh` y `sh e2e/recurring-local.sh`. Los dos últimos scripts usan un entorno aislado de macOS. El primero de esos dos requiere PostgreSQL 15.

## Antes de abrir ventas

- Ratificar las condiciones. Aún falta certificar el ciclo de cobro específico de Business. Mantener el plan fuera del checkout y los carruseles comerciales.
- Completar la paginación del inventario general antiguo y la integración de la edición por sede en los formularios existentes. La vista Sucursales ya pagina de 25 en 25.
- Las rutas de cotización y respuesta del MVP siguen retiradas con HTTP 410. Queda pendiente un flujo comercial por sede con permisos de adjuntos.
- Completar la revisión de filtros y gráficos por sede, directorio, datos estructurados y todos los estados de reactivación. La deduplicación de eventos sigue dependiendo de la sesión del navegador.
- Ampliar la matriz de navegadores, crear las sedes y aceptar invitaciones desde la interfaz en pruebas automatizadas y medir latencia bajo carga sostenida.

## Reversión operativa

Mantener la venta cerrada y configurar `TROVIO_BRANCH_EDITS=off` en la función para bloquear la escritura desde las rutas de sucursales, conservando lectura, revocaciones y conciliación. No deshacer la migración ni restaurar versiones que ignoren movimientos posteriores. Verificar la versión con `/api/health` y ejecutar la comprobación de producción con el flujo de despliegue local.
