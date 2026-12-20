# Trovio · Suscripciones en Chile

Revisión local del 19 de diciembre de 2026 sobre `1948722`. Sin despliegue ni modificaciones de cuentas, planes o suscripciones de producción. La rama de trabajo local es `main`. Los archivos ajenos `.codex-attachments/` y `design-qa.md` quedaron intactos.

## Recomendación para probar desde el celular

Empezar con **Suscripciones por enlace individual**. Es el flujo para el que Mercado Pago describe continuar sin cuenta en [Proceso de cobro](https://www.mercadopago.cl/developers/es/docs/subscriptions/overview). El negocio sigue necesitando su sesión de Trovio. El comprador autoriza el pago en el sitio de Mercado Pago. Crédito y débito figuran para Chile. La [FAQ comercial](https://www.mercadopago.cl/herramientas-para-vender/suscripciones) confirma en general que se puede pagar sin cuenta. No se probó la opción de invitado con un comprador real, ni el comportamiento ante restricciones del emisor, autenticación adicional o controles de riesgo.

La segunda modalidad usa **plan asociado y tarjeta tokenizada**. Está preparada para validación, desactivada por defecto. No se ha confirmado que el formulario integrado permita invitados en esta aplicación, ni que todas las tarjetas admitidas por el enlace funcionen con él. No hay cambio automático de modalidad si se produce un error.

| Plan | Precio mensual | Piezas activas |
|---|---:|---:|
| Gratis | $0 | 50 |
| Crecimiento | $1.000 CLP | 250 |
| Profesional | $1.100 CLP | 1.000 |

La [ayuda general sobre montos](https://www.mercadopago.cl/ayuda/monto-minimo-maximo-pagar_620) aportada por el propietario informa un mínimo de $1.000 para dinero en cuenta y tarjetas de crédito, débito y prepago. Ambos precios lo cumplen. No se pudo recuperar directamente esa página en esta revisión. La [documentación de Suscripciones por país](https://www.mercadopago.cl/developers/es/docs/subscriptions/how-tos/payment-methods-by-country) indica que los límites se validan al crear o modificar el recurso. No se verificó un mínimo específico de Suscripciones ni se probó $1.100 con el proveedor. No se atribuye a ese límite el error previo.

## Diagnóstico real de solo lectura

- La función `api` en `southamerica-west1` respondió activa con la versión base. Tiene vinculado el Access Token de producción y no tiene vinculado un secreto de webhook. La API de Mercado Pago aceptó las consultas. El comercio es MLC, activo y con ventas permitidas. No consta por estas consultas la aprobación formal de identidad o de todos los productos.
- La búsqueda encontró cero planes remotos y una suscripción individual pendiente de $1.000 CLP al mes, con comercio coincidente, sin tarjeta asociada y con cero cobros. La aplicación de desarrolladores gestiona las credenciales. El catálogo de precios de Trovio no crea planes en Mercado Pago.
- En las 24 horas consultadas aparecieron diez respuestas 502 de checkout y después seis 200. El último 502 observado fue a las 19:34:18 UTC y el último 200 a las 20:23:45 UTC del 19 de diciembre. El registro histórico no permite recuperar el motivo original del proveedor. Un 200 de checkout no acredita dinero.
- [Pago pendiente sin plan](https://www.mercadopago.cl/developers/es/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments) explica que el medio de pago aún no está definido. Solo el pagador puede completar la autorización. La documentación aportada indica cancelación a los tres meses sin completar. Trovio consulta el estado remoto en vez de inferir una cancelación por antigüedad.
- La [referencia de creación](https://www.mercadopago.cl/developers/en/reference/online-payments/subscriptions/create-preapproval/post) exige para el flujo sin plan que el correo coincida con el del pagador. La aplicación pide ese correo y permite que difiera del de Trovio. El correo de un enlace pendiente se muestra al titular y queda fijo para ese intento. No se ha demostrado una discrepancia real.

## Arquitectura y controles

1. **Reserva y consentimiento.** El servidor verifica autenticación, titular, estado del negocio, correo, plan, precio publicado y aceptación de recurrencia. Una transacción corta reserva una referencia única antes de contactar al proveedor. La referencia no contiene datos personales. Una versión evita que respuestas obsoletas sobrescriban cambios más recientes. La red queda fuera del bloqueo de la fila de negocio.
2. **Enlace individual.** `POST /preapproval` con `pending`, moneda CLP, frecuencia mensual, correo y referencia. Trovio valida el dominio chileno, HTTPS e ID de `init_point`. La vuelta a `https://trovio.cl/mi-negocio?billing=return` solicita una comprobación independiente. No se concede cupo por la redirección.
3. **Tarjeta.** [Suscripción con plan](https://www.mercadopago.cl/developers/es/docs/subscriptions/integration-configuration/subscription-associated-plan) requiere un plan activo y verificación del vendedor. Se consulta `GET /preapproval_plan/{id}` antes de contratar. Se valida comercio, aplicación, moneda, monto, frecuencia, retorno y ausencia de prueba o límite de ciclos. El [componente de tarjeta de MercadoPago.js](https://www.mercadopago.cl/developers/en/docs/checkout-api-orders/payment-integration/websites/cards) se usa exclusivamente para tokenizar. El único alta de cobro es `POST /preapproval` con `preapproval_plan_id`, `card_token_id`, correo, referencia y `authorized`. No se crean órdenes ni pagos únicos. El navegador entrega el token efímero y, si está disponible, el identificador de dispositivo. No se persisten PAN, CVV, token o formulario. PostgreSQL conserva solo una huella SHA-256 del token para impedir reuso entre intentos y negocios durante la retención de la cola.
4. **Incertidumbre y rechazo.** Una búsqueda vacía después de un POST incierto no libera la referencia. La conciliación busca por correo y compara la referencia, sin repetir la creación. Un rechazo explícito de token reconocido permite otro intento con token nuevo. Un error desconocido, caída antes del envío o respuesta perdida puede requerir revisión manual. No se presupone idempotencia remota de `/preapproval`. No liberar manualmente un intento incierto basándose solo en una búsqueda vacía.
5. **Cobros.** Se consulta la suscripción y se pagina [la búsqueda de cobros](https://www.mercadopago.cl/developers/en/reference/online-payments/subscriptions/authorized-payment-search/get) con límite 15 y avance por resultados recibidos. `processed` admite intentos agotados. Se exige pago acreditado y se consulta `GET /v1/payments/{id}` con validación de identificador, comercio, modo real, monto, moneda, fecha, referencia si está presente y reembolso explícito cero. El vínculo al negocio se establece mediante suscripción, referencia y cobro. Se rechazan importes o condiciones distintos. La autorización por sí sola y los datos de una notificación nunca conceden cupo.
6. **Vigencia.** Como política local propuesta, cada pago verificado cubre un mes calendario UTC desde su aprobación, ajustando al último día del mes. Se usa la mayor vigencia válida y no se suman meses por duplicados. La próxima fecha prevista proviene de Mercado Pago y podría diferir de esa vigencia ante un pago tardío. Confirmar esta regla comercial antes de activar. El reembolso total o contracargo invalida el período afectado. El parcial conserva solo un período ya verificado y requiere revisión. Una búsqueda incompleta no borra un período confirmado. Vigencias antiguas sin ID individual se conservan hasta su vencimiento y requieren revisión ante reversión.
7. **Cancelación y cambio.** Se valida la identidad del contrato y se consulta o solicita su cancelación sin depender del listado de pagos. Se conserva el período vigente. Para cambiar de plan se cancela la renovación y se contrata el nuevo al vencer el período. No hay prorrateo ni cambio inmediato con cobros superpuestos. Al vencer se vuelve a Gratis. Si sobran publicaciones, se bloquean aumentos de cupo y se conservan las piezas. El historial mínimo de contratos anteriores evita aplicar una reversión tardía al plan actual.

## Webhooks y conciliación

URL propuesta para producción, aún sin publicar

`https://trovio.cl/api/auto/billing/webhook`

En **Tus integraciones → aplicación de Trovio → Webhooks** habilitar **Planes y suscripciones** y **Pagos** en el ambiente correcto. Los [avisos de Suscripciones](https://www.mercadopago.cl/developers/es/docs/subscriptions/subscription-notifications) van a la aplicación asociada al recurso. Para que reciba los avisos de planes compartidos, crear esos planes por API con esa aplicación. Los creados manualmente en el panel y sus enlaces no notifican a la aplicación del vendedor. Algunos cambios, incluido el monto, requieren consultar los recursos.

| Tópico | Consulta de verificación |
|---|---|
| `subscription_preapproval` | `GET /preapproval/{id}` |
| `subscription_preapproval_plan` | `GET /preapproval_plan/{id}` |
| `subscription_authorized_payment` | `GET /authorized_payments/{id}` |
| `payment` | `GET /v1/payments/{id}` y vínculo por `payment_id` |

La [guía oficial de Webhooks](https://www.mercadopago.cl/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks) describe 22 segundos para confirmar y reenvíos cada 15 minutos inicialmente, con intervalos posteriores más largos. No se comprobó si se vuelve a firmar cada reenvío. Se valida HMAC-SHA256 con comparación de tiempo constante. Se omiten del manifest los campos ausentes de ID y petición. Se exige timestamp en segundos o milisegundos, sin descartar por antigüedad. El ID alfanumérico se normaliza a minúsculas. Un aviso con firma válida sin ID en la URL queda en cuarentena, sin guardar ni consultar el ID del cuerpo. La conciliación usa solo contratos locales conocidos.

El endpoint queda fuera de la puerta del piloto únicamente para ese POST. Responde 200 después de persistir el aviso o detectar la misma entrega, 401 ante firma inválida y 503 si falta configuración o falla la persistencia. Se reutiliza `findi.auto_outbox` con clave única. El proceso de mantenimiento existente corre cada 15 minutos. Procesa hasta 30 trabajos por pasada, usa reintentos con espera y mantiene fallos tras 12 intentos para revisión. Los trabajos enviados y huellas se depuran después de 90 días. El historial de cobros no tiene ese recorte. El lote de 30 suscripciones rota por última tentativa, incluso en caso de fallo. Sin aviso, la conciliación periódica cubre suscripciones vigentes e intentos en creación. El mantenimiento y la consulta manual deben probarse con datos del proveedor antes de activar.

## Configuración pendiente y orden de habilitación

| Variable | Uso |
|---|---|
| `TROVIO_MERCADOPAGO_TOKEN` | Access Token del servidor ya vinculado en Secret Manager. Mantenerlo privado. |
| `TROVIO_MP_COLLECTOR`, `TROVIO_MP_APPLICATION` | IDs esperados del vendedor y de la aplicación. Verificar y configurar antes del despliegue para poder conciliar y administrar contratos existentes. |
| `TROVIO_MP_WEBHOOK_SECRET` | Secreto de firma de la aplicación en Secret Manager. No incluir en archivos de configuración. |
| `TROVIO_MP_WEBHOOK_ENABLED` | Solo usar `true` después de disponer del secreto y sus permisos. Controla su vinculación a la API. |
| `TROVIO_MP_MODE` | Ausente u `off` impide nuevas altas. `hosted` permite enlace individual. `card` selecciona planes tokenizados. |
| `TROVIO_MP_PUBLIC_KEY` | Solo clave pública del SDK para tarjeta. |
| `TROVIO_MP_GROWTH_PLAN`, `TROVIO_MP_PRO_PLAN` | Solo en modo tarjeta. IDs distintos de planes activos creados por API para esta aplicación. |

La utilidad de conservación retiene los selectores no secretos que ya estén desplegados. No crea sus valores iniciales. Acordar primero la configuración de ambos servicios, verificar la identidad del vendedor y el acceso a Suscripciones. Mantener altas apagadas hasta probar firma, entregas del simulador, recuperación y validación de los campos reales. Revisar los permisos, alertas de trabajos fallidos, retención de datos y política de cobros antes del piloto.

**Revisión estática de `npm run deploy:local`.** Exige rama main y archivos versionados limpios, empaqueta HEAD en un temporal y omite los archivos sin seguimiento. Reutiliza dependencias locales, consulta Firebase, conserva configuración, prueba scripts, compila Angular y prueba SSR. Ejecuta Firebase CLI 15.32.1 mediante npm exec con posibilidad de descarga. Publica Functions y Hosting, con reglas Firestore opcionales. Los hooks compilan Functions y aplican migraciones con hashes. Luego ejecuta la fase de limpieza de tablas retiradas y verifica producción y versión. No corre todas las pruebas de Angular, Functions o navegador. No se ejecutó. La versión local necesita un commit que incluya los archivos nuevos antes de poder publicarse. No hay migraciones nuevas ni históricas modificadas.

## Prueba posterior desde celular

Solo después de autorización independiente para configuración y despliegue. Verificar primero el evento del simulador oficial y su conciliación. Con la cuenta real de la desarmaduría, revisar el intento existente en Mi negocio, confirmar monto y correo y no crear otro contrato si existe uno pendiente. Comprobar en el enlace si aparecen las opciones con cuenta y como invitado. Detenerse antes de confirmar un cargo salvo autorización de pago separada. Una prueba financiera posterior debe cotejar la acreditación individual, el retorno, la próxima fecha, el cupo y el webhook. La prueba tokenizada requiere además comprobar el SDK auténtico, los dispositivos, las tarjetas y el plan asociado.

## Evidencia y alcance por escenario

Los casos del servidor se ejecutan con PostgreSQL en memoria mediante PGlite. Los dobles HTTP devuelven datos sintéticos y no usan credenciales. Playwright intercepta la autenticación, el SDK, los enlaces y las API. Las ventanas de escritorio y móvil son de Chromium. Ninguna prueba de navegador confirma la interfaz real de Mercado Pago.

| Escenario | Resultado local y alcance |
|---|---|
| Crecimiento | El POST simulado envía $1.000 CLP, frecuencia mensual y estado pendiente. Se verifica el enlace recibido. |
| Profesional | El plan simulado de $1.100 exige ID y token. Se recupera la autorización sin otorgar cupo antes del pago. |
| Correo diferente y acceso sin cuenta | Se valida la captura del correo y el retorno simulado pendiente. La opción de invitado del proveedor no se ha observado en Trovio. |
| Cuenta y retorno | Se valida la consulta de estado al volver. La sesión de Mercado Pago solo está representada por un escenario de prueba. |
| Tarjeta inválida y reintento | Token de formato inválido rechazado localmente. Un rechazo explícito simulado permite otro token. No se verificó el código real de rechazo del emisor. |
| Manipulación del precio y consentimiento | La API rechaza precio distinto, monto agregado, datos crudos, correo inválido y falta de consentimiento antes del POST. |
| F01 · POST incierto | Timeout, búsqueda vacía, intento de cancelación y segundo clic mantienen un único POST. Cuando la referencia aparece, se recupera la suscripción. El intento antiguo de $200 no se reemplaza automáticamente. |
| F02 · Cancelación | La cancelación remota simulada no depende de la consulta de cobros. Conserva el período pagado. |
| F03 · Avisos tempranos | Un evento sin asociación se mantiene fallido para reintento. Se procesa después de aparecer la relación. |
| F04 · Paginación e historial | Una página parcial avanza por longitud real. Una página vacía con total positivo conserva la vigencia con evidencia anterior. |
| F05 · Equidad | Con 31 negocios y 30 fallos en la primera tanda, la segunda alcanza al negocio restante. |
| F06 · Rechazo frente a incertidumbre | Se libera solo un rechazo de token reconocido. Timeout, rechazo genérico y consulta inconclusa no habilitan otra alta. |
| F07 · Evidencia de pago | Autorizado sin captura, rechazado y datos individuales incompletos o contradictorios no aumentan el cupo. El pago aprobado por el monto correcto sí lo aumenta. |
| Firma y cola | Se simulan firma válida, firma falsa, ID alternativo, discrepancia cuerpo/URL, parámetros repetidos, segundos y milisegundos, ausencia de request ID, cuarentena sin ID firmado, firma antigua, reenvíos idénticos y nuevos, indisponibilidad de cola y caída temporal del proveedor. No se probó el simulador oficial. |
| Renovación y F09 | La segunda aprobación extiende la vigencia. Se distingue la fecha del cargo de una aprobación tardía. |
| F10 · Reembolsos | Parcial mantiene el período previamente acreditado y señala revisión. Reversión total o contracargo retira el período correspondiente. Una aprobación atrasada no revive un pago revertido. |
| F11 · Historial | La reversión de una suscripción anterior se registra sin reemplazar el contrato posterior. |
| F12 · Concurrencia | Un POST lento deja libre el bloqueo de inventario. Una conciliación atrasada no sobrescribe la cancelación confirmada. |
| F13 · Un solo uso | El formulario reinicia el consentimiento al reabrirse y descarta callbacks duplicados. El servidor impide reusar la huella entre intentos y negocios. No se garantiza el comportamiento del proveedor fuera de Trovio ni después de la retención local. |
| Vencimiento y cambio | Vencimiento simulado devuelve el cupo Gratis. El cambio de plan queda permitido a partir de ese momento. Las pruebas de sobrecupo conservan las piezas existentes. |
| Persistencia | Se lee el estado guardado en PGlite después de reintentos y cambios. Se comprueba que el token no figure en el registro del negocio. No se hizo una prueba de escritura en Neon. |

## Archivos

- `functions/src/automotive/billing.ts` y `service.ts` implementan las reglas, validación del proveedor, reserva, conciliación, períodos e historial.
- `functions/src/automotive/billing-webhook.ts`, `http.ts` y `outbox.ts` implementan firma, recepción, cuarentena y procesamiento diferido.
- `functions/src/index.ts` y `functions/scripts/lib/server-config.mjs` vinculan los selectores y el secreto condicional.
- `src/app/automotive/inventory.ts`, `seller-plans.ts` y `subscription-card.ts` implementan consentimiento, correo, estado, continuación, tokenización opcional y cancelación.
- `functions/tests/automotive-mvp.test.mjs`, `functions/tests/server-config.test.mjs` y `e2e/local-subscriptions.spec.ts` contienen las pruebas nuevas y actualizadas.

## Ejecución local final

| Comprobación | Resultado |
|---|---|
| npm --prefix functions test | 72 de 72, sin omisiones. Incluye escenarios de facturación y conservación de selectores sin secretos. |
| npm test -- --watch=false | 36 de 36 en cinco archivos de Angular. |
| npm run test:scripts | 17 de 17. Algunos casos de configuración se ejecutan también en Functions. |
| npm run build | Compilación correcta, 13 rutas prerenderizadas. |
| npm run test:ssr | 13 comprobaciones correctas. |
| Playwright con local-subscriptions.spec.ts y local-seller-plans.spec.ts | 14 de 14 en Chromium, siete por tamaño. En cada tamaño se comprobaron retorno de invitado pendiente, retorno con cuenta y aprobación simulada, formulario con token simulado, registro, reintento de directorio, navegación de ficha y precios con configuración no disponible. |
| Prettier y git diff --check | Sin errores. |

Se corrigieron dos problemas de fixtures durante el desarrollo. El vendedor simulado debe figurar activo y la clave pública de prueba debe diferir del token simulado. Una prueba explícita comprueba que una clave pública idéntica al token deshabilita el formulario. No se exponen secretos ni se guardan trazas reales de tarjetas.

**Pendientes de verificación externa**. Identidad del vendedor, habilitación específica de la aplicación, mínimos de Suscripciones, credenciales y planes del entorno de prueba, firma real y reintentos del simulador, invitado y usuario registrado en el proveedor, tarjetas y tokenización reales, validación del emisor, pagos y renovaciones efectivos, duración y capacidad del proceso programado en producción. Los casos sintéticos no demuestran estos puntos.

## Vencimiento de solicitudes sin autorización

Cada cinco minutos, `automotiveMaintenance` revisa hasta 30 contratos en orden de último intento. El resto del mantenimiento conserva su frecuencia de 15 minutos. La revisión puede tardar más de un ciclo si hay varias tandas o el proveedor falla.

Una reserva que nunca salió de Trovio puede cerrarse a los 30 minutos. Si el envío llegó a iniciarse, un error de red o una búsqueda sin resultados deja el intento en recuperación. El proceso nunca repite la creación del contrato.

Para un enlace pendiente, el plazo se cuenta desde la fecha más reciente entre la creación en Mercado Pago y el consentimiento local. Se verifica el contrato, se exige una búsqueda completa sin cobros y se vuelve a leer el contrato antes de cancelar. Una autorización, un método de pago o actividad de cobro detienen la expiración. Se registra el vencimiento cuando el proveedor confirma la cancelación.

El cierre del enlace y la confirmación de los cobros son independientes. Mientras exista incertidumbre, el contrato cancelado aparece en la revisión administrativa y se sigue consultando. Una búsqueda vacía por sí sola no permite volver a cobrar. Si se acredita un pago tardío, se conserva el período pagado. El botón de reintento requiere que el plan esté habilitado y no haya riesgo de duplicación.

### Reintento de un enlace cancelado sin cobros

Esta excepción cubre enlaces vencidos o cancelados anticipadamente sin autorización observada, períodos ni indicios de pago. La cancelación manual de un enlace pendiente inicia la verificación de inmediato. Si las comprobaciones son satisfactorias, se puede volver a contratar sin espera fija. Si falla una consulta, se conserva la cancelación en revisión.

Se exige cancelación confirmada, fecha de modificación correspondiente al cierre, métodos de pago nulos, resumen sin actividad, búsqueda completa de cobros sin resultados y búsqueda independiente de pagos por referencia externa sin resultados. Se vuelve a consultar el contrato y se repite la validación antes de permitir una nueva reserva. Un pago detectado, resultados incompletos o un fallo de red impiden la nueva contratación. En una cancelación anticipada se exige además un envío registrado y una fecha de creación que coincida con el consentimiento local con una tolerancia de un minuto. Si se observó autorización o pausa, se mantiene la conciliación habitual.

El comando `npm run deploy:local -- --mp-hosted` activa el pago alojado para las dos tarifas del piloto solo con el webhook ya desplegado y ambos secretos vinculados. Los despliegues posteriores conservan el modo configurado. El enlace requiere autorización en Mercado Pago y no concede cupo por sí solo.
