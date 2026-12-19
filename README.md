# Trovio

Trovio conecta a quienes buscan repuestos con desarmadurías y tiendas de Santiago con correo verificado. Se puede buscar, ver autos y piezas, llamar y abrir WhatsApp sin cuenta.

El [RFC 0001](docs/rfc/0001-mvp-desarmadurias-y-repuestos.md) define los flujos y el alcance. El [informe de validación](docs/qa/automotive-mvp-2026-12-04.md) documenta las pruebas y sus límites.

## Flujos implementados

- Comprador: búsqueda por texto y referencia; filtros por marca, modelo, año exacto, condición, comuna y precio y contacto directo con el negocio.
- Negocio: registro directo con nombre y RUT privados del responsable, nombre comercial, teléfono, ciudad, comuna, dirección y enlace opcional. El perfil muestra los datos del negocio y permite editarlos; el teléfono se actualiza directamente, sin aprobación, y el propietario decide si publica la dirección. El correo verificado activa el negocio sin aprobación previa. Administración puede bloquear y desbloquear tiendas. Inventario de autos donantes, carga de una o varias piezas sueltas con datos de vehículo compartidos sin crear un auto donante, tablas con previsualización de fotos, borradores, precio opcional y disponibilidad.
- Administración: consulta de responsables, bloqueo/desbloqueo de negocios, reportes, y soporte. Los permisos se comprueban en el servidor por propietario.

No se calculan distancias ni se solicita ubicación. El MVP no procesa pagos, pedidos, reservas ni ventas del auto completo.

La cotización interna queda fuera del MVP. Los datos históricos conservan la retención y el acceso mediante exportación de cuenta o soporte. Firebase Auth sigue enviando verificación y recuperación de contraseña.

Una publicación representa una pieza física con su vehículo de referencia, condición (Nuevo / Buen estado / Con detalles / En desarme / Para reparar o repuestos) y disponibilidad (Disponible / Vendida). No se requiere catálogo maestro ni matrices de compatibilidad. El precio puede quedar sin publicar; las fotos son reales de la pieza.

## Arquitectura

Angular 21 sirve la interfaz mediante Firebase Hosting. Cloud Functions de segunda generación expone la API y el mantenimiento programado. Firebase Authentication conserva las identidades existentes. PostgreSQL en Neon guarda el negocio; R2 contiene las fotos públicas y los adjuntos privados se entregan desde la API con comprobación de permisos. El navegador no tiene acceso directo a la base de datos ni a Firestore.

