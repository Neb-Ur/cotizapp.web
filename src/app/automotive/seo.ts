import { Meta, Title } from '@angular/platform-browser';

export const ROUTE_TITLES: Record<string, string> = {
  '/': 'Repuestos y desarmadurías en Chile',
  '/buscar': 'Busca repuestos para tu auto',
  '/repuestos': 'Busca repuestos para tu auto',
  '/negocios': 'Tiendas de repuestos y desarmadurías en Chile',
  '/publicar-mi-negocio': 'Publica tu desarmaduría o tienda de repuestos',
  '/publicidad':'Anuncia tu negocio en Trovio',
  '/contacto': 'Contacto y soporte',
  '/ayuda': 'Cómo encontrar repuestos',
  '/terminos-condiciones': 'Términos y condiciones',
  '/privacidad': 'Privacidad y datos personales',
  '/preguntas-frecuentes': 'Preguntas frecuentes',
  '/propiedad-intelectual': 'Fotos y derechos de contenido',
  '/login': 'Ingresa a tu cuenta',
  '/registro': 'Registra tu desarmaduría o tienda de repuestos',
  '/recuperar-clave': 'Recupera tu contraseña',
};

export function setPageMeta(
  document: Document,
  meta: Meta,
  title: Title,
  path: string,
  label: string,
  description: string,
) {
  const url = 'https://trovio.cl' + path.split(/[?#]/)[0];
  let canonical = document.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', url);
  title.setTitle(label + ' | Trovio');
  meta.updateTag({ name: 'description', content: description });
  meta.updateTag({ property: 'og:title', content: label });
  meta.updateTag({ property: 'og:description', content: description });
  meta.updateTag({ property: 'og:url', content: url });
  meta.updateTag({ name: 'twitter:title', content: label });
  meta.updateTag({ name: 'twitter:description', content: description });
}
