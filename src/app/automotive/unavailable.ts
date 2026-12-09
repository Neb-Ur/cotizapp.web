import { Component, inject, RESPONSE_INIT } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
@Component({
  standalone: true,
  imports: [RouterLink],
  template: `<section class="container section empty">
    <span class="eyebrow">Trovio</span>
    <h1>
      {{
        retired ? 'La sección anterior fue retirada' : 'Página no encontrada'
      }}
    </h1>
    <p>
      {{
        retired
          ? 'Trovio ahora conecta compradores con desarmadurías y tiendas de repuestos. Puedes consultar información histórica mediante soporte.'
          : 'Revisa el enlace o vuelve al buscador para encontrar la pieza que necesitas.'
      }}
    </p>
    <div class="actions">
      <a class="button" routerLink="/buscar">Buscar repuestos</a
      ><a class="button secondary" routerLink="/contacto">Contactar a Trovio</a>
    </div>
  </section>`,
})
export class UnavailablePage {
  private route = inject(ActivatedRoute);
  retired =
    /^(mi-lista|mis-solicitudes|mi-negocio\/cotizaciones|admin\/solicitudes)(\/|$)/.test(
      this.route.snapshot.url.map((segment) => segment.path).join('/'),
    ) ||
    /^(maestros|ferreterias|dashboard|productos|categorias|familias|marcas|cotizaciones)$/.test(
      this.route.snapshot.url[0]?.path || '',
    );
  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = this.retired ? 410 : 404;
    inject(Meta).updateTag({ name: 'robots', content: 'noindex,follow' });
  }
}
