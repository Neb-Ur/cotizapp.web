# Operación del piloto gratuito

El catálogo, los datos de cuentas y la administración requieren el código privado. Sin código se puede consultar la información legal y enviar un mensaje de soporte. La API de salud y el receptor firmado de eventos de contratos anteriores conservan sus funciones. No habilitar la contratación ni rotar credenciales de producción como parte de este piloto.

## Antes de incorporar negocios

Trovio ofrece publicaciones, búsqueda y contacto. Las partes coordinan fuera del sitio precio, pago, entrega y garantías. La gratuidad para el usuario no determina por sí sola el tratamiento tributario. Corresponde al operador confirmar el encuadre y conservar el antecedente de la consulta. No publicar RUT ni domicilio personal sin verificar el fundamento y los datos.

Consulta preparada para el SII, pendiente de envío por el titular

> Soy persona natural y opero en Chile un piloto gratuito de catálogo de repuestos. Los negocios crean perfiles, publican inventario y reciben contactos por teléfono o WhatsApp. Los usuarios pueden reseñar. No se cursan pedidos, reservas ni pagos por las piezas en el sitio. No cobro comisiones, publicidad ni cuotas durante el piloto y no conozco los montos ni el cierre de ventas externas. ¿Qué hito determina mi obligación de iniciar actividades y qué código corresponde? ¿Se aplica el artículo 68 del Código Tributario a esta modalidad? En ese caso, ¿cómo debo acreditar y verificar la situación tributaria de cada negocio, en qué fecha y qué registros o declaraciones corresponden si no tengo datos de transacciones?

Revisar el [criterio del SII](https://www.sii.cl/normativa_legislacion/circulares/2025/circu38.pdf), el [Reglamento de Comercio Electrónico](https://www.bcn.cl/leychile/Navegar?idNorma=1165504) y la [Ley 21.719](https://www.bcn.cl/leychile/navegar?idNorma=1209272). Confirmar las obligaciones aplicables con un profesional antes de ampliar el piloto. Verificar las condiciones y garantías de transferencia internacional de cada proveedor y registrar su fundamento.

## Comprobaciones de cada entrega

- Ejecutar `npm run preflight:production` y conservar resultados. Desplegar QA con `FIREBASE_PROJECT_ID=trovio-qa-d71c8 node scripts/deploy-qa.mjs`.
- Ejecutar `node scripts/check-qa-password.mjs` y `node scripts/smoke-qa.mjs` con la sesión Firebase CLI y configuración local de QA. La primera prueba utiliza un enlace de recuperación sin envío de correo y elimina la cuenta temporal. La segunda crea y resuelve un ticket de QA. No ejecutar estas escrituras en producción.
- Publicar con `npm run deploy:local` desde una copia limpia de main. En producción usar solo lecturas y solicitudes rechazadas. Confirmar el identificador de entrega, el bloqueo sin código y los límites de Gratis.
- Revisar alertas de Google Cloud y costos independientes de Neon, R2 y correo. Los presupuestos notifican, no detienen recursos.

## Solicitudes de privacidad y denuncias

Revisar soporte y reportes cada día hábil. Registrar recepción, verificar identidad y representación de forma proporcional, asignar responsable, plazo legal y seguimiento. Evitar contraseñas y documentos por mensajería. Ante riesgo inmediato suspender al vendedor y comprobar que sus publicaciones ya no se muestran. Conservar solo los antecedentes pertinentes y permitir revisión.

La solicitud de eliminación restringe la cuenta y pausa la tienda. No equivale a la supresión definitiva. Antes de cerrar el caso, revisar exportación, obligaciones de conservación y controversias. Eliminar o anonimizar los datos que procedan en Firebase Auth, Neon, R2, soporte, comunicaciones y evidencias de WhatsApp. Documentar excepciones, comunicar el resultado y verificarlo. Tras recuperar un respaldo, aplicar de nuevo las bajas y restricciones posteriores al punto recuperado antes de servir tráfico.

## Incidentes y recuperación

Contener el acceso afectado, revocar credenciales comprometidas, preservar registros mínimos y documentar alcance, personas, datos, riesgo y cronología. Evaluar y realizar las notificaciones exigibles a autoridad y afectados sin dilación indebida. Registrar las medidas correctivas.

En Neon comprobar la ventana de historial vigente. Crear una rama temporal a una hora UTC anterior al incidente dentro de esa ventana. Confirmar proyecto, rama padre, instante y host distinto. Usar una transacción de solo lectura para comparar versiones y hashes de public.findi_schema_migrations, comprobar lectura de negocios e inventario y revisar coherencia con Auth y archivos. Eliminar únicamente la rama temporal una vez terminada la prueba. Una restauración real requiere validar cambios posteriores y definir reversión antes de redirigir tráfico. La recuperación de PostgreSQL no restaura Firebase Auth ni objetos de R2.
