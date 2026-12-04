# RFC 0001 Trovio para desarmadurías y repuestos

Estado: implementado con el ajuste de alcance aprobado abajo. Fecha: 4 de diciembre de 2026.

Ajuste aprobado por el propietario durante la implementación: dejar como **TODO** el envío de correos transaccionales. Las solicitudes y respuestas se consultan en las bandejas de Trovio; administración comparte las invitaciones manualmente. Verificación y recuperación siguen funcionando con Firebase Auth. El resto de los flujos del MVP se implementa y verifica en esta entrega. Véase el [informe de validación](../qa/automotive-mvp-2026-12-04.md).

Trovio permitirá encontrar repuestos y solicitar precios a desarmadurías y tiendas de repuestos verificadas con operación en Santiago. El comprador podrá buscar, contactar y preparar una lista sin cuenta. Para enviar esa lista a varios negocios y recibir respuestas ordenadas necesitará una cuenta con correo verificado. El negocio podrá publicar un auto donante, cargar sus piezas rápidamente o agregar repuestos sueltos.

El valor inicial consiste en describir una necesidad una vez, consultar varios negocios y distinguir quién tiene cada pieza, cuánto cuesta y qué falta confirmar. El MVP incluye el recorrido completo de solicitud y respuesta. La compraventa se coordina directamente con el negocio; pagos, reservas, transporte y cercanía quedan fuera.

La funcionalidad de ferreterías y maestros se conservará en una rama histórica. El objetivo de `main` será exclusivamente el producto automotriz. Este RFC define el resultado implementado y su transición; las comprobaciones técnicas se documentan por separado del piloto con negocios reales.

## 1 Decisiones de producto

| Tema | Decisión para el MVP | Motivo |
| --- | --- | --- |
| Mercado | Desarmadurías y tiendas de repuestos con operación en Santiago | Concentrar oferta real y operación del piloto |
| Compradores | Personas, mecánicos y quienes compran repuestos para terceros usan la misma cuenta | Su necesidad inicial es encontrar y cotizar piezas |
| Acceso público | Buscar, ver piezas y autos, ver negocios, llamar y abrir WhatsApp sin iniciar sesión | Entregar valor desde la primera visita |
| Registro de compradores | Voluntario al explorar; requerido al enviar una solicitud dentro de Trovio | Poder entregar respuestas privadas y controlar abusos |
| Registro de vendedores | Solicitud pública, revisión manual e invitación vinculada al correo verificado | Comprobar quién representa al negocio antes de publicar |
| Carga de inventario | Crear desde un auto donante o agregar una pieza suelta | Servir tanto al patio de desarme como a la repuestera |
| Catálogo maestro | Tipos de piezas sugeridos; sin aprobación de una ficha maestra por publicación | Evitar que la carga dependa de Trovio |
| Precios | Precio informado en CLP o etiqueta explícita «A cotizar» | Publicar inventario útil aunque el vendedor aún no tenga un precio |
| Cotización | Una solicitud para un vehículo y hasta diez líneas, enviada a uno o hasta cinco negocios seleccionados | Resolver una necesidad completa con una interfaz acotada |
| Respuestas | Precio y disponibilidad por línea; se admiten respuestas parciales | Un negocio puede resolver solo parte de la necesidad |
| Contacto | Teléfono y WhatsApp comercial; bandeja estructurada para cotizaciones | Aprovechar el contacto habitual sin construir un chat |
| Ubicación | Comuna y datos de retiro informativos; cobertura administrada de Santiago | No pedir ubicación del comprador ni calcular distancias |
| Monetización | Piloto sin cobros, planes ni comisión automática | Validar publicación, respuesta y utilidad antes de cobrar |

Los límites de diez líneas y cinco destinatarios son valores iniciales de operación, configurables. No representan planes comerciales. El límite actual de cien repuestos «gratuitos» tampoco define el producto: se retirará ese mensaje y cualquier aumento de capacidad se resolverá con límites técnicos y paginación.

## 2 Problemas que debe resolver

Como desarmaduría, quiero registrar un auto una vez y marcar las piezas que realmente tengo, sin repetir marca, modelo y año en cada formulario. Quiero poder publicarlo antes de completar todas sus piezas, recibir una consulta útil y retirar rápidamente lo que ya vendí por otro canal.

Como tienda de repuestos, quiero publicar una pieza sin inventar un auto donante, indicar si es nueva, usada o reacondicionada y responder consultas con mi precio y disponibilidad actual.

Como comprador, quiero encontrar una pieza por su nombre, referencia o vehículo; distinguir una coincidencia de origen de una compatibilidad declarada; y consultar varias piezas sin repetir mi mensaje en cinco formularios. Quiero saber qué cubre cada negocio y contactar al que me sirve.

Como operador de Trovio, quiero incorporar negocios reales, comprobar su contacto, ver solicitudes sin respuesta y poder suspender publicaciones problemáticas desde una administración pequeña.

## 3 Alcance y límites del MVP

### Funcionalidad necesaria para lanzar

1. Búsqueda pública de piezas y autos donantes, fichas compartibles y perfiles de negocios verificados.
2. Lista de cotización sin sesión, con piezas del catálogo o descritas manualmente.
3. Registro, verificación de correo, ingreso, recuperación de contraseña y retorno al flujo pendiente.
4. Solicitud de incorporación de negocios, revisión administrativa, invitación y activación.
5. Alta y edición de autos donantes, carga rápida de varias piezas y alta de repuestos sueltos.
6. Mantención de precio, disponibilidad, fotografías y publicación desde el teléfono.
7. Envío de una solicitud a varios negocios y bandeja para responder por pieza.
8. Comparación de respuestas, contacto directo, cierre y cancelación de solicitudes.
9. Bandejas privadas y registro persistente de avisos. **TODO aprobado:** conectar el envío transaccional de correo; no bloquea esta entrega.
10. Administración de incorporaciones, suspensiones, reportes y solicitudes pendientes.

### Funcionalidad posterior al MVP

Quedan fuera geolocalización, permisos de ubicación, distancias, mapas, «cerca de ti», cálculo de rutas, optimización por traslados, pagos, carrito de compra, reservas de stock, despacho, seguimiento de pedidos, comisiones, suscripciones, reseñas, chat interno, notificaciones push, integración automática con WhatsApp Business, ERP, importación masiva de archivos, OCR, identificación por patente o VIN y compatibilidad automática por proveedores externos.

También quedan fuera venta del auto completo, remates, varios empleados por negocio, múltiples sucursales por cuenta, garaje de vehículos del comprador y solicitudes que mezclen varios vehículos. Un comprador puede crear solicitudes independientes para distintos autos.

El directorio y el contacto directo son parte del MVP, pero no bastan para considerarlo terminado: deben funcionar la solicitud con varias piezas y la respuesta de varios negocios.

## 4 Personas cuentas y permisos

Una persona tendrá una identidad de Firebase. La capacidad de comprar estará disponible para toda cuenta activa. Administrar un negocio agregará permisos sobre ese negocio; no obligará a usar otro correo ni a renunciar al flujo de comprador.

