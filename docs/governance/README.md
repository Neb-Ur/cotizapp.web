# Privacidad y operación del MVP

Las condiciones y la privacidad publicadas se implementan en `src/app/automotive/info.ts` y utilizan la identidad responsable definida en `legal-identity.config.ts`. El [RFC](../rfc/0001-mvp-desarmadurias-y-repuestos.md) describe los permisos y los flujos; la [matriz de retención](retention-deletion-matrix.md) describe el comportamiento implementado.

Los datos de cotización son privados para su comprador y los negocios elegidos. Cada negocio solo accede a su entrega y a sus propias respuestas. El correo verificado procede de Firebase Auth. Los documentos y evidencias de incorporación no forman parte del catálogo público. Los accesos administrativos de soporte se registran.

La cuenta permite exportar información y solicitar su eliminación. La solicitud restringe el procesamiento y pausa las publicaciones; soporte revisa la identidad, los registros asociados y la información histórica antes de resolverla. No equivale a un borrado inmediato de Firebase y PostgreSQL.

Los datos, acuerdos e imágenes del producto anterior permanecen archivados. La limpieza de archivos de main no los borra ni modifica sus respaldos. La documentación de aquella operación se conserva en la [rama histórica](https://github.com/Neb-Ur/cotizapp.web/tree/legacy/ferreterias-maestros-2026-12-04/docs/governance).

Los correos de cotización permanecen como TODO aprobado. Firebase Auth conserva verificación y recuperación de acceso; las solicitudes y respuestas funcionan mediante las bandejas de Trovio.


## Registro directo de negocios — 5 de diciembre de 2026

La migración 030 conserva las tablas anteriores y agrega nombre/RUT privados del responsable, método de registro y fecha de verificación del correo. Solo titular y administración acceden al nombre y RUT; las respuestas públicas usan proyecciones explícitas. La dirección comercial es obligatoria para el alta y su publicación es optativa. El enlace del negocio admite únicamente http/https. La insignia Correo verificado describe Firebase Auth y no certifica identidad ni existencia física.

El administrador puede bloquear/desbloquear con auditoría. Reingresar o repetir el alta no reactiva un negocio bloqueado. El RUT normalizado tiene unicidad entre negocios para evitar duplicación por nuevas cuentas; correcciones o recuperaciones se atienden por soporte. La política de acceso, exportación y eliminación existente se aplica también a estos datos privados.
