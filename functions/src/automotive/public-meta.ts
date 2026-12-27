// Public copy shared by Express and Angular. Keep this module free of server imports.
export const descriptions: Record<string, string> = {
  '/': 'Busca repuestos por marca, modelo o nombre de la pieza. Consulta autos donantes y contacta directamente a desarmadurías y tiendas de Chile.',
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