En el MVP habrá un responsable por negocio y un negocio por responsable. La asociación se obtendrá de `owner_id` en el servidor. Los permisos administrativos solo podrán asignarse desde una operación administrativa autorizada.

| Acción | Visitante | Cuenta compradora | Responsable verificado | Administración |
| --- | --- | --- | --- | --- |
| Buscar y consultar fichas públicas | Sí | Sí | Sí | Sí |
| Llamar o abrir WhatsApp comercial | Sí | Sí | Sí | Sí |
| Armar y editar una lista local | Sí | Sí | Sí | Sí |
| Enviar una solicitud y consultar sus respuestas | No | Solo las propias, con correo verificado | Las propias como comprador | Acceso de soporte registrado |
| Solicitar incorporación de un negocio | Sí | Sí | Ver estado de su negocio | Revisar y resolver |
| Publicar y mantener inventario | No | No | Solo su negocio activo | Soporte explícito y registrado |
| Ver y responder solicitudes recibidas | No | No | Solo las destinadas a su negocio | Soporte explícito y registrado |
| Aprobar o suspender un negocio | No | No | Puede pausar su publicación | Sí |

Las personas que buscan para un taller o para un tercero usarán la misma cuenta compradora. No se pedirá acreditación de «maestro», RUT, domicilio ni datos de la persona destinataria del repuesto.

### Creación de una cuenta compradora

1. El usuario entra a «Crear cuenta» o intenta enviar su solicitud.
2. Ingresa correo y contraseña; acepta los términos y privacidad vigentes. El nombre o alias de contacto se pide al enviar la primera solicitud.
3. Se envía la verificación del correo. La pantalla conserva su lista y permite corregir el correo o reenviar el mensaje con control de frecuencia.
4. Mientras verifica puede seguir buscando y contactando negocios públicamente. El servidor impide enviar solicitudes sin correo verificado.
5. Al volver se recuperan el vehículo, las piezas y los destinatarios. Se muestra la revisión final; verificar el correo no envía la solicitud automáticamente.

Si el correo ya tiene cuenta, se ofrece ingresar o recuperar la contraseña. Los mensajes de recuperación no revelan públicamente si una cuenta existe. El cierre de sesión elimina información privada de esa cuenta del dispositivo compartido; no debe dejar respuestas o contactos de compradores en cachés públicas.

No se exige una cuenta de WhatsApp para usar Trovio. El correo verificado y la bandeja permiten completar la cotización.

## 5 Incorporación y verificación de negocios

La entrada pública será «Publicar mi negocio». Abrirá una solicitud de incorporación, sin crear todavía una cuenta vendedora ni pedir contraseña. Si el negocio llega por teléfono o WhatsApp, el equipo registrará la misma solicitud y seguirá el mismo proceso.

### Solicitud y revisión

La solicitud pedirá nombre comercial, tipo de negocio (`desarmaduria` o `repuestera`), comuna de operación en Santiago, nombre del contacto, correo y teléfono comercial. Las marcas que atiende y un enlace a su presencia comercial serán opcionales. Se mostrará un comprobante de recepción con un plazo orientativo del piloto de dos días hábiles para el primer contacto.

Administración comprobará el contacto por un canal comercial, la existencia y ubicación del negocio y la autorización del responsable. Antes de aprobar registrará su identificación comercial o RUT de manera privada y la evidencia mínima de revisión. Esa información no se publicará en perfiles, búsquedas ni correos de cotización. No se pedirá subir documentos de identidad en el formulario público.

| Estado de la solicitud | Acción disponible | Resultado |
| --- | --- | --- |
| Recibida | Administración la toma | En revisión |
| En revisión | Pedir información, aprobar o rechazar con motivo | Información pendiente, aprobada o rechazada |
| Información pendiente | El equipo incorpora la respuesta y retoma la revisión | En revisión |
| Aprobada | Emitir una invitación | Negocio pendiente de activación |
| Rechazada | Informar motivo y canal para corregir antecedentes | Sin permisos ni publicaciones |

Las respuestas públicas serán genéricas para no exponer solicitudes anteriores de otro contacto. Administración podrá detectar duplicados por identificación comercial, correo y teléfono. Un segundo solicitante no podrá apropiarse de un negocio ya registrado; deberá resolverse con su responsable.

### Invitación y primer ingreso

1. Administración aprueba el negocio y emite una invitación de un solo uso, asociada al correo aprobado y con vencimiento de siete días.
2. El responsable ingresa o crea su cuenta. El correo verificado debe coincidir con el de la invitación; no se crea una segunda identidad si ya compra en Trovio.
3. Acepta las condiciones de publicación y declara que representa al negocio. Las nuevas condiciones automotrices tendrán su propia versión; una aceptación histórica de ferretería no las sustituye.
4. Confirma nombre público, tipo, comuna, teléfono comercial, WhatsApp si lo tiene y modalidad de retiro. Se registra la dirección comercial para verificación; puede publicar la dirección o indicar «Retiro coordinado en [comuna]» si opera mediante una bodega.
5. El servidor verifica invitación, correo, aceptación y contacto. El negocio queda activo y entra a «Agregar auto» o «Agregar pieza».

La verificación ocurre antes de invitar. Completar el primer ingreso activa el negocio sin una segunda revisión de cada publicación. Trovio podrá ayudar con la carga inicial usando una acción administrativa registrada, sin establecer contraseñas ni aceptar condiciones en nombre del responsable.

Una invitación vencida puede reemitirse y revoca la anterior. La aprobación por sí sola no publica un perfil incompleto. Los tokens se almacenan mediante hash y no aparecerán en registros ni analítica.

### Estado operativo del negocio

| Estado | Perfil e inventario públicos | Operación privada |
| --- | --- | --- |
| Pendiente de activación | Ocultos | Completar incorporación |
| Activo | Publicados según el estado de cada elemento | Cargar inventario y recibir o responder solicitudes |
| Pausado por su responsable | Ocultos; no recibe nuevas solicitudes | Editar borradores, consultar y responder solicitudes abiertas anteriores |
| Suspendido por administración | Ocultos; contacto retirado | Consulta limitada y canal de soporte; sin nuevas respuestas ni publicaciones |

Cambiar responsable, identificación comercial o domicilio de operación requiere revisión administrativa. Cambiar teléfono requiere comprobar el nuevo canal antes de hacerlo público; mientras tanto puede conservarse el contacto anterior verificado.

La insignia dirá «Negocio verificado por Trovio» y explicará que se revisaron el negocio y su contacto. No certificará el estado mecánico ni la compatibilidad de cada pieza.

## 6 Organización de autos y piezas

Un **auto donante** es un vehículo físico de un negocio del que pueden salir repuestos. Una **pieza** es una publicación concreta con condición, cantidad y disponibilidad propias. El auto donante no será el catálogo universal de modelos ni un anuncio de venta del auto completo.

Un tipo de pieza como «Alternador» servirá de sugerencia para acelerar y ordenar la carga. No reunirá automáticamente dos repuestos como si fueran intercambiables. Se distinguirán la marca del vehículo, la marca fabricante del repuesto y el código OEM o referencia.

