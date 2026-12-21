// Only these labels and public part UUIDs may leave the browser.
export const pageLabels: Record<string, string> = {
  inicio: 'Inicio',
  buscar: 'Búsqueda',
  repuestos: 'Catálogo',
  piezas: 'Fichas de repuestos',
  autos: 'Autos donantes',
  negocios: 'Directorio de negocios',
  negocio: 'Fichas de negocios',
  registro: 'Registro',
  'publicar-mi-negocio': 'Publicar mi negocio',
  ayuda: 'Ayuda',
  privacidad: 'Privacidad',
  contacto: 'Contacto',
  'terminos-condiciones': 'Términos',
  'propiedad-intelectual': 'Propiedad intelectual',
};
export const analyticsVersion = 'visits-v1';

export function publicPage(url: string) {
  const path = url.split(/[?#]/)[0].replace(/\/$/, '');
  if (!path) return { page: 'inicio' };
  const [, route, id] = path.split('/');
  if (
    route === 'piezas' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id || '')
  )
    return { page: route, part: id };
  if (route === 'negocios' && id) return { page: 'negocio' };
  if (route === 'autos' && id) return { page: 'autos' };
  if (path === '/preguntas-frecuentes') return { page: 'ayuda' };
  if (
    path === '/' + route &&
    Object.hasOwn(pageLabels, route) &&
    route !== 'piezas'
  )
    return { page: route };
  return null;
}
