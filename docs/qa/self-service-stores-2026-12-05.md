# Registro directo de negocios y bloqueo administrativo

Fecha: 5 de diciembre de 2026. Cambio solicitado: sustituir la solicitud de incorporación y aprobación previa por registro directo con correo verificado, más bloqueo/desbloqueo posterior del administrador.

## Resultado

El formulario Publicar mi negocio crea cuenta y negocio, o utiliza una cuenta existente. Requiere nombre y RUT del responsable, nombre comercial, tipo, dirección, comuna, teléfono y aceptación de condiciones/representación. El enlace web y WhatsApp son opcionales; la publicación de la dirección es elegible. El RUT se normaliza y valida con dígito verificador, sin certificar identidad.

Los registros sin correo verificado quedan pendientes y ocultos; Firebase Auth verificado activa el negocio al volver a la cuenta. Las cuentas ya verificadas obtienen su tienda activa inmediatamente. Los negocios pendientes del flujo anterior pueden completar el formulario conservando el identificador y las piezas. El nombre y RUT del responsable se conservan en columnas privadas para titular y administración; no se incluyen en las respuestas públicas.

Administración ve los datos necesarios y dispone de Bloquear tienda / Desbloquear tienda, con motivo y auditoría. Bloquear retira tienda, contacto y publicaciones e impide nuevas escrituras y respuestas. Iniciar sesión, repetir registro o intentar guardar un perfil activo no elimina el bloqueo. Las escrituras de propietario bloquean la fila durante la transacción para evitar sobrescribir un bloqueo concurrente.

Las pantallas públicas indican Correo verificado; no afirman revisión del negocio ni identidad certificada por Trovio. Se retiraron las pantallas de aprobación e invitación. Sus endpoints devuelven 410 y los datos históricos se conservan.

## Comprobaciones

- 15 contratos de scripts, 8 pruebas de frontend y 40 pruebas de backend aprobadas; compilación de producción y 13 comprobaciones SSR aprobadas.
- Diez recorridos de navegador en escritorio/móvil: alta sin sesión, verificación mediante Auth Emulator, acceso al inventario, publicación, visualización privada del RUT en administración, bloqueo, desaparición pública y desbloqueo conservando piezas; además de los flujos de búsqueda, fotos y cotizaciones existentes.
- La ejecución final de navegador usa el rol SQL real de producción apuntando únicamente a la rama QA, con Firebase Auth Emulator local. Las fotos usan Sharp y S3 simulado, sin escrituras de pruebas en almacenamiento productivo.
- Contratos específicos de RUT, enlaces inseguros, duplicados, repetición de registro, correo pendiente, bloqueos previos a verificación, permisos de administrador y continuidad de inventario anterior.
- No se crean cuentas ni cotizaciones ficticias en producción. La entrega no prueba un correo efectivamente recibido en una casilla real; se prueba el enlace de verificación y activación con el emulador. Firebase Auth mantiene el envío real, separado del TODO de avisos transaccionales.

## Migración y publicación

La migración 030 agrega responsable, RUT, método de alta y fecha de verificación de correo. No modifica migraciones anteriores ni elimina registros. Se validó en la rama `rfc-auto-validation-selfservice-20261205` (`br-tiny-thunder-b6dzd9dp`). El respaldo `before-selfservice-20261205` (`br-floral-boat-b6ij9j0a`) se verificó ready, hijo de producción y sin compute, con vencimiento el 19 de diciembre de 2026 a las 23:00 UTC.

Antes de desplegar se registraron las 73 tablas existentes: 19 usuarios, cinco negocios históricos y cero piezas automotrices. Se preserva la configuración desplegada mediante las utilidades existentes. El workflow aplica 030 con hash y publica Functions y Hosting; su smoke verifica esquema, catálogo y retirada de la invitación anterior.

Se añadió localhost a los dominios autorizados de Firebase Auth, conservando todos los dominios existentes, para verificar correo usando el frontend local y los servicios reales. Los emuladores y la API local de QA solo se usan durante las comprobaciones y se detienen al terminar; se conserva cualquier frontend local que ya hubiera iniciado el usuario.
