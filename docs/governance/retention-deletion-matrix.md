# Retención y eliminación del MVP automotriz

Esta matriz describe la política operativa implementada en el código del MVP. Los registros históricos conservan su gestión por soporte; la limpieza del repositorio no ejecuta eliminaciones en bases de datos, Firebase Auth o R2.

| Información | Comportamiento implementado |
| --- | --- |
| Lista local sin enviar | Vence a los siete días en ese navegador. No guarda datos de contacto. Las referencias a fotos privadas se retiran al cambiar de cuenta. |
| Solicitud abierta | Vence a los siete días. No admite nuevas respuestas tras cierre, cancelación o vencimiento. |
| Solicitud finalizada y adjuntos | El mantenimiento elimina solicitudes y adjuntos a los noventa días desde el cierre o vencimiento. |
| Fotos privadas de una solicitud no enviada | Si no existe la solicitud y la foto tiene más de veinticuatro horas, el mantenimiento la elimina. |
| Invitaciones | Son de un uso y vencen a los siete días. Reemitir revoca la invitación anterior. |
| Cola de avisos | No envía correos sin transporte configurado. Cancela avisos de solicitudes o invitaciones no vigentes; elimina avisos enviados o cancelados con más de noventa días de antigüedad. |
| Eventos de uso | El mantenimiento elimina los registros con más de noventa días. |
| Fotos públicas retiradas | Sus objetos se limpian mediante la cola persistente, sin borrar el bucket ni archivos de otros recursos. |
| Cuenta, incorporación, inventario, reportes y auditoría | La eliminación se solicita a soporte. La cuenta se restringe y sus publicaciones se pausan; la resolución y la revisión de relaciones se gestionan manualmente. |
| Datos y acuerdos históricos | Permanecen archivados y se atienden por soporte; no se convierten en repuestos ni se eliminan en el corte. |
| Respaldos Neon | Cada rama de respaldo conserva su caducidad configurada; una restauración requiere conciliar las operaciones posteriores al respaldo. |

El mantenimiento se ejecuta cada quince minutos. Los borradores de respuesta y las revisiones se gestionan como parte de su solicitud. Las solicitudes de acceso o eliminación se registran para administración y no se dan por resueltas al pulsar el botón de solicitud.
