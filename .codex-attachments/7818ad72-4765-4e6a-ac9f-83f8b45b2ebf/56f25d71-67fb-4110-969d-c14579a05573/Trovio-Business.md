# Trovio Business · Especificación para implementación

Documento de trabajo para la IA que implementará Business en cotizapp.web. Base analizada en main, a1d58ce. Lee AGENTS.md y revisa el esquema y la versión desplegada antes de empezar. Los nombres de tablas y rutas nuevas son propuestas. Entrega una implementación vertical completa con datos persistentes, controles en el servidor, migraciones, frontend adaptable, pruebas y verificación de producción. Mantén deshabilitada la venta del plan hasta validar todas las capacidades.

## 1. Resultado y decisiones de producto

Una empresa tiene un responsable central, una suscripción y varias sucursales. El responsable opera todas las sedes sin cambiar de cuenta. Un empleado entra con su propio usuario y solo opera las sedes asignadas. Un comprador encuentra una sola pieza, compara disponibilidad y precio por ubicación y contacta al local seleccionado.

Parámetros comerciales propuestos según la conversación, pendientes de ratificar antes de abrir ventas. Business cuesta $49.990 CLP mensuales, incluye cinco sedes activas contando la principal, diez fotos por producto, cuarenta destacados compartidos con rotación en portada y 365 días de estadísticas. Sin límite comercial de productos. Mantener paginación, cuotas técnicas de subida y control de abuso. No vender sedes adicionales ni cobrar por usuario en esta versión. No modificar los planes actuales ni los montos ya autorizados. Limitar la primera versión a un propietario central. Excluir transferencias de titularidad, franquicias de distintos contribuyentes, importación masiva y sincronización con ERP.

### Ejemplo obligatorio

El central crea un alternador a $60.000. Maipú tiene dos unidades con precio heredado, Quilicura una a $55.000 y Rancagua ninguna. El catálogo general muestra una ficha «Desde $55.000» con dos sedes disponibles. Al filtrar Maipú muestra $60.000 y contacta a Maipú. Si el central sube a $65.000, solo cambia Maipú. Cuando Quilicura vende su última unidad desaparece esa opción y el precio público pasa a $65.000. Si Quilicura vuelve a heredar, un cambio posterior vuelve a aplicarle. Conservar historial y fotos.

## 2. Hallazgos del repositorio

- functions/src/automotive/service.ts resuelve account y owner por stores.owner_id. La suscripción y antecedentes de cobro pertenecen a stores.auto_private. Conservar findi.stores como empresa y crear sedes hijas. Evita duplicar RUT, propietarios, cobros, enlaces de tienda y conciliaciones.
- auto_parts concentra precio, estado, stock, disponibilidad, confirmación y destacados. Las migraciones 026 a 038 cambiaron restricciones. La 036 vincula disponibilidad y cantidad. No basta añadir una lista de sucursales a la pieza.
- media.ts comprueba owner_id del archivo en varias rutas. Distinguir quién subió un archivo de quién puede usarlo o borrarlo. store-contact.ts usa el mismo teléfono para llamadas y wa.me.
- http.ts registra eventos por recurso. service.ts los asocia por pieza y outbox.ts elimina eventos a los 90 días. La consulta pública partSelect contiene una lista explícita de planes pagados. Revisar también todas las ramas que supongan tres planes.
- Mantener Angular, Firebase Auth, Functions API, Neon PostgreSQL, R2 y la modalidad alojada de Mercado Pago. No hace falta otro dominio ni un proyecto Firebase por empresa.

## 3. Base de datos y transición

Agregar migraciones numeradas desde 039 si sigue libre en sql/findi. Respetar transacciones, hashes, permisos de findi_backend, revocación a PUBLIC y RLS según las tablas existentes. Usar el tipo real de users.id para claves de usuario y text para store_id. Incluir timestamps, versión para concurrencia y claves foráneas. Propuesta mínima:

