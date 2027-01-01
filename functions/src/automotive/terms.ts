// Shared by the public page, the checkout and the copy sent to the subscriber.
export const legalVersion = '2027-01-01.1';
// Publish these fields only once the operator confirms the invoicing identity.
export const providerIdentity = {
  name: 'Rubén Benavides',
  rut: '',
  address: '',
  representative: '',
};
export const operator = [
  providerIdentity.name,
  providerIdentity.rut && 'RUT ' + providerIdentity.rut,
  providerIdentity.address && 'domicilio legal en ' + providerIdentity.address,
  providerIdentity.representative &&
    'representado por ' + providerIdentity.representative,
]
  .filter(Boolean)
  .join(', ');
export const contact = 'WhatsApp +56 9 9103 6780 y https://trovio.cl/contacto';
export const earlyPayment =
  'Elijo contratar antes de verificar mi negocio. Entiendo que el cobro y las renovaciones mensuales pueden comenzar aunque aún no pueda publicar. Pagar no garantiza la aprobación.';
const archivedTerms = [
  [
    'Quién presta el servicio',
    'Trovio es operado por ' +
      operator +
      ' en Chile. Puedes escribirnos por ' +
      contact +
      '. Respondemos al correo que indiques o por el canal que uses. La atención es de lunes a viernes de 09:00 a 18:00, excepto festivos, hora de Santiago.',
  ],
  [
    'Qué ofrece Trovio',
    'Puedes buscar repuestos y contactar negocios sin registrarte. Trovio ofrece un catálogo y herramientas digitales para vendedores. Cada negocio vende sus propias piezas y debe identificarse ante el comprador. Trovio no recibe el pago de los repuestos ni gestiona reservas, entregas o garantías de esas ventas. Sí cobra por las suscripciones de la plataforma y responde por su propio servicio.',
  ],
  [
    'Antes de comprar un repuesto',
    'Confirma con el vendedor la identidad del proveedor, la compatibilidad, la procedencia, el precio final, el stock, el costo y plazo de entrega y las garantías. El vehículo de origen no asegura compatibilidad. Conserva el comprobante. Si la pieza es nueva y se cumplen los requisitos de garantía legal, puedes elegir reparación, cambio o devolución del dinero durante seis meses desde la recepción. En piezas usadas, refaccionadas o con defectos informados expresamente antes de la compra, esa garantía puede no aplicar. Se respetan las garantías ofrecidas y los demás derechos legales.',
  ],
  [
    'Responsabilidades del negocio',
    'Regístrate solo si tienes facultades para representar al negocio. Cada cuenta titular administra un negocio. Protege tus credenciales y usa los permisos de equipo cuando estén disponibles. Mantén actualizados tus datos, cantidades y condiciones. Publica solo piezas de origen lícito e imágenes reales que puedas utilizar. Informa antes de la venta si la pieza es usada, reparada o presenta defectos. Indica el precio final con impuestos y detalla gastos de despacho u otros cargos antes de acordar la venta. Entrega el documento tributario que corresponda.',
  ],
  [
    'Registro y verificación gratuita',
    'Empiezas con Gratis, sin tarjeta. Confirma tu correo para administrar el inventario y guardar borradores. Para publicar necesitas la aprobación de Trovio, incluso con un plan pagado. Completa el perfil con dirección y punto GPS del local y solicita la revisión en Mi negocio, Perfil. Según el método elegido, coordinamos un video por WhatsApp, una videollamada o una visita. La revisión comprueba antecedentes del establecimiento y del contacto. No certifica la calidad de las piezas ni garantiza una venta. Puedes volver a solicitarla si se rechaza. Cambios de identidad pueden exigir otra revisión.',
  ],
  [
    'Suscripción y cobro anticipado',
    'El plan de pago es opcional. Puedes esperar la aprobación en Gratis. Si decides contratar antes, debes aceptarlo por separado. El período pagado empieza con el cobro confirmado y transcurre aunque la verificación esté pendiente o sea rechazada. El pago no acelera la revisión ni habilita la publicación. La espera o el rechazo no detienen por sí solos los cobros. Puedes cancelar la renovación y solicitar una revisión del cobro por soporte.',
  ],
  [
    'Precio, cupos y renovación',
    'Antes de confirmar puedes revisar el plan, sus prestaciones y el total mensual en pesos chilenos, con impuestos aplicables, o volver y corregir tu elección. Mercado Pago procesa el pago y la renovación automática mensual hasta que la canceles. La autorización del medio de pago por sí sola no amplía el cupo. Al confirmar el cobro se activan en línea las prestaciones contratadas, sujetas a la verificación para publicar. Cada pieza publicada y disponible ocupa un cupo, sin importar la cantidad de unidades. No se garantizan contactos ni ventas.',
  ],
  [
    'Orden de búsqueda y patrocinio',
    'Primero se aplican los filtros y se priorizan los códigos exactos y las coincidencias en los datos principales de la pieza. Entre resultados equivalentes rotamos por negocio y consideramos la exposición reciente. Los pesos de rotación son 1 para Gratis y Básica, 2 para Crecimiento, 3 para Profesional y 5 para Business. Son ponderaciones relativas, sin garantía de una posición, cantidad de apariciones, visitas o ventas. Entre los primeros 20 resultados procuramos mostrar hasta dos piezas por negocio cuando hay suficiente variedad y reservamos hasta cuatro lugares señalados como Patrocinado para destacados. Ordenar por precio reemplaza esa prioridad. Las posiciones pueden cambiar entre búsquedas.',
  ],
  [
    'Cómo terminar o cambiar de plan',
    'En Mi negocio, Suscripción, elige Cancelar renovación o, si el pago sigue pendiente, Cancelar solicitud. También puedes pedir ayuda por soporte si no puedes ingresar. No hay penalidad por cancelar. Una vez confirmada la cancelación no se generan nuevas renovaciones. Un cargo ya iniciado puede seguir en conciliación. Conservas el período pagado vigente. Al vencer vuelves a Gratis y las publicaciones sobre su límite pueden ocultarse sin borrar el inventario. Para cambiar de plan espera el fin de ese período y la resolución de los cobros pendientes.',
  ],
  [
    'Retracto, devoluciones y reclamos',
    'Cuando corresponda según la ley chilena, puedes retractarte de un servicio contratado a distancia dentro de los 10 días corridos desde la contratación y antes de su prestación. Si falta la confirmación escrita exigible con copia del contrato, el plazo se extiende a 90 días. Usa el formulario de contacto o WhatsApp con el correo de tu cuenta, fecha y plan. No envíes claves ni datos de tarjeta. Si procede el retracto se devolverán las sumas que correspondan sin retenciones indebidas, a la brevedad y dentro del plazo legal de 45 días desde la comunicación. Puedes reclamar por incumplimientos o cobros erróneos aunque hayas cancelado o aceptado contratar antes de verificar.',
  ],
  [
    'Contenidos y moderación',
    'Conservas los derechos sobre tus contenidos y autorizas a Trovio a alojarlos, adaptar su formato y mostrarlos para operar el catálogo. No publiques información privada de terceros, material engañoso o contenido sin autorización. Podemos retirar fichas o suspender el acceso por fraude, suplantación, riesgos de seguridad o incumplimiento. Puedes conocer el motivo y pedir revisión por soporte. Reporta publicaciones desde su ficha o por contacto.',
  ],
  [
    'Derechos y cambios',
    'Rige la legislación chilena. Estas condiciones no limitan derechos irrenunciables, incluidos los de consumidores y empresas de menor tamaño cuando sean aplicables. Puedes recurrir al SERNAC y a los tribunales competentes. Las modificaciones se informarán antes de aplicarse y se solicitará aceptación cuando corresponda. Una versión nueva no cambia de forma retroactiva lo contratado.',
  ],
] as const;

