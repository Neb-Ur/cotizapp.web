import { StoreSeal } from './store-trust';
import { analyticsVersion } from './traffic-pages';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';
import { TerritoryFields } from './territory-fields';
import { vehicleMakes, vehicleModels } from './piece-fields';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, slug, errorText } from './client';
import { AsyncPage, PartCard } from './shared';

@Component({
  standalone: true,
  imports: [StoreSeal, TerritoryFields, CommonModule, FormsModule, RouterLink, PartCard],
  template: `
    <section class="hero catalog-hero">
      <div class="container hero-grid">
        <div>
          <span class="pill">Repuestos · Chile</span>
          <h1>La pieza que buscas,<br /><em>en un solo lugar.</em></h1>
          <p>
            Compara repuestos y contacta directamente a tiendas y desarmadurías. Te recomendamos preferir negocios verificados por Trovio.
          </p>
          <a class="publish-cta" routerLink="/publicar-mi-negocio"
            >Publica tu negocio <span aria-hidden="true">→</span></a
          >
        </div>
      </div>
    </section>
    <section class="container search-wrap">
      <form class="search-panel catalog-search" (ngSubmit)="search(1)">
        <label class="search-main"
          >¿Qué repuesto buscas?<input
            type="search"
            name="q"
            list="part-suggestions"
            autocomplete="off"
            [(ngModel)]="filters.q"
            placeholder="Pieza o código OEM"
            maxlength="160" /></label
        ><datalist id="part-suggestions">
          @for (term of suggestions(); track term) {
            <option [value]="term"></option>
          }</datalist
        ><button class="button" [disabled]="busy()">
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <circle cx="10.5" cy="10.5" r="7.5" />
            <path d="M16 16l5 5" />
          </svg>
          Buscar repuestos
        </button>
        <div class="filters">
          <label
            >Marca del vehículo<select
              name="make"
              [(ngModel)]="filters.make"
              (ngModelChange)="filters.model = ''"
            >
              <option value="">Todas</option>
              @for (make of makes(); track make) {
                <option [value]="make">{{ make }}</option>
              }
            </select></label
          >
          <label
            >Modelo<select
              name="model"
              [(ngModel)]="filters.model"
              [disabled]="!filters.make"
            >
              <option value="">Todos</option>
              @for (model of models(); track model) {
                <option [value]="model">{{ model }}</option>
              }
            </select></label
          >
          <label class="sort-filter"
            >Ordenar<select name="sort" [(ngModel)]="filters.sort">
              <option value="">Más recientes</option>
              <option value="price">Precio menor</option>
              <option value="price_desc">Precio mayor</option>
            </select></label
          >
        </div>
        <div class="filter-actions">
          <details [open]="advanced()">
            <summary>Más filtros</summary>
            <div class="filters">
              <label
                >Año del vehículo<input
                  name="year"
                  type="number"
                  min="1886"
                  [max]="maxYear"
                  [(ngModel)]="filters.year"
                  placeholder="Todos"
              /></label>
              <label
                >Condición<select
                  name="condition"
                  [(ngModel)]="filters.condition"
                >
                  <option value="">Todas</option>
                  <option value="nuevo">Nuevo</option>
                  <option value="buen_estado">Buen estado</option>
                  <option value="en_desarme">En desarme</option>
                  <option value="con_detalles">Con detalles</option>
                  <option value="para_reparar">Para reparar o repuestos</option>
                </select></label
              >
              <territory-fields [model]="filters" [filter]="true" />
              <label
                >Precio mínimo CLP<input
                  name="minPrice"
                  type="number"
                  min="0"
                  max="2000000000"
                  [(ngModel)]="filters.minPrice"
                  placeholder="Sin mínimo"
              /></label>
              <label
                >Precio máximo CLP<input
                  name="maxPrice"
                  type="number"
                  min="0"
                  max="2000000000"
                  [(ngModel)]="filters.maxPrice"
                  placeholder="Sin máximo"
              /></label>
            </div>
            <p class="muted">
              El año corresponde al vehículo informado; no garantiza
              compatibilidad. El rango de precios excluye piezas «Consultar
              precio».
            </p>
            <button type="submit" class="button" [disabled]="busy()">
              Aplicar filtros
            </button>
          </details>
          <button class="text-link" type="button" (click)="clear()">
            Limpiar filtros
          </button>
        </div>
        @if (filters.storeId || filters.donorId) {
          <p class="filter-chip">
            {{
              filters.donorId ? 'Piezas de un auto' : 'Catálogo de un negocio'
            }}
            <button type="button" (click)="removeScope()">Quitar filtro</button>
          </p>
        }
      </form>
      <nav class="popular-parts" aria-label="Categorías populares">
        <strong>Más buscados</strong>
        @for (term of popular; track term) {
          <a
            routerLink="/buscar"
            [queryParams]="{ q: term }"
            [class.chosen]="filters.q === term"
            >{{ term }}</a
          >
        }
      </nav>
    </section>
    @if (showcase().length) {
      <section class="container section" aria-label="Destacados de portada">
        <div class="section-heading">
          <div>
            <span class="eyebrow">Selección rotativa · Promocionados</span>
            <h2>Destacados de portada</h2>
          </div>
        </div>
        <div class="card-grid catalog-grid">
          @for (part of showcase(); track part.id) {
            <auto-part-card [part]="part" [compact]="true" />
          }
        </div>
      </section>
    }
    @if (items().length || !showcase().length || hasMore()) {
      <section class="container section catalog-results" id="repuestos">
        <div class="section-heading">
          <div>
            <span class="eyebrow">Inventario real, contacto directo</span>
            <h2>Repuestos publicados</h2>
          </div>
          <a routerLink="/negocios">Ver negocios →</a>
        </div>
        @if (error()) {
          <div class="alert error" role="alert">
            {{ error() }} <button (click)="load()">Reintentar</button>
          </div>
        }
        @if (busy()) {
          <div role="status" aria-live="polite" aria-label="Cargando repuestos">
            <span class="loading-sr-only">Cargando repuestos…</span>
            <div class="card-grid catalog-grid" aria-hidden="true">
              @for (card of skeletonCards; track card) {
                <div class="part-card product-skeleton">
                  <div class="skeleton-image skeleton-block"></div>
                  <div class="skeleton-body">
                    <div class="skeleton-block skeleton-title"></div>
                    <div class="skeleton-block skeleton-line"></div>
                    <div class="skeleton-block skeleton-price"></div>
                    <div class="skeleton-block skeleton-line"></div>
                  </div>
                </div>
              }
            </div>
          </div>
        } @else if (!items().length && !showcase().length) {
          <div class="empty">
            <h3>Todavía no encontramos esa pieza</h3>
            <p>
              Puede estar en un auto que aún no tiene todas sus piezas
              publicadas. Envía tu solicitud a Trovio por WhatsApp e incluye los
              datos del vehículo.
            </p>
            <div class="actions">
              <a
                class="button"
                [href]="partRequest()"
                target="_blank"
                rel="noopener noreferrer"
                >Solicitar un repuesto</a
              >
              @if (filters.year) {
                <button class="button secondary" (click)="relax('year')">
                  Buscar sin el año
                </button>
              }
              @if (filters.city) {
                <button class="button secondary" (click)="relax('city')">
                  Buscar en todas las ciudades
                </button>
              }
              @if (filters.region) {
                <button class="button secondary" (click)="relax('region')">
                  Buscar en todo Chile
                </button>
              }
              @if (filters.commune) {
                <button class="button secondary" (click)="relax('commune')">
                  Buscar en todas las comunas
                </button>
              }
            </div>
            <p><a href="/demo-repuestos">Probar con repuestos de ejemplo</a></p>
          </div>
        } @else {
          <details class="muted" style="margin-bottom: 1rem">
            <summary style="cursor:pointer">
              ¿Cómo se ordenan los resultados?
            </summary>
            <p>
              Primero buscamos códigos exactos y coincidencias en los datos de
              la pieza. Entre resultados similares rotamos los negocios según su
              plan y exposición reciente. Hasta cuatro de las primeras veinte
              piezas pueden ser patrocinadas. Ordena por precio para quitar esa
              prioridad.
              <a routerLink="/terminos-condiciones">Ver condiciones</a>
            </p>
          </details>
          <div class="card-grid catalog-grid">
            @for (part of items(); track part.id) {
              <auto-part-card [part]="part" [compact]="true" />
            }
          </div>
          <nav class="pagination" aria-label="Páginas de repuestos">
            @if (page > 1) {
              <button class="button secondary" (click)="search(page - 1, true)">
                Anterior
              </button>
            }
            @for (number of pages(); track number) {
              <button
                class="page-number"
                [class.current]="number === page"
                [attr.aria-current]="number === page ? 'page' : null"
                [attr.aria-label]="'Página ' + number"
                [disabled]="busy()"
                (click)="search(number, true)"
              >
                {{ number }}
              </button>
            }
            @if (hasMore()) {
              <button class="button secondary" (click)="search(page + 1, true)">
                Siguiente →
              </button>
            }
          </nav>
        }
      </section>
    }
    @if (
      (filters.q || filters.make || filters.model || filters.donorId) &&
      donors().length &&
      !filters.condition &&
      !filters.minPrice &&
      !filters.maxPrice
    ) {
      <section class="container section">
        <div class="section-heading">
          <div>
            <span class="eyebrow">Más piezas por consultar</span>
            <h2>Autos donantes</h2>
            <p>Consulta por piezas que aún no aparecen en el catálogo.</p>
          </div>
        </div>
        <div class="card-grid">
          @for (auto of donors(); track auto.id) {
            <a
              class="donor-card"
              [routerLink]="[
                '/autos',
                auto.id,
                slug(auto.make + ' ' + auto.model + ' ' + auto.year),
              ]"
            >
              @if (auto.thumbnail_url) {
                <img
                  class="donor-photo"
                  [src]="auto.thumbnail_url"
                  [alt]="'Auto donante ' + auto.make + ' ' + auto.model"
                  loading="lazy"
                />
              }
              <span class="pill muted">Auto donante</span>
              <store-seal [verified]="auto.verified" />
              <h3>{{ auto.make }} {{ auto.model }}</h3>
              <strong
                >{{ auto.year }}
                <span class="muted">{{ auto.engine }}</span></strong
              >
              <p>
                {{ auto.business_name }} · {{ auto.commune }} ·
                {{ auto.city }} · {{ auto.region }}
              </p>
              <span
                >{{ auto.part_count }} piezas publicadas · Consultar otras
                →</span
              ></a
            >
          }
        </div>
      </section>
    }
    <section class="container callout">
      <div>
        <h2>¿Tienes una desarmaduría o repuestera?</h2>
        <p>
          Publica tus autos y piezas, y recibe consultas de personas que los
          necesitan.
        </p>
      </div>
      <a class="button" routerLink="/publicar-mi-negocio">Crear mi negocio</a>
    </section>
  `,
})
export class CatalogPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  route = inject(ActivatedRoute);
  router = inject(Router);
  items = signal<any[]>([]);
  showcase = signal<any[]>([]);
  donors = signal<any[]>([]);
  hasMore = signal(false);
  page = 1;
  private rotation = '';
  private newRotation() {
    return (
      Date.now() + '-' + crypto.getRandomValues(new Uint32Array(2)).join('-')
    );
  }
  private async results(path: string, home: boolean) {
    if (!home) {
      try {
        await this.client.ready();
        const profile = this.client.profile();
        if (
          localStorage.getItem('trovio.analytics') === analyticsVersion &&
          !profile?.admin &&
          (!this.client.user() || profile) &&
          !/bot|crawler|spider/i.test(navigator.userAgent)
        ) {
          return await this.client.request(path, 'POST', {
            consent: analyticsVersion,
            exclude: profile?.store?.id,
          });
        }
      } catch {
        /* A storage or analytics failure must not prevent searching. */
      }
    }
    return this.client.request(path);
  }
  maxYear = new Date().getFullYear() + 1;
  filters: any = {};
  slug = slug;
  readonly popular = [
    'Motor',
    'Foco',
    'Parachoques',
    'Espejo',
    'Radiador',
    'Caja de cambios',
    'Alternador',
    'Puerta',
  ];
  suggestions() {
    return new Set(
      [...this.items(), ...this.showcase()]
        .flatMap((p) => [p.name, p.partNumber])
        .filter(Boolean)
        .concat(
          this.popular,
          Object.values(this.client.config()?.suggestions || {}).flat(),
          [
            'Foco delantero',
            'Foco trasero',
            'Espejo lateral',
            'Puerta delantera',
            'Disco de freno',
            'Amortiguador',
            'Embrague',
            'Capó',
            'Bomba de agua',
            'Catalítico',
            'Motor de partida',
            'Pastillas de freno',
          ],
        ),
    );
  }
  partRequest() {
    const { q, make, model, year, condition, region, commune, city } =
      this.filters;
    return (
      LEGAL_IDENTITY.whatsappUrl +
      '?text=' +
      encodeURIComponent(
        [
          'Hola Trovio, busco un repuesto:',
          q || '[nombre o código OEM]',
          make,
          model,
          year,
          condition,
          commune,
          city,
          region,
        ]
          .filter(Boolean)
          .join(' '),
      )
    );
  }
  readonly skeletonCards = [0, 1, 2, 3, 4, 5, 6, 7];
  constructor() {
    super();
    this.busy.set(true);
  }
  private loadSequence = 0;
  pages() {
    const last = this.page + (this.hasMore() ? 1 : 0);
    return Array.from(
      { length: Math.min(last, 5) },
      (_, i) => Math.max(1, this.page - 3) + i,
    ).filter((number) => number <= last);
  }
  makes() {
    return vehicleMakes(this.client.config());
  }
  models() {
    return vehicleModels(this.client.config(), this.filters.make);
  }
  advanced() {
    return [
      'year',
      'condition',
      'region',
      'city',
      'commune',
      'minPrice',
      'maxPrice',
    ].some((key) => this.filters[key] !== '' && this.filters[key] != null);
  }
  relax(key: string) {
    if (key === 'region') this.filters.commune = this.filters.city = '';
    this.filters[key] = '';
    this.search(1);
  }
  removeScope() {
    this.filters.storeId = '';
    this.filters.donorId = '';
    this.search(1);
  }
  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      this.filters = {};
      for (const key of [
        'q',
        'make',
        'model',
        'year',
        'condition',
        'region',
        'city',
        'commune',
        'minPrice',
        'maxPrice',
        'sort',
        'storeId',
        'donorId',
      ])
        this.filters[key] = params[key] ?? '';
      this.page = Number(params['page']) || 1;
      if (typeof window !== 'undefined') {
        this.rotation =
          params['rotation'] ||
          window.history.state?.searchRotation ||
          this.newRotation();
        void this.load();
      }
    });
  }
  async load() {
    const seq = ++this.loadSequence;
    this.busy.set(true);
    this.error.set('');
    try {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries({
        ...this.filters,
        page: this.page,
        rotation: this.rotation,
      }))
        if (value !== '' && value != null) query.set(key, String(value));
      const home =
        this.route.snapshot?.routeConfig?.path === '' &&
        this.page === 1 &&
        !Object.values(this.filters).some(Boolean);
      const [, result, promoted] = await Promise.all([
        this.client.loadConfig(true),
        this.results('/catalog?' + query, home),
        home
          ? this.client
              .request(
                '/catalog?showcase=1&rotation=' +
                  encodeURIComponent(this.rotation),
              )
              .catch(() => null)
          : null,
      ]);
      if (seq !== this.loadSequence) return;
      this.rotation = result.rotation || this.rotation;
      window.history.replaceState(
        { ...window.history.state, searchRotation: this.rotation },
        '',
      );
      const highlights = promoted?.items?.filter((p: any) => p.featured) ?? [];
      this.showcase.set(highlights);
      this.items.set(
        result.items.filter(
          (p: any) => !highlights.some((h: any) => h.id === p.id),
        ),
      );
      this.donors.set(result.donors);
      this.hasMore.set(result.hasMore);
      this.client.event('search');
    } catch (error) {
      if (seq === this.loadSequence) {
        this.error.set(errorText(error));
        this.items.set([]);
        this.showcase.set([]);
        this.donors.set([]);
      }
    } finally {
      if (seq === this.loadSequence) this.busy.set(false);
    }
  }
  search(page: number, paginating = false) {
    void this.router.navigate(['/buscar'], {
      queryParams: {
        ...this.filters,
        page,
        rotation: paginating ? this.rotation : this.newRotation(),
      },
    });
  }
  clear() {
    this.filters = {};
    this.search(1);
  }
}