| Entidad nueva | Campos y reglas |
|---|---|
| auto_branches | id UUID, store_id, nombre, slug, dirección, comuna, ciudad, teléfono, whatsapp independiente, indicador de WhatsApp habilitado, horario opcional, estado, is_primary, revision. Unicidad por empresa de slug e índice parcial de principal. Garantizar exactamente una principal mediante transacción. |
| auto_branch_members | store_id, branch_id, user_id, role, status, granted_by, accepted_at, revoked_at. Una fila por asignación, índice por usuario y estado. El central sigue siendo stores.owner_id. |
| auto_branch_invites | id, empresa, correo normalizado, hash de token aleatorio de un uso, vencimiento, emisor y estado. Tabla hija con sedes y roles autorizados. Caducidad propuesta de 48 horas. |
| auto_part_offers | store_id, part_id, branch_id, price_mode, price_override_clp, stock, availability, state, confirmed_at, revision, updated_by. PK (part_id,branch_id). Índices por empresa/sede/estado y por pieza. |
| auto_branch_daily | fecha local, empresa, sede opcional, pieza, vistas, clics WhatsApp, llamadas. Clave única que incluya el caso sin sede mediante NULLS NOT DISTINCT si es compatible. Índice por empresa, sede y fecha. |

- Agregar UNIQUE(store_id,id) a piezas y sedes para FK compuestas desde ofertas y asignaciones. Impedir referencias cruzadas incluso con UUID válidos. Registrar cambios de permisos, sedes, precios, stock y suspensión en auditoría con actor, empresa, sede, recurso, fecha y cambios permitidos. No guardar tokens, contraseñas ni datos de tarjeta.
- La ficha conserva ID, URL, tienda, donante, descripción, compatibilidad, fotos, precio base y destacado global. Añadir sucursal de origen y propietario editorial (central o sede). La oferta manda sobre cantidades y publicación local. Añadir distinción entre bloqueo global y pausa local. Una venta local nunca marca como vendido el resto.
- Modos de precio inherit, fixed y quote. Solo fixed acepta un entero CLP positivo. inherit toma el precio base en lectura, incluso si es nulo. quote dice «Consultar». No usar cero para representar precio desconocido. Mantener condiciones de stock de la 036 por oferta. Una unidad física pertenece a una sola sede. No multiplicar stock al marcar varias. Un despiece de unidad única no admite duplicar la misma unidad entre sedes.
- Fase aditiva. Crear la principal para cada negocio automotriz, incluso gratis y suspendido, copiando ubicación y contacto. Inicializar WhatsApp desde public_phone solo si estaba habilitado. Copiar cada pieza a su oferta principal conservando estados, cantidad, fecha y precio heredado. No copiar blobs, datos privados ni contratos. Backfill idempotente por lotes sin sobrescribir modificaciones posteriores.
- Durante el despliegue mixto mantener sincronizada la oferta principal con escrituras antiguas mediante un mecanismo temporal probado o ventana de escritura controlada. Reconciliar altas, cambios y bajas justo antes del cambio de lectura. Verificar cero piezas huérfanas, igualdad de cantidades y estados, una principal por negocio y mismos IDs, fotos, URLs y suscripciones. Crear principal en el registro de nuevos negocios. Actualizar fixtures y semillas locales.
- Tras el cambio todas las lecturas usan ofertas. Si se mantienen campos antiguos para compatibilidad, son proyecciones de la principal en la misma transacción. No volcar stock agregado al campo antiguo limitado a 99.999. No eliminar columnas ni datos históricos en el primer despliegue.

## 4. Identidad y permisos

| Operación | Central | Encargado | Vendedor | Analista |
|---|---|---|---|---|
| Sedes, usuarios, facturación, destacados y métricas globales | Sí | No | No | No |
| Datos de contacto de sede | Todas | Asignadas | No | No |
| Crear piezas locales, editar precio, stock y publicación | Todas | Asignadas | Asignadas | No |
| Editar ficha y fotos locales no compartidas | Sí | De su sede | De su sede | No |
| Editar ficha compartida, asignar a otras sedes o eliminar globalmente | Sí | No | No | No |
| Consultas comerciales y respuestas | Todas | Asignadas | Asignadas | No |
| Métricas por sede | Todas | Asignadas | No | Asignadas |