| Datos | Necesarios | Opcionales o completables después |
| --- | --- | --- |
| Auto donante | Marca, modelo y año; código interno generado; estado de publicación | Motor, versión, transmisión, combustible, fotos y observaciones |
| Pieza desde un auto | Nombre o tipo, condición, disponibilidad, cantidad y precio o «A cotizar» | Código OEM, descripción, fotos, marca del repuesto y notas de aplicación |
| Pieza suelta | Los mismos datos de una pieza y su aplicación declarada o la opción «Aplicación por confirmar» | Uno o varios vehículos de aplicación y referencia OEM |
| Solicitud de cotización | Marca y modelo del auto, año o «No lo sé», una o más líneas y destinatarios | Motor, versión, transmisión, referencias, observaciones y fotos |

Estos mínimos se aplican al publicar o enviar. Los borradores podrán estar incompletos y señalarán qué falta. Una solicitud admitirá hasta tres fotografías en total, asociadas a sus líneas; una respuesta admitirá hasta tres fotos reales por línea ofrecida.

El código interno se genera sin intervención del vendedor y puede reemplazarse por su propio código. Patente y VIN no forman parte de los formularios del MVP.

### Reglas de compatibilidad

El origen y la aplicación se guardarán por separado. Una pieza extraída de un auto 2015 puede corresponder a otras versiones, pero esa relación debe declararla el vendedor. El sistema no ampliará automáticamente un año a una generación ni deducirá aplicación solo por el nombre o un código parecido.

