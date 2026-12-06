# PostgreSQL de Trovio en Neon

El MVP utiliza el esquema `findi` en Neon, Firebase Auth para la identidad y Cloud Functions para el acceso a datos. Angular no recibe credenciales SQL. El nombre `findi` y el proyecto Firebase `cotizapp-d71c8` son identificadores de infraestructura conservados.

## Conexiones y despliegue

La ejecución utiliza `DATABASE_URL` desde Secret Manager, con el rol restringido que pertenece a `findi_backend`. Las migraciones utilizan `FINDI_NEON_MIGRATION_URL`, con un propietario distinto y una conexión directa al mismo endpoint y base. No intercambiar estos roles ni incorporar las URL a Git.

`functions/scripts/preserve-storage-config.mjs` conserva la selección desplegada antes de publicar. `migrate-auto-catalog.mjs` verifica el destino, el registro y los hashes de las migraciones antes de aplicar DDL. `SQL_PROVIDER=neon`, `SQL_SCHEMA_VARIANT=compact` y `USE_SQL_DATABASE=true` describen la configuración activa. La compatibilidad de conexión Cloud SQL se conserva en las utilidades de infraestructura; no es el backend del MVP.

## Esquema vigente e histórico

El esquema activo contiene **14 tablas**, más `public.findi_schema_migrations` para los hashes y el historial:

| Área | Tablas |
|---|---|
| Cuentas y negocios | `users`, `stores` |
| Inventario | `auto_donors`, `auto_parts`, `auto_vehicle_models` |
| Cotizaciones | `auto_quotes`, `auto_quote_lines`, `auto_recipients`, `auto_responses` |
| Archivos y operación | `auto_media`, `auto_outbox`, `auto_audit`, `auto_reports`, `auto_events` |

`users.id` conserva el UID de Firebase. Cada `auto_parts` representa una pieza de un negocio, con texto libre y condición propia. `auto_vehicle_models` aporta sugerencias sin exigir catálogo ni FK de homologación. El responsable y RUT privados, la verificación de correo y el bloqueo del negocio están en `stores`.

Las migraciones 001–031 siguen siendo inmutables. `032-piece-conditions.sql` amplía el CHECK de condición con `nuevo` y `en_desarme`, conservando las filas existentes. `031-remove-retired-tables.sql` elimina 59 tablas ajenas al MVP, las tres vistas anteriores, las funciones sin uso y los triggers de ubicación que consultaban tablas retiradas. El registro de migraciones se conserva. La documentación del producto anterior está en la [rama histórica](https://github.com/Neb-Ur/cotizapp.web/tree/legacy/ferreterias-maestros-2026-12-04).

La migración enumera los destinos y usa `RESTRICT`, sin `CASCADE`: una dependencia inesperada revierte toda la transacción. Conserva las filas de las 14 tablas del MVP; solo cancela avisos de invitaciones retiradas que aún estuvieran pendientes, fallidos o enviándose. Las solicitudes de incorporación y sus invitaciones ya no forman parte del registro ni de la exportación de cuenta.

El runner difiere `031` durante el predeploy. Después de publicar la API y el mantenimiento compatibles, el workflow ejecuta `migrate-auto-catalog.mjs --prune-legacy`. Antes de eliminar tablas pendientes comprueba que `/api/health` informa exactamente el SHA del despliegue. Los despliegues siguientes verifican el hash de `031` como el del resto de las migraciones.

El [diagrama vigente](esquema-mvp.mmd) incluye todas las columnas y claves foráneas del MVP. Los campos JSON guardan detalles flexibles; sus referencias no son claves foráneas SQL. Las columnas históricas de `users` y `stores` se conservan; el alcance de esta limpieza son tablas y dependencias retiradas.

## Validación y recuperación

El preflight usa PostgreSQL PGlite independiente por fixture. Los recorridos de navegador usan una rama Neon `rfc-auto-validation-*` y Firebase Auth Emulator; el lanzador verifica el nombre y el hostname antes de admitir operaciones. Los pasos están en el [README](../../README.md#desarrollo-y-validación).

El respaldo previo a `031` es la rama Neon `before-mvp-table-cleanup-20261206` (`br-mute-night-b6gc8ioa`), sin compute. Conserva también las tablas retiradas. Antes de una migración de producción se toma un respaldo y se comprueban los conteos, los roles y las conexiones. Para restaurar, utilizar una rama aislada y conciliar cualquier solicitud nueva antes de cambiar el destino de producción. El respaldo y la comprobación del corte automotriz se documentan en el [informe de QA](../qa/automotive-mvp-2026-12-04.md). La rama de código por sí sola no constituye un respaldo de datos ni imágenes.
