# Fotografías y adjuntos de Trovio

Las fotografías públicas de autos y piezas se guardan en Cloudflare R2. Los adjuntos de solicitudes y respuestas se guardan de forma privada en PostgreSQL y se entregan mediante la API, con comprobación de comprador, negocio y recurso. No poner adjuntos privados en el dominio público de R2.

La carga pública utiliza `IMAGE_STORAGE_PROVIDER`, `R2_ACCOUNT_ID`, `R2_BUCKET` y `R2_PUBLIC_BASE_URL`. Las credenciales `FINDI_R2_ACCESS_KEY_ID` y `FINDI_R2_SECRET_ACCESS_KEY` son secretos de servidor. En cada despliegue se conservan sus enlaces, versiones y configuración mediante `preserve-storage-config.mjs`; no reemplazarlos con los campos vacíos del ejemplo de entorno.

La API comprueba el contenido real de la imagen, permite hasta 8 MB y genera WebP de hasta 1280 píxeles y miniaturas de hasta 480, sin ampliar la imagen ni conservar EXIF. Se admiten hasta tres fotos por auto o pieza y tres por solicitud; las respuestas admiten tres por línea. Cada carga tiene un identificador propio y comprueba propiedad, cuotas e idempotencia.

La sustitución o eliminación de una foto pública registra la limpieza de sus objetos mediante la cola persistente. La limpieza actúa sobre las rutas del recurso identificado. No borrar un bucket o prefijo completo para retirar fotos de una publicación. Los archivos históricos no se eliminan durante la limpieza del repositorio.

Las pruebas procesan imágenes reales con Sharp y simulan únicamente el límite S3 en la API local. La validación y sus límites están en el [informe de QA](../qa/automotive-mvp-2026-12-04.md). Para comprobar una carga real se utiliza la operación de un negocio autorizado, sin crear fotos o fichas ficticias en producción.
