# Limpieza de tablas fuera del MVP

La migración `031-remove-retired-tables.sql` elimina 59 tablas del catálogo anterior, incorporación por invitación, geografía normalizada y soporte histórico. Conserva las 14 tablas utilizadas por el MVP y `public.findi_schema_migrations`. Los archivos de migraciones anteriores mantienen sus hashes.

## Respaldo y ensayo en Neon

- Proyecto: `crimson-credit-77789114`.
- Origen: `production`, `br-morning-shape-b6sdpo2g`.
- Ensayo: `rfc-auto-validation-mvp-cleanup-20261206`, `br-bold-tree-b61us49s`, con expiración el 9 de diciembre de 2026.
- Respaldo: `before-mvp-table-cleanup-20261206`, `br-mute-night-b6gc8ioa`, confirmado `ready`, sin compute ni expiración automática.
- La migración se ensayó en la rama con las filas de producción. Los conteos y hashes agregados de cada una de las 14 tablas del MVP coincidieron antes y después. Una segunda aplicación verificó el historial y no repitió DDL.

No se crean cuentas, tiendas ni solicitudes ficticias en producción. Los ejemplos de esta validación se crearon exclusivamente en la rama de ensayo y en PostgreSQL PGlite.

## Dependencias retiradas y despliegue

Se eliminan los triggers `sync_user_location` y `sync_store_location`, que escribían en tablas de geografía antiguas. También se retiran tres vistas, ocho funciones y la FK de `stores.ip_report_id` hacia reportes del sistema anterior. Las columnas de las tablas del MVP permanecen intactas.

El backend deja de consultar solicitudes e invitaciones de incorporación. La exportación de cuenta contiene los datos actuales; las APIs retiradas mantienen la respuesta 410. El mantenimiento cancela avisos de invitaciones anteriores y continúa con solicitudes, adjuntos y avisos del MVP.

El predeploy verifica las migraciones previas sin ejecutar la eliminación pendiente. El workflow publica primero la API y el mantenimiento compatibles, comprueba que `/api/health` corresponde al SHA del despliegue y después ejecuta `--prune-legacy`. La transacción usa una lista explícita de tablas y `RESTRICT`, con límites de bloqueo y ejecución. Una dependencia imprevista revierte la operación y su registro de migración.

## Validaciones ejecutadas

- Preflight completo: 15 pruebas de scripts, 8 de frontend, build Angular, smoke SSR y 40 pruebas de backend.
- El conjunto del backend usa el esquema final en los fixtures del MVP. La prueba específica de `031` agrega una FK inesperada y comprueba rollback de tablas, triggers, estado de la cola y registro de migración. Después elimina la dependencia del fixture, aplica la migración y verifica preservación íntegra del MVP y reejecución sin cambios.
- Prueba HTTP con Neon: 12 solicitudes exitosas usando la credencial restringida del runtime, miembro de `findi_backend`, sin superusuario ni bypass de RLS. Registro de cuenta y negocio, publicación, catálogo/configuración, solicitud, respuesta, exportación y administración. El mantenimiento programado también terminó correctamente sobre las 14 tablas.
- Las comprobaciones finales de publicación y producción se ejecutan mediante el workflow: migración diferida y smoke público. La recuperación desde el respaldo se debe ensayar en una rama aislada y conciliar cualquier dato del MVP creado después del corte antes de modificar conexiones.
