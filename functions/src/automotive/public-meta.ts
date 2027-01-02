// Public copy shared by Express and Angular. Keep this module free of server imports.
export const descriptions: Record<string, string> = {
  '/': 'Busca repuestos por marca, modelo o nombre de la pieza. Consulta autos donantes y contacta directamente a desarmadurías y tiendas de Chile.',
  '/publicidad':'Promociona tu negocio automotriz en la portada de Trovio. Consulta disponibilidad por WhatsApp.',
  '/negocios': 'Encuentra desarmadurías y tiendas de repuestos por comuna y región. Revisa sus piezas publicadas y consulta disponibilidad directamente con el negocio.',
  '/publicar-mi-negocio': 'Registra tu tienda de repuestos o desarmaduría, confirma tu correo y completa el perfil del negocio para publicar piezas y autos donantes.',
  '/ayuda': 'Puedes buscar sin cuenta. Compara el modelo y año de tu auto y confirma la compatibilidad de la pieza con el negocio por teléfono o WhatsApp.',
  '/contacto': 'Contacta al equipo de Trovio para pedir ayuda con tu cuenta, una publicación o tus datos personales. Evita incluir contraseñas o datos bancarios.',
  '/privacidad': 'Consulta cómo Trovio trata los datos de cuenta, publicaciones y visitas, y cómo solicitar acceso o eliminación de tus datos.',
  '/terminos-condiciones': 'Revisa las condiciones de uso de Trovio, las reglas de publicación y las responsabilidades de los negocios y compradores.',
  '/propiedad-intelectual': 'Consulta las reglas para publicar fotografías de repuestos y cómo informar a Trovio sobre el uso de contenido sin autorización.',
};

// Exact placeholder labels only. Do not hide legitimate products like "lámpara de prueba".
export function placeholderLabel(name: string): boolean {
  const label = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ');
  return label === 'prueba' || label === 'desarmaduria de prueba';
}

// Static markup used before and after Angular starts. Never interpolate user data here.
export const catalogHero = `<section class="hero catalog-hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <span class="hero-kicker">Repuestos automotrices · Chile</span>
      <h1>Encuentra piezas <em>para tu auto</em></h1>
      <p>Busca por nombre o código OEM y consulta directamente con tiendas y desarmadurías.</p>
    </div>
  </div>
</section>`;
export const catalogOpening = catalogHero + `
  <section class="container search-wrap" role="status" aria-label="Cargando buscador">
    <div class="search-panel catalog-search search-preview" aria-hidden="true">
      <div class="search-main">¿Qué repuesto buscas?<div class="skeleton-block preview-input"></div></div>
      <span class="button">Buscar repuestos</span>
      <div class="filters"><div class="skeleton-block"></div><div class="skeleton-block"></div><div class="skeleton-block sort-filter"></div></div>
    </div>
  </section>`;