- Usar Firebase Auth existente. El central crea el acceso invitando por correo y eligiendo sedes y roles. Aceptación con sesión verificada del mismo correo, por usuarios existentes o nuevos sin obligarlos a registrar negocio propio. Nunca compartir contraseñas. Reenvío invalida el enlace anterior. Impedir reuso, autoescalado y aceptación tras baja del plan. Consumir invitación y crear membresías en una transacción. Ofrecer enlace seguro para copiar si aún no hay envío transaccional. No incluir tokens en logs ni analítica.
- Una persona puede pertenecer a varias sedes, incluso tener negocio propio. Devolver contextos desde account sin datos de terceros. Selector explícito de empresa y sede. No mezclar roles entre sedes. «Todas» solo para el central de esa empresa. Invitado sin contexto válido ve selección o acceso denegado.
- En el servidor crear resolveContext y requirePermission, verificando UID, cuenta, empresa, membresía, sede, acción y vigencia en cada petición. No convertir empleados en administrador Trovio ni ampliar owner indiscriminadamente. Mantener facturación solo para propietario y operaciones administrativas existentes separadas. Permisos del cliente solo sirven para mostrar controles.
- Comprobar autorización dentro de transacciones en escrituras, con bloqueo en orden empresa, sede, pieza y oferta. Incluir store_id y branch_id en SQL, lotes, archivos y exportaciones. Rechazar un lote entero si contiene un ID ajeno. Revocación con efecto en la siguiente solicitud, incluso con sesión abierta. Limpiar cachés al cambiar contexto. Proteger también registros privados, solicitudes, adjuntos y borrado de cuenta.

## 5. API y funciones de negocio

En functions/src/automotive/http.ts y service.ts, extraer módulos de acceso, sucursales, ofertas y estadísticas para evitar más lógica duplicada. Mantener el prefijo /api/auto, la autenticación, el formato de respuesta y los clientes de una sola tienda. Rutas propuestas relativas al prefijo:

| Método y ruta | Contrato |
|---|---|
| GET /inventory/contexts | Empresas, sedes y capacidades permitidas. Sin datos financieros de otras personas. |
| GET, POST /inventory/branches y PATCH /inventory/branches/:id | Listar, crear, modificar contacto, pausar, reactivar, archivar o cambiar principal. Contar cupos con bloqueo. No dejar la empresa sin principal, no borrar histórico. |
| GET /inventory/members, POST /inventory/invites, POST /invites/accept, DELETE /inventory/invites/:id | Gestión de accesos e invitaciones. Aceptación con token en cuerpo, sin requerir membresía previa. |
| PATCH, DELETE /inventory/branches/:id/members/:uid | Cambiar rol o revocar solo la asignación indicada. Permitir revocación global por empresa. |
| GET /inventory y GET /inventory/statistics | storeId, branchId, filtros, fechas, cursor y límite. Resumen de todas las sedes solo para central. No descargar inventario completo al navegador. |
| POST /inventory/parts y PATCH /inventory/parts/:id/offers | Ampliar guardado existente para ficha y ofertas en una operación. Cambios parciales explícitos, omitir una sede no la elimina. |
| POST /inventory/parts/:id/offers/:branchId/movements | Ajustar cantidad o registrar venta local de forma atómica, con clave de idempotencia, versión y motivo. Nunca permitir saldo negativo. |

Ejemplo de extensión del cuerpo de una pieza existente, con IDs ilustrativos:

```json
{
  "revision": 8,
  "price": 60000,
  "offers": [
    {"branchId":"maipu","revision":3,"priceMode":"inherit","stock":2,"state":"publicado"},
    {"branchId":"quilicura","revision":1,"priceMode":"fixed","priceOverrideClp":55000,"stock":1,"state":"publicado"}
  ]
}
```

- Usar UUID reales. Separar revisión de ficha y de oferta. Devolver conflicto 409 en edición obsoleta y recargar sin perder el borrador. Nunca aceptar desde un usuario local campos globales de un producto compartido. Los usuarios locales pueden crear una pieza propia y el central convertirla en compartida. Archivar una oferta no elimina la ficha ni sus fotos. Para agrupar duplicados existentes exigir selección explícita, nunca fusionar por nombre o número OEM.
- Adaptar saveParts, saveDonor, confirmParts, deleteInventory, featurePart, saveProfile, inventory, verificación de medios y catálogos. Validar pertenencia de donante y pieza. La confirmación y caducidad de disponibilidad son locales. La suspensión administrativa de empresa bloquea todas sus sedes. Añadir suspensión administrativa por sede independiente de la pausa comercial.
- Revisar media.ts y limpieza en outbox.ts. Archivos de inventario pertenecen a la empresa y ficha, conservando el UID de subida para auditoría. Evitar que un exmiembro elimine imágenes o que una baja de usuario borre archivos compartidos. No ampliar el acceso a adjuntos privados de compradores. Diez fotos por ficha entre todas las sedes, con verificación concurrente.
- En cotizaciones y bandejas activas, asociar destinatario a sede elegida y derivar las consultas sin sede a central. Revalidar permisos en lectura, respuesta, avisos, exportación y descarga. Mantener históricos anteriores visibles al propietario. No enviar avisos de todas las sucursales a todos los empleados.

