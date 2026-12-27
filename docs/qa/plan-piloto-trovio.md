# Piloto de Trovio para repuestos automotrices

Propuesta para decisión del propietario. El público puede buscar y contactar al negocio sin cuenta. El vendedor registra su negocio, confirma su correo y publica gratis. El sello es opcional y se refiere al negocio. Comprador y vendedor coordinan el pago y la entrega directamente. Trovio no recauda ni promete disponibilidad. Limitar la difusión inicial a una zona no requiere restringir el acceso al sitio.

## Antes de invitar

- El propietario elige una zona según la concentración de negocios interesados y designa una persona titular y una suplente para soporte, privacidad y moderación. Confirmar canal y horario publicados con ambas personas.
- Obtener revisión jurídica en Chile de los textos y del flujo real. Resolver cómo informar cambios de versión a cuentas anteriores. Comprobar qué datos llegan a cada proveedor, copias y respaldos. Conservar evidencia de la revisión sin adjuntar datos personales al repositorio.
- Simular una solicitud de privacidad, una denuncia y un rechazo de verificación. Registrar referencia, responsable, resolución y fecha. Confirmar que soporte puede recibir y contestar. Separar la consulta general de Trovio de los contactos directos a negocios.
- Para verificaciones por video, registrar cierre y vencimiento a 30 días, inventariar las copias bajo control de Trovio y documentar su eliminación. Verificar en un entorno aislado las tareas de retención de consultas, eventos y agregados. Escalar los incumplimientos al propietario y suspender el canal afectado.
- Probar en dispositivos reales el alta con ambas opciones de ubicación, GPS denegado, edición y retirada de ubicación, búsqueda y contacto. Revisar con lector de pantalla y teclado. Comprobar que el visitante no obtiene dirección ni GPS privados, RUT, borradores ni datos administrativos.
- Bloquear la difusión si se ofrece un cobro, se filtra información, aparecen ejemplos como stock real, falla el contacto o hay una denuncia grave pendiente de atención.

## Captación y acompañamiento

Objetivos propuestos para el primer mes, sin atribuirlos al catálogo actual. Seleccionar una comuna o grupo de comunas contiguas. Empezar con 3 negocios y 10 piezas reales por negocio. Si se completa el recorrido hasta una consulta atendida, avanzar hacia 10 negocios con unas 30 piezas activas por negocio. Ajustar el objetivo a la demanda de la zona.

1. El responsable comercial identifica tiendas y desarmadurías dispuestas a participar. Acordar el canal de invitación y obtener autorización antes de publicar. Cada responsable crea su cuenta. Nunca solicitar claves.
2. Acompañar la carga de una pieza real con foto autorizada, nombre, referencia OEM cuando exista, vehículo y compatibilidad comprobada, uso, daños, cantidad, precio o consulta y contacto vigente. Confirmar qué ubicación queda pública. Revisar en sesión anónima.
3. Ensayar el recorrido con el negocio de acuerdo con el propietario. Una apertura de WhatsApp no acredita un mensaje recibido. Pedir al negocio solo recuentos agregados de consultas recibidas y contestadas.
4. Cada semana pedir actualización de stock, retirar de la oferta las piezas vendidas y resolver faltantes frecuentes. Nunca publicar sustitutos ficticios. Separar la demo de las métricas.

### Borrador de invitación para revisión

> Hola, estamos preparando Trovio, un catálogo de repuestos automotrices. Puedes publicar gratis y recibir consultas directamente en tu WhatsApp. Tú decides si muestras la dirección del local. ¿Te interesa participar con diez piezas y revisar juntos cómo se ven?

## Revisión semanal

| Indicador | Cómo obtenerlo | Decisión |
|---|---|---|
| Negocios con oferta | Negocios distintos con al menos una pieza real publicada y disponible | Acompañar a quienes aún no publican |
| Piezas activas | Contar fichas disponibles, sin demos, borradores ni duplicados | Cubrir familias y vehículos con poca oferta |
| Búsquedas sin coincidencias | Probar una lista fija de 20 búsquedas representativas y dividir las vacías por 20, separando errores técnicos | Distinguir falta de oferta de fallos de búsqueda |
| Contactos | Separar clics con analítica consentida de consultas recibidas y contestadas declaradas por vendedores | Investigar enlaces rotos o demoras |
| Vendedores recurrentes | Negocios que vuelven a publicar o actualizar en otra semana, sobre negocios participantes | Identificar obstáculos de carga |

No extrapolar la muestra de búsquedas al tráfico real. Evitar registrar números de teléfono, textos de conversaciones o consultas identificables. Al cierre, decidir con los vendedores si mantener la zona, ajustar el catálogo o ampliar la difusión. La monetización requiere una decisión independiente.

## Publicación futura y reversión

1. Identificar la versión activa de Hosting y la revisión de la API, sus artefactos y su correspondencia con Git. Comparar el candidato completo, incluidas dependencias, integraciones de cobro y configuración. Si falta evidencia de aislamiento, detenerse.
2. Con autorización, preparar una copia limpia. Verificar SQL, almacenamiento, referencias de secretos, conexiones, acceso público y TROVIO_PRIVATE_ACCESS=false mediante las utilidades existentes. No incluir migraciones, prune-legacy, reglas ni cambios de permisos.
3. Validar la versión compartida de términos en cliente y API. Una pestaña antigua puede necesitar recarga antes de enviar un formulario. Probar primero en entorno aislado. Publicar únicamente tras aprobación expresa.
4. Confirmar en sesión limpia portada, sitemap, recursos, fichas, canonical, exclusión de demo, respuestas privadas y ausencia de cobros. Si hay una regresión, restaurar las versiones previas compatibles de Hosting y API preservando configuración y datos. Repetir las comprobaciones antes de reanudar la difusión.