- Frontend: `src/app/automotive/`.
- API y dominio: `functions/src/automotive/`.
- Migraciones nuevas: `027`–`032`, sin modificar las históricas.
- Producción: [trovio.cl](https://trovio.cl).

Operación: [PostgreSQL y Neon](docs/base-de-datos/neon.md), [fotografías en R2](docs/operacion/almacenamiento-r2.md), [Search Console](docs/operacion/search-console.md) y [privacidad y retención](docs/governance/README.md).

La funcionalidad de construcción se conserva en la rama [legacy/ferreterias-maestros-2026-12-04](https://github.com/Neb-Ur/cotizapp.web/tree/legacy/ferreterias-maestros-2026-12-04), en el commit `75293d901baf693d7c2c59a9ce30c6450b8ef2f8`. La migración `031` elimina sus 59 tablas fuera del MVP de la base activa; el respaldo Neon `before-mvp-table-cleanup-20261206` conserva el estado previo. No se convierten datos antiguos en repuestos. Las APIs anteriores devuelven 410. La documentación, los diseños y las herramientas de ese producto se consultan en esa rama; main conserva únicamente las migraciones aplicadas y el material vigente. Los nombres técnicos `cotizapp-d71c8` y `findi` identifican infraestructura existente y se mantienen para conservar las conexiones.

## Desarrollo y validación

Se requiere Node.js 22. Instalar y comprobar:

```bash
npm ci
npm --prefix functions ci
npm run preflight:production
```

El preflight comprueba scripts, unidad de frontend, compilación, SSR y contratos de backend con PostgreSQL aislado en PGlite. No usa credenciales de producción ni crea fixtures allí.

Para iniciar solo el frontend local con los servicios reales:

```bash
npm start
```

Abrir `http://localhost:5010`. El proxy dirige `/api/**` y la configuración pública de Firebase a `https://trovio.cl`; la API desplegada utiliza el Neon y R2 existentes. Firebase Auth también es real. No se ejecutan backend, base de datos ni emuladores locales, y no se envían credenciales SQL al navegador.

Los recorridos de navegador necesitan una rama Neon exclusiva de QA y el emulador de Firebase Auth. `functions/scripts/validate-auto-migration.mjs` recibe el nombre de una rama `rfc-auto-validation-*` y su hostname; rechaza el endpoint de producción, aplica las migraciones y escribe `tmp/automotive/validation.env`, ignorado por Git. No imprimir ni versionar ese archivo.

```bash
# Primero crear una rama Neon aislada. Sustituir ambos argumentos.
node functions/scripts/validate-auto-migration.mjs rfc-auto-validation-FECHA ep-ENDPOINT.neon.tech
firebase emulators:start --only auth --config firebase.emulators.json --project cotizapp-d71c8
# En otras terminales, después de compilar:
npm run build
npm run functions:build
node functions/scripts/seed-auto-validation.mjs
npm run dev:api
node functions/scripts/serve-auto-validation.mjs
npm run test:e2e
```

La API de QA utiliza únicamente esa rama y Auth en `127.0.0.1:9099`. El almacenamiento S3 se simula en memoria; el procesamiento de imágenes y las comprobaciones de acceso son reales. Los recorridos prueban el bundle de producción estable, sin recargas del servidor de desarrollo. El servidor de validación habilita Auth Emulator explícitamente para sus páginas; `npm start` mantiene los servicios reales.

## Inventario demo

La [demo pública](https://trovio.cl/demo-repuestos) contiene 30 ejemplos en el navegador y permite probar la búsqueda sin modificar inventario. La carga de QA descrita abajo usa la base aislada y los flujos reales de la aplicación. Son conjuntos independientes.

La carga demo agrega 15 piezas y cuatro autos a los dos negocios de QA: 13 piezas publicadas disponibles, una vendida y un borrador. Incluye los tres estados de condición, sin precio publicado, distintos vehículos, años y comunas. Los negocios y descripciones indican que son ficticios; no tienen teléfonos comerciales de personas reales.

Crear una rama aislada con nombre `rfc-auto-validation-demo-*` y preparar su archivo de validación con el procedimiento anterior. Con Auth Emulator activo, ejecutar:

```bash
AUTO_VALIDATION_ENV=tmp/automotive/demo-validation.env node functions/scripts/seed-auto-validation.mjs
AUTO_VALIDATION_ENV=tmp/automotive/demo-validation.env npm run demo:seed
# En otras terminales, para abrir la demo en http://127.0.0.1:5012:
AUTO_VALIDATION_ENV=tmp/automotive/demo-validation.env npm run dev:api
AUTO_VALIDATION_PORT=5012 node functions/scripts/serve-auto-validation.mjs
```

`demo:seed` requiere ese archivo explícito, una rama demo y el emulador de Auth. Además compara el host con el origen de producción y rechaza escribir allí. Repetir la carga restaura los mismos ejemplos mediante identificadores estables, sin duplicarlos; no se ejecuta automáticamente durante un despliegue.

### Demostración móvil en producción

`functions/scripts/seed-production-demo.mjs` carga 32 piezas y 4 autos exclusivamente en los dos negocios DEMO previamente creados. Comparte tipos de piezas entre negocios con precios y condiciones distintas: Nuevo, Buen estado, Con detalles, En desarme y Para reparar. Deja 26 piezas disponibles, 2 vendidas, 2 borradores, 1 pausada y 1 archivada. Las imágenes son ilustraciones marcadas DEMO, no fotos de piezas reales. Las páginas demo llevan `noindex` y se excluyen del sitemap.

La carga exige `--apply --production-demo`, `CONFIRM_PROJECT_ID=cotizapp-d71c8`, `DEMO_PASSWORD` en el entorno y la coincidencia del destino con la conexión de producción. Verifica los UID, correos y marcadores demo de las tres identidades de Firebase, sus perfiles SQL y los dos negocios antes de escribir. Reutiliza IDs estables y rechaza colisiones con inventario de otros dueños. Repetirla restaura los ejemplos de esos mismos IDs; no toca inventario ajeno ni crea cuentas nuevas. Se ejecuta manualmente, nunca durante un despliegue.

Las pruebas `e2e/mobile-demo.spec.ts` cubren Chrome móvil y Safari/WebKit con vistas de 320–430 px: filtros, paginación, ilustraciones, detalle, lista e inventario. El circuito de solicitud y respuesta se verifica en una rama QA con Firebase Auth Emulator. El servidor local de validación se sirve en 5012 para conservar el frontend del usuario en 5010.

### Ampliación de inventario con fotografías generadas

`functions/scripts/expand-production-demo.mjs` agrega doce piezas nuevas, seis por negocio DEMO existente, sin restaurar ni sobrescribir el inventario anterior, los contactos o las contraseñas. Incluye climatización, dirección, frenos, llantas, alimentación, iluminación, embrague e interior; usa distintos vehículos, las cinco condiciones y un precio sin precio publicado. Las fotos son sintéticas y llevan la marca «DEMO · IMAGEN GENERADA»; no acreditan compatibilidad ni representan piezas a la venta.

Los originales optimizados están en `functions/scripts/assets/demo-expansion/`. Los sujetos y el prompt de generación están documentados en `functions/scripts/lib/generated-demo-inventory.mjs`. La carga utiliza el procesamiento de fotos y R2 de producción; PostgreSQL conserva los productos y las referencias a las imágenes principal y miniatura en `auto_media`.

Primero ejecutar sin `--apply` para validar el destino, las identidades y los negocios marcados DEMO. Agregar `--apply` para escribir, por instrucción explícita del propietario:

```bash
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo --apply
```

Se admiten las credenciales ADC existentes o `--firebase-cli-auth` después de renovar la sesión de Firebase CLI. El script lee las conexiones y los secretos actualmente desplegados, sin cargar archivos `.env`. Verifica las dos identidades existentes en Firebase Auth, sus perfiles SQL y ambas marcas DEMO de las tiendas antes de escribir; no crea cuentas ni solicitudes. Repetirlo conserva las ediciones del vendedor y solo completa piezas o fotos que falten. Tras aplicar, comprueba los registros y la disponibilidad HTTP de las dos variantes de cada foto. La ampliación se ejecuta manualmente, nunca durante el despliegue.

## Publicación y operación

### Pruebas de Mahindra KUV100 con fotos del vehículo completo

La opción `--kuv100` de `demo:expand:production` agrega 24 publicaciones en los dos negocios DEMO existentes: foco delantero izquierdo, espejo derecho, puerta delantera izquierda y parachoques delantero para los años de referencia 2017, 2019 y 2021. Cada año tiene las mismas cuatro piezas en ambos negocios, con condiciones y precios diferentes; se cubren Nuevo, Buen estado, Con detalles, En desarme, Para reparar y sin precio publicado. El año es exacto: no expresa compatibilidad entre años o versiones.

Cuatro publicaciones En desarme usan una imagen del auto completo chocado y explican que la pieza aún está montada y necesita revisión; no ofrecen el auto a la venta. Las demás muestran piezas separadas nuevas o usadas. Las once imágenes son sintéticas para pruebas y se conservan, junto con sus prompts y hashes, en `functions/scripts/assets/kuv100-demo/`. Los registros y las imágenes anteriores permanecen intactos; no se crean cuentas ni solicitudes.

```bash
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo --kuv100
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo --kuv100 --apply
```

Se puede agregar `--firebase-cli-auth` cuando corresponda. La carga utiliza las mismas comprobaciones de identidad y conexiones desplegadas de las otras ampliaciones. Para probar el caso: `https://trovio.cl/buscar?make=Mahindra&model=KUV100`; agregar `q=foco` y `year=2017` permite comparar la foto del auto completo con la de un foco nuevo para ese año. El año 2019 incluye focos desmontados nuevo y usado, mientras que espejo y puerta En desarme muestran el auto chocado.

Para comparar la misma pieza entre negocios, la ampliación acepta `--comparison`. Agrega dieciocho compresores de referencia Toyota Yaris 2014 con el código común `DEMO-COMP-2014`, nueve por cada negocio DEMO existente: cinco condiciones disponibles (Nuevo, Buen estado, Con detalles, En desarme y Para reparar), uno vendido, un borrador, uno pausado y uno archivado. Los precios varían entre negocios y una opción queda sin precio publicado. La búsqueda pública muestra diez unidades; las vendidas se consultan por enlace y las demás solo desde el inventario del propietario. Las variantes comparten la foto sintética del compresor, identificada como ilustrativa en la descripción; no representan unidades reales.

```bash
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo --comparison
CONFIRM_PROJECT_ID=cotizapp-d71c8 npm run demo:expand:production -- --production-demo --comparison --apply
```

Se aplican las mismas validaciones y garantías de conservación de inventario e identidades de la ampliación anterior. No se crean cuentas ni solicitudes. Para probar búsqueda y filtros: `https://trovio.cl/buscar?q=DEMO-COMP-2014&make=Toyota&model=Yaris&year=2014`.

Desde la raíz del proyecto, en la terminal de VS Code con Node 22, Firebase CLI y las dependencias instaladas (`npm ci` y `npm --prefix functions ci`), ejecuta `npm run deploy:local`. Si la sesión expiró, usa `firebase login --reauth`.

El comando publica el último commit local de `main` directamente en Firebase. Guarda tus cambios en un commit antes de ejecutar el comando. No necesita push ni espera a GitHub. Compila en una carpeta temporal, conserva la configuración del servidor, verifica las migraciones SQL por hash, publica Functions y Hosting y comprueba la versión en producción. Agrega `-- --firestore` solo para incluir las reglas de Firestore. Usa `npm run preflight:production` para la batería completa de pruebas.

Los pushes a `main` ejecutan validaciones sin publicar. GitHub Actions conserva la opción manual `publish`. La migración destructiva `031` se difiere hasta comprobar que la API publicada corresponde al commit del despliegue. La API permanece en `southamerica-west1` y `automotiveMaintenance` se ejecuta en `southamerica-east1`, una región compatible con Cloud Scheduler. La rama histórica no se publica automáticamente.

Antes del corte se requiere un respaldo de Neon y la comprobación de las conexiones actuales. `functions/scripts/configure-automotive-deploy.mjs` prepara el secreto de migración y los permisos del despliegue existente, con aplicación explícita; nunca imprime sus valores. No sobrescribir la configuración desplegada con un `.env` local incompleto.

El mantenimiento limpia adjuntos y conserva la política de retención de noventa días para las solicitudes históricas cerradas. La eliminación de cuenta se solicita desde la cuenta, restringe el procesamiento y queda registrada para atención de soporte. Los datos históricos se recuperan del respaldo mediante soporte.

Para verificar producción sin crear datos:

```bash
node scripts/smoke-production.mjs
```

Los negocios se registran directamente desde Publicar mi negocio, verifican su correo y quedan activos. Los bloqueos administrativos se conservan al ingresar o repetir un registro. Por solicitud explícita del propietario hay tres cuentas demo y dos negocios identificados como DEMO en producción. No tienen permisos administrativos ni contactos reales. Las contraseñas se mantienen en Firebase Auth y no se guardan en columnas de Neon ni en Git. No se crean cotizaciones ficticias de producción para verificar despliegues.