## 6. Experiencia del comprador y Angular

- En src/app/automotive/client.ts, access.ts y navegación de Mi negocio, agregar contexto central o sucursal, selector persistido por UID y empresa, validación al iniciar, cancelación de peticiones anteriores y estados vacíos, de carga, conflicto y permiso revocado. Al entrar por invitación evitar el flujo obligatorio de crear tienda.
- Crear pantallas Sucursales y Equipo con listado, estado, sedes usadas, edición, teléfono y WhatsApp independientes en formato internacional validado, vista previa de contacto, invitaciones y revocación. Permitir al propietario elegir la sede que quedará al bajar de plan.
- En inventory.ts, loose-parts-editor.ts y piece-fields.ts ofrecer una tabla editable por sede y tarjetas en móvil. Mostrar interruptor «Usar precio general», monto local, consultar, stock, estado y total de unidades. Al compartir, pedir cantidad por sede y no copiar la cantidad original automáticamente. Al cambiar precio general previsualizar sedes afectadas. Confirmar acciones destructivas mostrando alcance. Buscar por pieza, código, sede y estado.
- En catálogo, ficha, página de tienda, SSR y mapas del sitio revisar catalog.ts, detail.ts, store-contact.ts, seo.ts y functions/src/automotive/pages.ts. Aplicar elegibilidad, filtros geográficos, precio y disponibilidad sobre la MISMA oferta antes de agrupar, ordenar y paginar por producto. No combinar precio de una sede con ubicación de otra. Excluir pausadas, sin stock, suspendidas o fuera del plan. Si solo hay precios desconocidos, mostrar «Consultar». Con precios distintos mostrar el menor disponible con «Desde». Mantener URL canónica de pieza y sede seleccionable vía parámetro. Datos estructurados y ficha deben coincidir.
- En ficha mostrar sedes, precio efectivo, disponibilidad y ubicación. Si hay varias y no se eligió una, pedir selección antes de contactar. Cambiar botones fijos y normales de llamada y WhatsApp con la selección. Enlace wa.me con número de la sede en dígitos y mensaje codificado con pieza, sede y URL. Ocultar canal deshabilitado, sin sustituirlo silenciosamente por central. Revalidar al abrir una URL antigua. Nunca exponer datos privados de miembros.
- En admin.ts contar una suscripción por empresa, separar sedes activas y usuarios, mostrar estado, vencimiento y montos históricos reales. Actualizar info.ts, registro, condiciones, FAQs y todos los carruseles de planes. Evitar prometer funciones aún deshabilitadas.

## 7. Métricas

Registrar view, whatsapp y call en /events con empresa determinada en servidor desde la pieza y sede validada. Mantener consentimiento y deduplicación de 30 minutos. Una vista de ficha cuenta una vez para empresa, atribuida a la sede inicial si existe o al grupo «Sin sucursal». Cambiar el selector no multiplica vistas. Cada clic se atribuye a la sede elegida con deduplicación por pieza, sede y canal. No presentar clics como ventas ni contactos únicos. Separar ventas manuales solo si hay movimientos registrados.

En seller-statistics.ts presentar fechas, filtros de sede, tarjetas y gráfico diario, piezas más consultadas y comparación por sucursal. Totales de vistas incluyen las no atribuidas. Tasa de clics = clics / vistas, sin dividir por cero, aclarando que puede superar 100%. Contar productos distintos globalmente y sumar unidades por oferta. Nunca sumar cinco veces el mismo producto compartido. Usar America/Santiago para cortes diarios y consultar rangos semiabiertos.

Generar agregados diarios idempotentes antes de purgar eventos a 90 días. Conservar hasta 365 días agregados sin datos personales, con limpieza, índices y control de acceso por plan. Recalcular días recientes y no sobreescribir históricos ya purgados con ceros. Inicializar historia disponible sin inventar sedes ni meses previos. Mantener atribución al archivar una sede. No multiplicar eventos por JOIN con múltiples ofertas. Para planes menores mantener 7, 30 y 90 días.