// Existing contracts retain their original text. The pilot cannot create new contracts.
export const terms = [
  archivedTerms[0],
  [
    'Marcha blanca gratuita',
    'El catálogo de repuestos automotrices es público. Puedes buscar piezas y contactar negocios sin código de acceso ni cuenta. El registro y la publicación son gratuitos. No pedimos tarjeta ni cobramos comisiones. Los servicios futuros de pago requerirán una elección expresa y no habrá cambios automáticos a un servicio de pago.',
  ],
  [
    'Quién vende los repuestos',
    'Trovio ofrece un catálogo y responde por su propio servicio. El vendedor debe identificarse y acordar directamente contigo el precio, entrega, pago, comprobante y garantías. Trovio no recibe dinero por las piezas, no gestiona reservas ni acredita la procedencia de cada repuesto. Verifica la identidad del negocio antes de transferir.',
  ],
  [
    'Cómo funciona una tienda indexada',
    'Distinguimos las publicaciones de negocios registrados en Trovio de las fichas marcadas «Tienda indexada». Estas últimas resumen datos comerciales de una fuente externa y enlazan a la página del vendedor. La inclusión de una tienda no acredita una alianza, patrocinio, autorización comercial ni verificación por Trovio. El catálogo puede cubrir solo parte del mercado.',
  ],
  [
    'Precio, disponibilidad y compra externa',
    'La fecha de la ficha indica cuándo registramos o revisamos los datos. Los precios en pesos chilenos y las existencias pueden cambiar entre revisiones. Antes de pagar, abre el enlace original y compara el precio final, impuestos, despacho, condiciones del descuento y si se vende una unidad, un par o un kit. La referencia de Trovio no es una oferta de venta de Trovio. La compra se realiza con el vendedor bajo sus condiciones y la legislación aplicable. Esto no limita tus derechos ni las obligaciones de Trovio por su servicio.',
  ],
  [
    'Identificación y seguridad de la pieza',
    'Marca, modelo, año y código OEM orientan la búsqueda. Una coincidencia no garantiza compatibilidad ni acredita que la pieza sea original. Confirma con el vendedor la versión, motorización, lado de montaje y número de pieza. Para frenos, dirección y otros sistemas de seguridad consulta a un profesional antes de instalar. Evita publicar tu VIN, patente o documentos.',
  ],
  [
    'Fuentes, correcciones y exclusión',
    'En las fichas indexadas usamos datos como nombre de la pieza, referencia, precio y enlace. Las marcas identifican al fabricante o al vendedor y pertenecen a sus titulares. No mostramos fotografías ni descripciones de la tienda. Puedes informar errores o pedir el retiro de una ficha o la exclusión de un dominio desde Contacto, sin crear cuenta. Indica el enlace, el motivo y, si representas al titular, en qué calidad actúas. Podemos pedir antecedentes para verificar la solicitud y corregir, ocultar o excluir el contenido.',
  ],
  archivedTerms[2],
  archivedTerms[3],
  [
    'Registro y verificación gratuita',
    'Una vez confirmado el correo, un negocio activo puede publicar sin verificación comercial. Su perfil y sus productos mostrarán «Sin verificar». La verificación es opcional y gratuita. Completa el perfil, dirección y punto GPS del local y coordina por WhatsApp la entrega de antecedentes. Solo administración puede otorgar el sello tras revisar el establecimiento, el contacto y la relación con el responsable. Cambios de identidad pueden exigir una nueva revisión.',
  ],
  [
    'Contacto por WhatsApp y prevención de estafas',
    'Recomendamos preferir negocios verificados por Trovio. El sello identifica al negocio y no certifica cada pieza, su procedencia, el stock, la entrega ni la honestidad del vendedor. Cada negocio responde por su conducta, anuncios y ventas. Trovio no representa al vendedor ni custodia fondos. Antes de abrir WhatsApp te pedimos aceptar este aviso de contacto externo. Al enviar un mensaje compartes tu número y los datos que decidas comunicar con el destinatario. Comprueba identidad y titular de la cuenta, inspecciona la pieza, exige comprobante y evita anticipos. Ante sospechas no transfieras, guarda evidencia y denuncia por Contacto. Esta aceptación no implica renunciar a derechos ni exime a Trovio de sus obligaciones legales.',
  ],
  [
    'Límites y búsqueda',
    'El plan gratuito permite hasta 100 piezas sueltas activas y 5 autos en desarme activos. Las piezas vinculadas a esos autos no consumen el cupo de piezas sueltas. Incluye una foto por pieza y estadísticas generales de siete días. El plan Fundador se concede por administración gratuitamente y sin vencimiento, con 200 piezas sueltas y 10 autos activos y acceso anticipado a todas las funcionalidades; las piezas vinculadas no consumen cupos. Para liberar cupos puedes desactivar publicaciones sin borrar el inventario. Aplicamos tus filtros y damos prioridad a los negocios verificados en las recomendaciones. Dentro de cada grupo consideramos coincidencias y variedad de negocios. Si eliges ordenar por precio, prevalece ese orden. No se garantiza una posición ni un número de visitas.',
  ],
  [
    'Reseñas, denuncias y soporte',
    'Describe experiencias reales y usa fotos propias sin datos de terceros. Una foto no acredita una compra. Podemos revisar u ocultar reseñas fraudulentas, abusivas o que expongan información privada. Puedes denunciar una pieza, impugnar una reseña o solicitar revisión desde Contacto indicando el enlace y el motivo. No compartas claves, documentos ni datos bancarios.',
  ],
  archivedTerms[10],
  archivedTerms[11],
] as const;

export function contractCopy(
  plan: {
    name: string;
    monthlyClp: number;
    activeLimit: number;
    photoLimit: number;
    featuredLimit: number;
    statsDays: number;
    homepage: boolean;
    advancedStats: boolean;
  },
  at: string,
  early: boolean,
) {
  return [
    'Trovio · Condiciones 2026-12-23.2' + ' · Aceptación ' + at,
    'Plan ' +
      plan.name +
      ' · Total CLP ' +
      plan.monthlyClp.toLocaleString('es-CL') +
      ' al mes, con renovación automática autorizada.',
    'Hasta ' +
      plan.activeLimit +
      ' piezas activas, ' +
      plan.photoLimit +
      ' foto(s) por pieza, ' +
      plan.featuredLimit +
      ' destacados y ' +
      plan.statsDays +
      ' días de estadísticas ' +
      (plan.advancedStats ? 'por pieza' : 'generales') +
      '.' +
      (plan.homepage ? ' Incluye rotación en portada.' : ''),
    ...(early ? [earlyPayment] : []),
    ...archivedTerms.flatMap(([title, paragraph]) => [title, paragraph]),
  ];
}
