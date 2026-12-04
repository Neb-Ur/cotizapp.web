# PostgreSQL de Trovio en Neon

El MVP utiliza el esquema `findi` en Neon, Firebase Auth para la identidad y Cloud Functions para el acceso a datos. Angular no recibe credenciales SQL. El nombre `findi` y el proyecto Firebase `cotizapp-d71c8` son identificadores de infraestructura conservados.

## Conexiones y despliegue

La ejecución utiliza `DATABASE_URL` desde Secret Manager, con el rol restringido que pertenece a `findi_backend`. Las migraciones utilizan `FINDI_NEON_MIGRATION_URL`, con un propietario distinto y una conexión directa al mismo endpoint y base. No intercambiar estos roles ni incorporar las URL a Git.

`functions/scripts/preserve-storage-config.mjs` conserva la selección desplegada antes de publicar. `migrate-auto-catalog.mjs` verifica el destino, el registro y los hashes de las migraciones antes de aplicar DDL. `SQL_PROVIDER=neon`, `SQL_SCHEMA_VARIANT=compact` y `USE_SQL_DATABASE=true` describen la configuración activa. La compatibilidad de conexión Cloud SQL se conserva en las utilidades de infraestructura; no es el backend del MVP.

## Esquema vigente e histórico

`users` conserva los UID de Firebase. `stores` incorpora la verificación y la operación de los negocios. Las tablas `auto_*` guardan autos, piezas, solicitudes, destinatarios, respuestas versionadas, adjuntos, incorporaciones, invitaciones, avisos, reportes y auditoría.

Las migraciones 001–026 son históricas e inmutables. Las 027 y 028 incorporan el MVP. No borrar sus archivos ni reconstruir el historial cambiando SQL ya aplicado. Las tablas anteriores permanecen archivadas y no alimentan las API automotrices. Su documentación y las herramientas de transferencia originales están en la [rama histórica](https://github.com/Neb-Ur/cotizapp.web/tree/legacy/ferreterias-maestros-2026-12-04).

## Validación y recuperación

El preflight usa PostgreSQL PGlite independiente por fixture. Los recorridos de navegador usan una rama Neon `rfc-auto-validation-*` y Firebase Auth Emulator; el lanzador verifica el nombre y el hostname antes de admitir operaciones. Los pasos están en el [README](../../README.md#desarrollo-y-validación).

Antes de una migración de producción se toma un respaldo y se comprueban los conteos, los roles y las conexiones. Para restaurar, utilizar una rama aislada y conciliar cualquier solicitud nueva antes de cambiar el destino de producción. El respaldo y la comprobación del corte automotriz se documentan en el [informe de QA](../qa/automotive-mvp-2026-12-04.md). La rama de código por sí sola no constituye un respaldo de datos ni imágenes.