## 8. Suscripción y degradación

- En functions/src/automotive/seller-plans.ts agregar business y capacidades explícitas para sedes, usuarios, estadísticas y publicaciones sin tope (null con comprobación explícita). Mantener 0 como cero permitido, nunca como ilimitado. Aplicar permisos desde el servidor según período efectivamente pagado. Corregir partSelect y revisar filtros, validadores, límites, tipos, scripts, mocks y pruebas que asuman tres planes.
- Modificar seller-plans.ts y business-subscription.ts de Angular. Mantener Mercado Pago alojado. En billing.ts, service.ts, http.ts, webhooks y syncSubscriptions probar checkout, monto validado por servidor, renovación, cancelación, rechazo, reembolso y duplicados. Revisar index.ts y configuración de plantillas si se habilita otro modo. No exigir plantilla de tarjeta en modalidad alojada. No modificar autorizaciones existentes ni crear una suscripción por sede. Sin cobros simultáneos ni cambio automático de precio.
- Cancelar renovación conserva Business hasta paidUntil. Avisar de vencimiento y permitir seleccionar principal. Al perder vigencia aplicar automáticamente el plan efectivo, por defecto Gratis. Solo principal pública y operable por central, ocultar ofertas secundarias, bloquear empleados e invitaciones, y aplicar límites de fotos, destacados, métricas y piezas según política vigente. Conservar todo el inventario, archivos y asignaciones. No transferir existencias entre sedes. No depender del cron para bloquear lecturas. Al reactivar permitir al central revisar y habilitar sedes y accesos, sin reactivar revocados o suspendidos.

## 9. Entrega y pruebas bloqueantes

1. Agregar migraciones y pruebas de actualización desde la versión actual y BD vacía. Verificar hashes, restricciones, índices, registros duplicados, planes anteriores, RUT, disponibilidad y usuarios existentes. Usar datos locales ficticios con dos empresas, tres sedes, un miembro en dos, uno revocado y un propietario que trabaje en otra empresa.
2. Probar API para cada rol, incluyendo cambio de IDs en URL, cuerpo, lotes, eventos, medios y cotizaciones. Exigir denegación sin filtrar datos, ni cambios parciales. Probar correo incorrecto, token vencido, reusado, revocado y usuario sin verificar.
3. Ejecutar el ejemplo del alternador de extremo a extremo en móvil y escritorio. Probar dos ventas simultáneas de última unidad, dos altas de quinta sede, límite de destacados y fotos, cambio de principal, edición concurrente y exportación restringida.
4. Probar búsqueda, comuna, orden, paginación, vista SSR, WhatsApp, llamada, sedes pausadas, bloqueo global, vista sin sede, métricas con zona horaria y deduplicación, vencimiento sin cron y reactivación. Probar que cinco sedes producen un cobro y un solo ingreso en admin.
5. Medir consultas con EXPLAIN ANALYZE en local con 10.000 piezas y cinco sedes. Evitar N+1 y respuestas sin paginar. Comparar latencia, memoria y volumen con la línea base. No lanzar «ilimitado» sin probar la carga.
6. Ejecutar npm run preflight:production, pruebas de Functions, suites Angular y Playwright con fixtures locales. Ampliar scripts/smoke-production.mjs y e2e/recurring-local.mjs. Registrar resultados por caso y pendientes reales. No generar cuentas, cotizaciones ni cargos de prueba en producción.
7. Hacer despliegue aditivo con bandera apagada, verificar migraciones y permisos, habilitar lecturas nuevas antes de ventas. Preservar configuración mediante functions/scripts/lib/server-config.mjs y flujo npm run deploy:local, commit y push a origin/main según AGENTS.md. Verificar trovio.cl y release. Para reversión deshabilitar altas Business y edición multisede sin borrar información ni suspender la conciliación de pagos. No restaurar código antiguo que ignore ofertas ya vendidas.

Criterio de cierre: el propietario puede ejecutar todo el ejemplo desde la web, el empleado solo opera su sede, el comprador contacta al local correcto, la suma de estadísticas es explicable y el administrador verifica una única suscripción. Todas las restricciones se sostienen llamando directamente a la API.