Una aplicación declarada podrá incluir marca, modelo, año exacto o rango, motor, transmisión y observaciones. «No informado» no equivale a «Todas las versiones». Las referencias técnicas de eBay también distinguen año, marca, modelo y, cuando corresponde, motor y versión; se toma esa separación como referencia del diseño de datos, sin integrar su catálogo ni su API. [Compatibilidad de piezas en eBay](https://developer.ebay.com/api-docs/user-guides/static/trading-user-guide/manually-specify-compatibility.html).

La interfaz usará «Vehículo de origen», «Aplicación declarada por el negocio» o «Aplicación por confirmar». No mostrará una garantía automática de compatibilidad. Al cotizar, el negocio confirmará o dejará pendiente la aplicación para el auto concreto de la solicitud.

## 7 Flujos del vendedor

El panel tendrá cuatro entradas: «Inventario», «Cotizaciones recibidas», «Mi negocio» y «Ayuda». En inventario estarán siempre visibles «Agregar auto» y «Agregar pieza».

### Agregar un auto donante

1. El responsable elige «Agregar auto» desde el teléfono.
2. Selecciona o escribe marca y modelo con sugerencias; ingresa año. Motor, transmisión y versión se muestran como datos opcionales.
3. Puede tomar una foto real, agregar observaciones y corregir el código interno generado.
4. Guarda como borrador o publica el auto con «Piezas por consultar».
5. Continúa a «Agregar piezas a este auto», donde ya están cargados sus datos de origen.

La publicación de un auto sin piezas es útil: muestra que ese vehículo está en el negocio y permite preguntar por partes específicas. No crea stock de todas las piezas de una plantilla. Su ficha indicará cuántas piezas están publicadas y que las demás deben consultarse.

Si una marca o modelo no está en las sugerencias, se permite ingreso manual con normalización de espacios y mayúsculas, sin bloquear la carga por aprobación administrativa. El panel puede advertir sobre un posible duplicado del mismo auto dentro del negocio, pero dos autos de igual modelo y año podrán existir con códigos distintos.

### Cargar varias piezas desde un auto

1. Se muestran grupos simples: motor, transmisión, carrocería, iluminación, suspensión, frenos, interior, electrónica y otros.
2. El vendedor selecciona únicamente las piezas disponibles; puede escribir otra. Las opciones de lado y posición se piden cuando aplican. Izquierda y derecha se explican desde la posición del conductor.
3. Cada fila empieza con cantidad uno y condición «Usada», ambas editables y visibles. El vendedor confirma disponibilidad y elige precio o «A cotizar».
4. Puede añadir fotos y observaciones por fila. Los datos del auto se muestran como origen, sin presentarlos como compatibilidad confirmada.
5. Guarda el lote; las filas completas se publican y las incompletas quedan como borradores con el campo pendiente señalado. El resultado informa ambas cantidades.
6. Vuelve al listado y puede cambiar precio, cantidad o estado sin volver a abrir todo el auto.

La selección desde una plantilla no publicará por sí sola. Cada fila debe tener los mínimos confirmados. Se permitirá publicar varias unidades del mismo tipo si representan piezas físicas distintas, con código propio, sin fusionarlas por nombre.

La foto de una pieza es recomendable y se puede tomar durante la carga. Si falta, se mostrará «Sin foto de esta pieza». Una foto del auto se rotulará como tal; no se presentará como evidencia de la condición de la pieza. No se generarán fotos con IA para representar piezas usadas reales.

### Agregar una pieza suelta

1. Se elige «Agregar pieza», sin necesidad de crear un auto.
2. Se ingresa nombre o tipo, lado cuando corresponda, condición y cantidad.
3. Se indica precio o «A cotizar», disponibilidad y foto si se tiene.
4. Se declara aplicación mediante marca, modelo y año o rango; se pueden agregar otras aplicaciones conocidas. Si se desconoce, se marca «Aplicación por confirmar» y puede registrarse la referencia de la pieza.
5. Se publica o guarda como borrador. El negocio aparece como vendedor de esa pieza, sin un auto donante ficticio.

Esto cubre repuestos nuevos, usados, reacondicionados y para reparar. «Para reparar» debe mostrarse de manera visible; su descripción debe indicar el defecto conocido. Piezas con distinto estado o distinta procedencia se mantienen en publicaciones separadas.

### Mantener el inventario

| Acción | Comportamiento esperado |
| --- | --- |
| Buscar inventario | Por código interno, referencia, pieza, marca, modelo o auto |
| Cambiar precio o cantidad | Guardado rápido con confirmación y actualización pública |
| Marcar agotada o vendida | Cantidad cero y retiro inmediato de resultados disponibles |
| Pausar pieza | Ocultar sin perder sus datos ni las solicitudes anteriores |
| Republicar pieza | Confirmar cantidad y disponibilidad nuevamente |
| Archivar auto | Ocultar el auto; elegir explícitamente si se retiran también sus piezas |
| Retirar auto del patio | Mantener las piezas ya extraídas que sigan físicamente disponibles |
| Duplicar pieza | Copiar descripción y aplicación a un borrador nuevo; sin copiar foto ni cantidad como evidencia de otra unidad |
| Quitar publicación | Archivar; conservar las referencias necesarias para cotizaciones anteriores |

Una pieza usada será por defecto una unidad. Una referencia nueva con unidades equivalentes podrá tener stock mayor. «Disponible para desmontar» se diferenciará de «Lista para entregar» y requerirá un plazo declarado cuando se responda una cotización.

La fecha «Disponibilidad confirmada» cambiará cuando el responsable la confirme; editar una descripción no la renovará. Tras treinta días sin confirmación, una publicación disponible pasará a «Consultar disponibilidad» y dejará de contarse como stock confirmado. El panel permitirá confirmar varias piezas seleccionadas, sin publicar inventario no revisado.

### Guardado fotos y fallos

El editor conservará un borrador durante la operación y advertirá al salir con cambios pendientes. El guardado del auto no se bloqueará por una foto opcional fallida: se indicará qué imagen requiere reintento. Se permitirán hasta tres fotos por auto y por pieza, con miniaturas y compresión; se validarán formato, tamaño y contenido en servidor. Un formato de teléfono no admitido deberá producir una instrucción clara para convertir o elegir otra foto.

Un reintento no debe duplicar autos, piezas ni fotos. Dos sesiones que editen la misma publicación recibirán un conflicto de versión con opción de recargar; no se sobrescribirá silenciosamente la actualización anterior. Los borrados de imágenes serán posteriores al guardado de sus nuevas referencias y admitirán reintentos de limpieza.

## 8 Descubrimiento búsqueda y contacto

### Inicio y búsqueda pública

La portada ofrecerá «Buscar repuesto» y «Cotizar varias piezas», con la indicación «Negocios de Santiago». «Publicar mi negocio» será una entrada secundaria. No se solicitará ubicación ni cuenta para empezar.

La búsqueda aceptará nombre de pieza, sinónimos iniciales como «foco/farol», marca, modelo, año y código OEM o referencia. Tendrá filtros por vehículo, sistema o tipo de pieza, condición, disponibilidad y negocio. La marca y el modelo se podrán ingresar con sugerencias; quitar un filtro será siempre visible.

Se normalizarán acentos, espacios y formato de códigos. Las referencias OEM con coincidencia exacta tendrán mayor relevancia que coincidencias de texto. No se prometerá reconocer automáticamente cualquier error ortográfico o interpretar fotos.

| Resultado | Información visible |
| --- | --- |
| Pieza publicada | Nombre, foto o ausencia de foto, condición, origen o aplicación declarada, precio o «A cotizar», disponibilidad, negocio y comuna |
| Auto donante | Marca, modelo, año, foto si existe, negocio, piezas publicadas y «Consultar otras piezas» |
| Negocio | Nombre, tipo, verificación, comuna, marcas atendidas y contacto comercial |

La vista principal mostrará piezas. Los autos de origen coincidente tendrán una sección separada para consultar piezas aún no publicadas. No se mezclarán autos con precios de piezas en una misma comparación.

Si se aplica un año, las coincidencias de aplicación declarada y las de auto de origen se identificarán por separado. Un año desconocido no se tratará como una coincidencia exacta. Se podrá ampliar la búsqueda de forma explícita para ver piezas cuya aplicación requiere confirmación.

El orden por defecto será relevancia, con un desempate estable por confirmación de disponibilidad e identificador. La ordenación por precio solo aplicará a importes numéricos dentro de los resultados pertinentes; «A cotizar» irá después y nunca se considerará cero. Habrá paginación y se conservarán filtros al regresar desde una ficha.

### Ficha de una pieza

Tendrá URL propia compartible, fotos, nombre, referencia, condición, defectos informados, disponibilidad y fecha de confirmación, precio si existe, datos de origen y aplicación, y perfil del negocio. Sus acciones serán «Consultar por WhatsApp», «Llamar» y «Agregar a mi cotización».

Si la pieza ya se agotó, la ficha informará su estado y ofrecerá buscar alternativas o describirla en una solicitud. No seguirá ofreciendo su precio como una disponibilidad vigente. Una publicación retirada por moderación no mostrará sus datos de contacto.

### Ficha de un auto donante

Mostrará datos del auto, fotos reales si existen, negocio y lista de piezas efectivamente publicadas. Permitirá seleccionar varias de esas piezas o escribir las que se quieren consultar. El botón «Preguntar por piezas de este auto» preparará una solicitud dirigida a ese negocio; el comprador podrá añadir otros destinatarios antes de enviarla.

### Perfil de un negocio y directorio

El directorio listará exclusivamente negocios activos del ámbito del piloto. El perfil incluirá tipo, comuna, contacto verificado, dirección pública o retiro coordinado, horario si se conoce, marcas atendidas, piezas y autos publicados. También permitirá «Cotizar con este negocio» sin seleccionar una publicación.

La comuna orienta la coordinación del retiro. El MVP no ordena por distancia, no muestra kilómetros ni filtra por cercanía. La cobertura se define mediante una lista administrativa de comunas del piloto en Santiago; no se confunde con toda la Región Metropolitana ni depende de la ubicación del visitante.

### Contacto directo sin sesión

WhatsApp abrirá el número comercial con un mensaje editable que incluya nombre de la pieza, vehículo declarado, referencia pública y enlace de la ficha. Desde una lista se ofrecerá un mensaje por negocio con las piezas elegidas; el usuario decide cuándo enviarlo.

Se usará un enlace de conversación con texto preparado, capacidad documentada por WhatsApp. Abrir el enlace no acredita que el mensaje se haya enviado o leído. [Enlaces de conversación de WhatsApp](https://faq.whatsapp.com/5913398998672934/).

Si el local no tiene WhatsApp, se mostrará teléfono y la solicitud de cotización dentro de Trovio. Si el dispositivo no puede abrir el enlace, se ofrecerá copiar el número y el texto. No se enviarán mensajes automáticamente ni se expondrá el teléfono personal del responsable como contacto comercial sin su configuración explícita.

## 9 Cotizar una o varias piezas

### Preparar la lista sin cuenta

La lista tendrá un vehículo de referencia y entre una y diez líneas. Cada línea contendrá nombre o descripción, cantidad y, cuando aplique, lado o posición. Código OEM, fotografía y observaciones serán opcionales. Motor, versión y transmisión del auto podrán quedar como «No lo sé».

Las líneas podrán proceder de fichas, de un auto donante o de texto libre. No encontrar una publicación no impedirá solicitar la pieza. Una pieza del catálogo se guardará como referencia preferida, sin limitar la solicitud a que ese negocio tenga exactamente esa publicación.

La lista se conservará durante siete días en ese navegador, sin pedir datos de contacto. Se indicará que no se sincroniza entre dispositivos. Si el almacenamiento local está bloqueado, se conservará durante la sesión y se advertirá antes de salir. No se trasladarán automáticamente listas históricas de materiales.

### Elegir destinatarios

1. Se proponen negocios activos de Santiago que declaren atender la marca o el tipo de pieza. La sugerencia puede usar autos e inventario publicado, sin exigir que la pieza ya esté en catálogo.
2. El comprador elige explícitamente de uno a cinco negocios. Ninguno recibe la solicitud hasta el envío final.
3. Si empezó desde un negocio, este aparece preseleccionado y puede consultar solo a ese destinatario o agregar otros.
4. Si no hay coincidencias de especialidad, se ofrecen otros negocios activos con la indicación de que deben confirmar si atienden ese vehículo.
5. Si no hay negocios habilitados, no se simula un envío: se conserva la lista y se explica que aún no hay destinatarios para esa consulta.

No habrá un muro público de solicitudes ni envíos masivos a todos los vendedores. Antes de confirmar se mostrará «Estas piezas se consultarán a estos N negocios».

### Revisar y enviar

1. El comprador crea cuenta o ingresa si aún no lo hizo y verifica su correo.
2. Revisa vehículo, piezas y destinatarios. Ingresa nombre o alias y, si quiere, WhatsApp de contacto.
3. La pantalla informa que los negocios elegidos recibirán el nombre y correo verificado; el WhatsApp solo se compartirá si lo agrega y autoriza compartirlo para esa solicitud. No se publicarán estos datos.
4. El servidor valida cuenta, correo, límites, datos de las líneas y estado actual de cada destinatario. Si un negocio dejó de estar activo, se pide corregir la selección antes de enviar.
5. Una transacción crea una solicitud y sus entregas por negocio; cada reintento con la misma clave devuelve el mismo resultado.
6. Se muestra el código de referencia y «Solicitud registrada para N negocios». La bandeja es la fuente de verdad; el envío por correo permanece como TODO y no se presenta como entregado.

El valor inicial será un máximo de cinco solicitudes nuevas por cuenta en veinticuatro horas, ajustable para el piloto. Habrá controles adicionales por origen para el formulario público de negocios y los archivos adjuntos. Un límite superado conservará el borrador e indicará cuándo se puede reintentar.

El envío no reserva stock ni congela el precio publicado. No se debitarán unidades ni se creará un pedido.

### Responder desde el negocio

El vendedor encuentra la solicitud en «Cotizaciones recibidas». El aviso por correo queda como TODO aprobado. Ve el vehículo, todas las líneas, las fotografías y los datos que el comprador aceptó compartir. No ve los otros destinatarios ni las respuestas de la competencia.

Para cada línea podrá indicar:

| Respuesta por línea | Datos requeridos | Presentación al comprador |
| --- | --- | --- |
| Disponible | Cantidad ofrecida, precio unitario final en CLP, condición, estado de aplicación y plazo de entrega o desmontaje | Oferta concreta, con fecha de validez |
| No disponible | Sin precio; observación opcional | Falta esta pieza en ese negocio |
| Necesito más datos | Qué dato falta o qué referencia se necesita | Pendiente de aclaración; sin total confirmado |

En una respuesta disponible, la aplicación al vehículo se marcará «Confirmada por el negocio» o «Requiere confirmación». La segunda se mostrará como alternativa condicionada y no contará como una solución confirmada de la línea. Si se ofrecen menos unidades de las solicitadas, se indicará cobertura parcial.

El vendedor podrá responder con una pieza del inventario o describir una que aún no tiene publicada. Responder no lo obliga a crear primero una publicación; tampoco crea stock nuevo automáticamente. Para piezas usadas podrá adjuntar una foto real de la unidad ofrecida, especialmente si difiere de la publicación consultada.

La respuesta incluirá observaciones, modalidad de retiro, plazo y condiciones comerciales informadas por el negocio. Su vigencia predeterminada será de cuarenta y ocho horas, ajustable por el vendedor. Las líneas sin resolver quedarán visibles; no se completarán con precios cero.

La aclaración se coordinará por el contacto compartido o el contacto público del negocio. El MVP no tendrá conversación interna de ida y vuelta. Si cambian sustancialmente el auto o las piezas, el comprador podrá duplicar y corregir la solicitud; la anterior se conserva y puede cancelarla explícitamente.

Antes de enviar, el vendedor verá un resumen. Puede guardar un borrador privado y enviar una respuesta completa o parcial. Cada negocio tendrá una respuesta vigente por solicitud y un historial de revisiones. Una revisión aparecerá en la bandeja del comprador y conservará la versión anterior; el aviso por correo queda como TODO.

### Comparar las respuestas

La pantalla de la solicitud será una matriz de piezas por negocio. Mostrará precio unitario, cantidad cubierta, condición, aplicación, plazo, vigencia y estado de cada línea. Se podrá comparar aunque algunos negocios aún no respondan.

Se distinguirán «Total por las piezas respondidas» y «Cubre todas las piezas y cantidades». Un subtotal de dos piezas no competirá como si fuera el precio de una lista de cinco. Una oferta vencida, sin precio o con aplicación por confirmar no participará en un total confirmado.

El precio incluirá los cargos informados para la pieza y se indicará si existe costo de desmontaje. Cargos inevitables pendientes dejarán el total como «Por confirmar». El retiro o despacho acordado fuera de Trovio se mostrará aparte cuando se conozca; no se calculará.

El MVP no calculará «compra óptima» ni un ahorro combinado entre piezas de distinta condición o aplicación. Permitirá ver la cobertura de cada negocio y contactar a uno o a varios. Elegir una respuesta para contactar no la acepta como pedido ni confirma una venta.

Por ejemplo, para una solicitud de farol izquierdo, radiador y capó, un negocio que cotiza solo el farol y el radiador aparecerá como «2 de 3 piezas». Otro que ofrece las tres, con cantidad y aplicación confirmadas, podrá mostrar cobertura completa. El subtotal menor del primero no se rotulará como la mejor cotización completa.

### Estados y cierre

| Entidad | Estados | Reglas |
| --- | --- | --- |
| Lista local | Borrador | Editable hasta enviar; no es una solicitud recibida por negocios |
| Solicitud | Abierta, cerrada, cancelada, vencida | Nace abierta; vence a los siete días si sigue abierta; solo su comprador puede cerrar o cancelar |
| Entrega a un negocio | Pendiente, respondida, sin disponibilidad | Una respuesta por líneas determina si cubre todo, una parte o requiere datos |
| Oferta o revisión | Vigente, vencida, sustituida, retirada | Su vencimiento es independiente del de la solicitud |

«Encontré las piezas» cierra la solicitud y puede registrar voluntariamente el negocio contactado. No cuenta como venta comprobada. «Ya no las necesito» la cancela. Ambos estados detienen nuevos avisos y respuestas; los negocios ven que la consulta terminó. Una solicitud vencida podrá copiarse y enviarse de nuevo con precios y destinatarios revisados.

Después del envío, las necesidades y los destinatarios de esa solicitud quedan fijos. Los cambios se hacen en una nueva solicitud para que todos respondan al mismo contenido. Los precios, condiciones y textos de cada respuesta se conservan como una versión; editar el catálogo no modifica una respuesta ya enviada.

Si un vendedor pausa su negocio, el comprador conserva las respuestas y puede consultar su estado. Si es suspendido, sus ofertas se marcan retiradas y se oculta el contacto mientras se revisa el caso. Las demás respuestas de la misma solicitud siguen funcionando.

## 10 Pantallas y navegación

| Ámbito | Pantallas mínimas | Acciones principales |
| --- | --- | --- |
| Público | Inicio y buscador, detalle de pieza, detalle de auto, directorio y perfil de negocio | Buscar, agregar a lista, cotizar, llamar, WhatsApp |
| Comprador | Mi lista, revisión de envío, mis solicitudes y comparación de respuestas | Editar borrador, enviar, consultar, copiar, cerrar o cancelar |
| Acceso | Registro, ingreso, verificar correo y recuperar contraseña | Recuperar el contexto pendiente |
| Vendedor | Solicitar incorporación, invitación, inventario, editor de auto, editor de pieza, solicitudes recibidas, respuesta y perfil | Publicar, mantener disponibilidad y cotizar |
| Administración | Incorporaciones, detalle y verificación de negocio, negocios, solicitudes y reportes | Aprobar, pedir datos, invitar, suspender y dar soporte |
| Cuenta y soporte | Perfil mínimo, privacidad y datos, ayuda, términos y contacto | Mantener acceso y resolver incidentes |

Las rutas finales serán claras para el usuario: `/buscar`, `/piezas/:id/:slug`, `/autos/:id/:slug`, `/negocios/:id/:slug`, `/mi-lista`, `/mis-solicitudes/:id`, `/publicar-mi-negocio` y `/mi-negocio`. El identificador mantendrá el enlace aunque cambie el nombre. Las rutas privadas no se indexarán.

En móvil se priorizará una columna, captura directa de fotos, campos numéricos adecuados, etiquetas visibles, errores junto al campo y botones de guardado accesibles. El flujo principal debe poder completarse sin una tabla horizontal de edición.

## 11 Operación y notificaciones

Administración atenderá nuevas incorporaciones y consultas de soporte. Al iniciar el piloto acordará con cada negocio que revise su bandeja diariamente y mantenga actualizado el inventario. La pantalla administrativa destacará solicitudes abiertas sin ninguna respuesta transcurridas veinticuatro horas.

**TODO aprobado: envío transaccional de correos.** Se conserva una cola persistente con eventos, deduplicación y estados de entrega; el mantenimiento no intenta enviar sin un transporte configurado. Administración muestra esta limitación y permite copiar invitaciones de un uso. No se promete un aviso por correo al registrar o responder una solicitud: comprador y negocio revisan sus bandejas.

Firebase Auth mantiene los mensajes de verificación y recuperación. Este canal no envía cotizaciones ni invitaciones de negocio. No se incorpora Resend ni SMTP en esta entrega.

Al retomar el TODO se conectará un transporte transaccional para invitación y resultado de incorporación, nueva solicitud, respuesta o revisión y suspensión que afecte consultas abiertas, con un máximo de un recordatorio por solicitud pendiente a las veinticuatro horas. Los mensajes contendrán un resumen y un enlace protegido, sin fotos privadas ni contactos del comprador. Los reintentos no duplicarán solicitudes ni avisos; fallar al enviar nunca revertirá una operación registrada. El contrato del transporte y los reintentos se verifican con un transporte de prueba, sin afirmar entrega real.

Si un negocio indica que su cotización o contacto es incorrecto, podrá corregir su respuesta con una revisión. Un comprador podrá reportar una publicación o negocio desde la ficha; el reporte llegará a administración. No se construirán un sistema de reseñas ni un arbitraje de compraventa para este MVP.

## 12 Base técnica y cambios necesarios

### Estado del código de partida

La base revisada es `fc967c1481ee7214c55c6f13dff2bf684219bd57`. Ese commit vuelve a introducir inventario automotriz básico después de una retirada anterior. La documentación histórica de retirada explica el pasado; no representa por sí sola el estado actual.

| Capacidad actual | Evolución requerida |
| --- | --- |
| Portada y `/repuestos` muestran un catálogo automotriz | Añadir fichas, búsqueda por aplicación, autos públicos y lista para cotizar |
| `auto_donors` y `auto_parts` contienen autos y piezas | Permitir piezas sin auto donante, precio opcional explícito, aplicación, estados y fotografías múltiples |
| Las piezas se editan reemplazando el conjunto de un auto | Incorporar guardado por pieza y lote con versiones; evitar quitar piezas por omisión accidental |
| Búsqueda por texto, sistema y año del auto de origen | Diferenciar aplicación y origen; devolver identificadores públicos y filtros pertinentes |
| Precio positivo obligatorio y publicación por stock | Añadir «A cotizar», disponibilidad por confirmar y plazo de desmontaje |
| El rol técnico del vendedor sigue llamándose `ferreteria` | Migrar a cuenta compradora y autorización por negocio; eliminar ese acoplamiento del nuevo flujo |
| Rutas y módulos de maestros y ferreterías siguen presentes | Retirarlos de `main` al completar el cambio, conservándolos en la rama histórica |
| Teléfono público y fotos por pieza | Añadir WhatsApp comercial opcional, fotos de autos y fichas de negocio |
| Cotizaciones antiguas de materiales y motor de ahorro | Implementar solicitudes y respuestas automotrices con semántica propia |
| Firebase Auth, API en Functions, PostgreSQL en Neon e imágenes en R2 | Reutilizar estos servicios, sin cambiar de plataforma para el MVP |

La tabla anterior describe exclusivamente el punto de partida. Referencias de la implementación: [dominio](../../functions/src/automotive/domain.ts), [API](../../functions/src/automotive/http.ts), [servicios](../../functions/src/automotive/service.ts), [migración 027](../../sql/findi/027-automotive-mvp.sql), [migración 028](../../sql/findi/028-automotive-delivery-integrity.sql), [rutas del frontend](../../src/app/app.routes.ts) y [base PostgreSQL en Neon](../base-de-datos/neon.md).

### Modelo mínimo de datos

Se mantendrán la identidad existente, `users` y los negocios en `stores`, con migraciones adicionales para sus permisos y estados. No se creará una segunda plataforma de autenticación. Los nombres siguientes describen las entidades propuestas; sus tablas definitivas respetan el esquema y el registro de migraciones actuales mediante las migraciones 027 y 028.

| Entidad | Contenido y relaciones principales |
| --- | --- |
| Solicitud de incorporación | Contacto privado, tipo de negocio, revisión, resolución y responsable administrativo |
| Invitación | Negocio aprobado, correo autorizado, hash del token, vencimiento y aceptación |
| Negocio | Propietario, tipo automotriz, verificación, estado, cobertura, contacto comercial y datos públicos de retiro |
| Auto donante | Negocio, marca, modelo, año, detalles opcionales, código y estado |
| Pieza | Negocio, auto de origen opcional, tipo y posición, referencia, condición, cantidad, disponibilidad, modo de precio y confirmación |
| Aplicación de pieza | Pieza, marca, modelo, año o rango, motor y transmisión si se conocen, observaciones y declarante |
| Medio | Auto, pieza o solicitud propietaria, orden, almacenamiento y ámbito público o privado |
| Solicitud de cotización | Comprador, vehículo como snapshot, contacto compartido, estado, vencimiento y clave de idempotencia |
| Línea solicitada | Solicitud, descripción y cantidad; referencia opcional a pieza pública y snapshot del contexto |
| Destinatario | Solicitud, negocio, estado de respuesta y fechas; único por solicitud y negocio |
| Respuesta y revisión | Destinatario, versión, vigencia, líneas ofrecidas, precios, condiciones, aplicación y referencias opcionales de inventario |
| Aviso pendiente | Evento, destinatario, estado, intentos y clave única de deduplicación |
| Evento administrativo | Actor, acción, recurso, fecha y motivo sin copiar secretos ni documentos completos |

Los importes en CLP serán enteros positivos cuando exista un precio; «A cotizar» se representará mediante un modo de precio y valor nulo. La cantidad será un entero positivo para una oferta disponible; una pieza agotada tendrá cero. Las respuestas conservarán snapshots para que los cambios de catálogo no alteren lo que el negocio contestó.

La relación entre pieza, auto y negocio se validará en la base y en la API. Una pieza solo podrá vincularse a un auto del mismo negocio. Las tablas de solicitudes y respuestas tendrán controles de propiedad y unicidad; no se reutilizarán las cotizaciones de materiales como si fueran solicitudes de repuestos.

### Contratos y límites de la API

La API tendrá cuatro grupos: lectura pública del catálogo; operaciones del comprador sobre sus solicitudes; operaciones del propietario sobre su inventario y destinatarios; y administración. El nombre de una ruta, un rol enviado por el cliente o un identificador difícil de adivinar no otorgarán permisos.

La creación de una solicitud y sus destinatarios será atómica. El backend obtendrá identidad y correo de la sesión, recalculará importes y comprobará versiones y estados al guardar o responder. Cada respuesta solo podrá referirse a líneas de su solicitud. Toda escritura de inventario comprobará propiedad y versión aunque la haga un administrador en soporte.

Los archivos de solicitudes serán privados y solo los leerán su comprador, los negocios elegidos y administración autorizada. Las fotos públicas del inventario usarán miniaturas en R2; se retirarán metadatos de ubicación de las imágenes. No se expondrán documentos de verificación, rutas de almacenamiento privadas, direcciones personales ni tokens.

Se adaptarán las funciones existentes de exportación y eliminación de datos para incluir solicitudes, respuestas, adjuntos e incorporaciones. Los borradores locales vencerán a los siete días. El almacenamiento temporal de archivos no guardados se limpiará a las veinticuatro horas; las solicitudes cerradas y sus adjuntos se conservarán noventa días como política inicial de producto, coherente con la eliminación y los documentos de privacidad. La matriz vigente de retención se actualizará antes del lanzamiento.

## 13 Ramas transición y datos anteriores

### Rama histórica y destino de main

La rama `legacy/ferreterias-maestros-2026-12-04` conservará `75293d901baf693d7c2c59a9ce30c6450b8ef2f8`, último `main` anterior al retorno del catálogo automotriz. Mantiene las funciones de maestros, ferreterías, materiales, presupuestos, herramientas profesionales y optimización de compras de esa versión.

El commit automotriz de partida seguirá en el historial de `main`. Los cambios se harán mediante commits normales, sin reescribir el historial ni fusionar de vuelta toda la rama histórica. Se podrán recuperar utilidades concretas si corresponden al nuevo producto.

| Permanecerá en main | Se retirará de main al terminar la transición |
| --- | --- |
| Identidad, sesión, recuperación de contraseña y permisos actualizados | Registro y panel especializado de maestro |
| Infraestructura de API, PostgreSQL, imágenes y despliegue | Directorio, panel, catálogo y altas de ferreterías |
| Privacidad, derechos de imágenes, contacto y administración adaptados | Catálogo de construcción, importadores y semillas de materiales |
| Autos, piezas, negocios automotrices y cotizaciones de este RFC | Proyectos de obra, presupuestos, calculadoras y herramientas profesionales |
| Utilidades generales probadas y pertinentes | Optimizador de compras, ahorro y distancias del flujo anterior |

El criterio de cierre exige retirar rutas, menús, componentes, servicios, jobs y contratos de API de ese dominio, junto con su código específico. No bastará con ocultarlos en la portada. La documentación y los artefactos históricos se conservan en la rama histórica y en los commits anteriores a la limpieza; main mantiene solo la documentación vigente y las migraciones ya aplicadas, sin modificarlas.

### Conservación de información y corte funcional

Una rama de Git conserva código; no conserva por sí sola cuentas, datos o imágenes. Antes del corte se hará un inventario de usuarios, negocios, cotizaciones, contratos, catálogo e imágenes y se obtendrá un respaldo verificable de los datos anteriores.

El MVP automotriz utilizará sus tablas y rutas; el dominio de construcción dejará de ser accesible desde sus APIs públicas y privadas y quedará archivado sin nuevas escrituras del producto. No se borrará ni se transformará en repuestos el catálogo de materiales. Tampoco se convertirán reseñas, acuerdos o precios de ferreterías en datos de negocios automotrices.

Los UID de Firebase se conservarán. Las cuentas históricas activas podrán entrar con su identidad, aceptar las condiciones del nuevo producto y usar las funciones de comprador. Se mantendrán los bloqueos y restricciones de cuenta existentes. Ninguna ferretería se convertirá automáticamente en negocio verificado; una que venda repuestos deberá pasar la incorporación. Los permisos históricos de vendedor no habilitarán inventario automotriz.

Los negocios automotrices que ya existan en la base deberán conciliarse con su responsable y completar la verificación y condiciones del nuevo MVP. Sus publicaciones e imágenes no se borrarán para volver a crearlas. Mientras no cumplan los requisitos de activación, estarán ocultas.

Los datos históricos privados conservarán una vía de exportación y solicitud de acceso mediante soporte, sin mantener el panel funcional de maestros en `main`. La rama histórica no apuntará a producción ni se desplegará automáticamente. Cualquier ejecución de esa versión usará un entorno y respaldo aislados.

### Rutas antiguas SEO y cachés

Las URLs de construcción retiradas tendrán respuesta de retirada o una página explicativa; no redirigirán masivamente a repuestos sin equivalencia. Los enlaces de cuenta podrán dirigir a la cuenta nueva y a soporte. Las nuevas fichas automotrices tendrán URLs canónicas, metadatos y sitemap propios, basados en inventario real publicado.

Se actualizarán el router Angular, los rewrites y el orden de rutas de Functions, el prerenderizado, el sitemap, los datos estructurados y las respuestas 410 históricas que afecten a los nuevos autos. Las rutas privadas y listas locales llevarán `noindex`.

El catálogo público y el almacenamiento local usarán una versión automotriz nueva. Los cachés de ferretería y los borradores de materiales no se interpretarán como piezas. Se preservarán la persistencia de Auth y los datos privados que deban exportarse; no se hará una limpieza indiscriminada del navegador.

### Migraciones despliegue y reversión

Las migraciones SQL se agregarán después del último número existente al implementar, con su registro y hashes; no se editarán `023`, `025` ni `026` para aparentar otro historial. El esquema `findi` y los identificadores técnicos de Firebase pueden conservar su nombre sin mostrarse en el producto.

Se preparará una migración compatible con los datos actuales y se validará primero en un entorno aislado. La configuración desplegada de conexiones, almacenamiento y secretos se conservará mediante las utilidades de configuración del repositorio. El despliegue de la aplicación deberá corresponder a un esquema comprobado.

La reversión usará un respaldo y una versión compatibles, con conciliación de las nuevas solicitudes y respuestas si ya hubo actividad. Cambiar de rama de código o volver a una base anterior no deberá descartar silenciosamente esas operaciones.

## 14 Entregas de implementación

| Entrega | Resultado verificable |
| --- | --- |
| 0 Documentación y preservación | RFC incorporado y rama histórica publicada; sin modificar la aplicación ni ejecutar migraciones |
| 1 Cuentas e incorporación | Registro comprador, correo verificado, solicitud de negocio, revisión, invitación y activación con permisos por propietario |
| 2 Inventario y descubrimiento | Autos públicos, piezas sueltas, carga rápida, fotos, disponibilidad, fichas y búsqueda sin sesión |
| 3 Cotizaciones completas | Borrador local, destinatarios, envío, respuestas parciales, comparación, avisos y cierre |
| 4 Corte de dominio y piloto | `main` sin funcionalidad de construcción, datos anteriores archivados, rutas y cachés actualizados, flujos verificados y piloto operativo |

Estas entregas ordenan la implementación. El lanzamiento del MVP requiere completarlas; publicar únicamente el catálogo de la entrega 2 no cubre el alcance de este RFC. El proveedor de correo transaccional queda como TODO aprobado. La incorporación de los primeros negocios reales se realiza con el flujo administrativo del piloto, sin datos de demostración ni búsqueda geográfica.

## 15 Criterios de aceptación

| Caso | Resultado que se debe comprobar |
| --- | --- |
| Visitante busca una pieza | Obtiene resultados, abre ficha y contacta al negocio sin cuenta ni ubicación |
| No existe la pieza en catálogo | Puede describirla, seleccionar negocios y preparar una solicitud |
| Lista con varias piezas | Conserva cantidades, lados, contexto del vehículo y líneas manuales al crear cuenta y verificar correo |
| Correo sin verificar | Puede explorar; el backend rechaza el envío y conserva el contexto |
| Negocio se incorpora | La solicitud no otorga permisos; solo la revisión, invitación válida y activación habilitan publicación |
| Invitación repetida o de otro correo | No vincula el negocio ni modifica al propietario |
| Responsable ya comprador | Conserva su identidad y sus solicitudes; accede además a su negocio |
| Alta de auto sin inventario completo | Publica el auto con piezas por consultar sin generar existencias ficticias |
| Lote con cinco piezas completas y una incompleta | Publica cinco, conserva la otra como borrador y comunica el resultado |
| Repuestera publica una pieza nueva | Puede hacerlo sin auto donante y con varias unidades equivalentes |
| Precio pendiente | «A cotizar» es visible; no aparece como cero ni entra en un total |
| Año coincide solo con el donante | El resultado muestra origen coincidente; no afirma compatibilidad confirmada |
| Pieza agotada o confirmación antigua | No figura como stock confirmado; la ficha conserva un estado claro |
| Una solicitud para tres negocios | Existe una sola necesidad con tres destinatarios; cada negocio solo ve su entrega y respuesta |
| Respuestas parciales | La comparación muestra faltantes y no presenta el subtotal como cobertura completa |
| Oferta condicionada o vencida | Se distingue de una respuesta vigente y no cuenta en un total confirmado |
| Envío o guardado repetido por fallo de red | No duplica solicitudes, destinatarios, autos o piezas |
| Dos sesiones editan el mismo inventario | Se detecta conflicto de versión y no se pierden cambios silenciosamente |
| Correo transaccional — TODO aprobado | La bandeja mantiene la solicitud; la cola conserva el aviso sin marcarlo enviado. El contrato de reintentos se prueba con transporte simulado, pendiente de integración real |
| Cuenta intenta leer o editar otro recurso | La API rechaza acceso a inventario, solicitudes, respuestas, contactos y adjuntos ajenos |
| Negocio suspendido | Desaparece del catálogo y de destinatarios; sus respuestas se retiran sin afectar las de otros negocios |
| Solicitud cerrada o cancelada | No admite nuevas respuestas y detiene recordatorios |
| Cierre de sesión en dispositivo compartido | Las respuestas y datos privados de la cuenta dejan de estar accesibles |
| Dominio anterior | No hay flujo funcional de maestro o ferretería en `main`; la rama histórica permite recuperar el código |

La validación combinará pruebas de dominio y permisos, integración API con PostgreSQL aislado, construcción de producción y recorridos de extremo a extremo en móvil para comprador, vendedor y administración. Los casos de reintentos, snapshots, acceso entre propietarios y comparación parcial requieren pruebas específicas.

Los datos ficticios y cuentas de QA se crearán únicamente en fixtures o entornos aislados. Las comprobaciones de producción serán lecturas y solicitudes rechazadas sin efectos, además de la operación voluntaria de negocios reales. Se actualizarán los contratos de rutas y las pruebas SSR para el nuevo dominio y se ejecutará el preflight vigente antes del despliegue funcional.

## 16 Piloto y medición de valor

El piloto buscará entre tres y cinco negocios reales con un responsable disponible para responder. Su incorporación asistida debe dejar autos y piezas reales consultables, concentrados en las marcas y modelos que esos negocios atienden. La cantidad de publicaciones será una medida de cobertura, no una excusa para llenar resultados de prueba.

Durante las primeras cuatro semanas se medirán solicitudes registradas, negocios que responden, líneas cubiertas, tiempo hasta la primera respuesta útil y contactos posteriores. «Respuesta útil» significa al menos una línea con cantidad ofrecida, precio y aplicación confirmada por el negocio; su cobertura parcial se seguirá distinguiendo de una solución completa.

| Indicador | Meta inicial propuesta |
| --- | --- |
| Cargar un auto y cinco piezas desde móvil | Mediana de cinco minutos o menos una vez activado el negocio |
| Cargar una pieza suelta | Mediana de noventa segundos o menos |
| Solicitudes que obtienen alguna respuesta útil | Al menos 80 % dentro de veinticuatro horas de atención de los negocios |
| Preparar solicitud con tres piezas | Mediana de tres minutos o menos, sin contar espera del correo de verificación |
| Recorridos de permisos, conservación de datos y reintentos | Todos los criterios críticos aprobados antes de abrir el piloto |

Son metas para validar con el piloto, no resultados ya medidos. Se revisarán tras al menos veinte solicitudes reales; con un volumen menor se analizará cada caso sin presentar porcentajes como conclusiones.

Los eventos mínimos serán búsqueda, apertura de ficha, inicio de lista, solicitud registrada, respuesta enviada y clic de contacto. La analítica opcional respetará la elección del usuario; los estados operativos se medirán desde registros de negocio. Un clic en WhatsApp o «Encontré las piezas» no se presentará como venta confirmada.

Si la respuesta es lenta, el primer ajuste será la operación de los negocios y la selección de destinatarios. Si la carga es lenta, se reducirá el formulario y se mejorarán las sugerencias. Distancias, pagos y automatización de compatibilidad se evaluarán después de comprobar que publicar, encontrar y cotizar ya entregan valor.
