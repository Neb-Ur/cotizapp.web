# Search Console de Trovio

La conexión `trovio-search-console` es una herramienta local de consulta, independiente de la aplicación y del despliegue. Permite revisar las propiedades `sc-domain:trovio.cl` y `https://trovio.cl/`, sitemaps, rendimiento e inspección de URLs. Las credenciales permanecen fuera del repositorio.

El MVP publica su sitemap en `https://trovio.cl/sitemap.xml`, con fichas reales de piezas, autos y negocios. Las búsquedas y las rutas privadas llevan `noindex`; las rutas anteriores de construcción responden 410. No utilizar los antiguos ejemplos `/productos/*` como fichas vigentes.

Para una comprobación se puede solicitar: «Usa trovio-search-console para revisar la portada, el sitemap y una ficha automotriz publicada». Los resultados de inspección representan el último estado conocido por Google y no sustituyen la comprobación HTTP en vivo.

La instalación y autorización locales se administran desde la configuración de Codex. No incorporar clientes OAuth, tokens, credenciales ni copias de la instalación MCP a este proyecto. La aplicación no requiere una dependencia npm de Search Console.
