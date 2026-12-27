# Acceso a Trovio

La variable de servidor `TROVIO_PRIVATE_ACCESS` controla el acceso a las páginas y al catálogo de producción. El cambio se aplica al desplegar desde una copia limpia de `main`.

| Acceso | Comando de despliegue |
| --- | --- |
| Privado con código | `TROVIO_PRIVATE_ACCESS=true npm run deploy:local` |
| Público sin código | `TROVIO_PRIVATE_ACCESS=false npm run deploy:local` |

Si omites la variable, los despliegues conservan el valor publicado. Si nunca se configuró, se exige el código. QA se mantiene privado. El código y la clave de firma permanecen en el secreto de Firebase `TROVIO_PILOT_GATE`.

En modo privado, las sesiones válidas pueden seguir entrando hasta su vencimiento. Para comprobar el cambio, abre una ventana privada sin sesión previa. Privacidad, términos y contacto siguen accesibles.

En modo público, las cuentas, el inventario y la administración conservan sus controles de acceso. Las suscripciones se gestionan por separado.
