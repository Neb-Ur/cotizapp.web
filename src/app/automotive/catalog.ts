import { InventorySelect } from './inventory-select';
import { catalogHero } from '../../../functions/src/automotive/public-meta';
import { StoreSeal } from './store-trust';
import { analyticsVersion } from './traffic-pages';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';
import { TerritoryFields } from './territory-fields';
import { vehicleMakes, vehicleModels } from './piece-fields';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, ClientError, slug, errorText } from './client';
import { AsyncPage, PartCard } from './shared';

@Component({
  standalone: true,
  imports: [InventorySelect, StoreSeal, TerritoryFields, CommonModule, FormsModule, RouterLink, PartCard],
  template: catalogHero + `
    <section class="container search-wrap">
      <form class="search-panel catalog-search" role="search" ngNativeValidate (ngSubmit)="search(1)">
        <label class="search-main">¿Qué repuesto buscas?
          <app-inventory-select label="¿Qué repuesto buscas?" inputName="q"
            placeholder="Ej. foco o código OEM" [maxLength]="160"
            [options]="suggestions()" [(value)]="filters.q" [searchField]="true" />
        </label>
        <button class="button" [disabled]="busy()">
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
          <label>Marca del vehículo
            <app-inventory-select label="Marca del vehículo" inputName="make"
              placeholder="Todas" [options]="makes()" [value]="filters.make"
              (valueChange)="setMake($event)" [searchField]="true" />
          </label>
          <label>Modelo
            <app-inventory-select label="Modelo" inputName="model"
              placeholder="Todos" [disabled]="!filters.make" [options]="models()"
              [(value)]="filters.model" [searchField]="true" />
          </label>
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
              <label>Origen<select name="source" [(ngModel)]="filters.source">
                <option value="">Todos</option><option value="trovio">Trovio</option><option value="external">Tienda externa</option>
              </select></label>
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
      </form>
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
    @if (resultsGrid().length || !showcase().length || hasMore()) {
      <section class="container section catalog-results" id="repuestos" tabindex="-1" aria-labelledby="results-title">
        <div class="section-heading">
          <div>
            <span class="eyebrow">Contacto directo con negocios</span>
            <h2 id="results-title">{{ applied.length ? 'Resultados de búsqueda' : 'Repuestos y autos en desarme' }}</h2>
          </div>
          <a routerLink="/negocios">Ver negocios →</a>
        </div>
        @if (applied.length) {
          <div class="applied" aria-label="Filtros aplicados">
            @for (filter of applied; track filter.key) {
              <button type="button" [attr.aria-label]="'Quitar ' + filter.label" (click)="removeApplied(filter.key)">
                {{ filter.label }} <span aria-hidden="true">×</span>
              </button>
            }
          </div>
        }
        @if (!busy() && !error() && resultsGrid().length) {
          <div class="catalog-tools">
            <div role="status" class="muted result-summary">
              @if (items().length) {
                <strong>{{ (page - 1) * pageSize + 1 }}–{{ (page - 1) * pageSize + items().length }}</strong>
                de {{ total() | number }} {{ total() === 1 ? 'producto' : 'productos' }}
              }
              @if (donors().length) {
                <div>{{ donors().length }} {{ donors().length === 1 ? 'auto en desarme' : 'autos en desarme' }} en esta página</div>
              }
            </div>
            <label>Por página
              <select aria-label="Productos por página" [ngModel]="pageSize" (ngModelChange)="resize($event)">
                @for (size of sizes; track size) { <option [ngValue]="size">{{ size }}</option> }
              </select>
            </label>
          </div>
        }
        @if (error()) {
          <div class="alert error" role="alert">
            {{ error() }} <button (click)="load()">Reintentar</button>
          </div>
        } @else if (busy()) {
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
        } @else if (!resultsGrid().length && !showcase().length) {
          <div class="empty catalog-empty">
            <div role="status">
              @if (page > 1) {
                <h3>Esta página ya no tiene resultados</h3>
                <button class="text-link" (click)="search(1)">Volver a la primera página</button>
              } @else if (applied.length) {
                <h3>Todavía no encontramos esa pieza</h3>
                <p>Sin coincidencias para esta búsqueda. Prueba otro nombre, el código OEM o quita un filtro.</p>
              } @else {
                <h3>Aún no hay repuestos publicados</h3>
                <p>Si necesitas una pieza, puedes enviar a Trovio la marca, el modelo y el año de tu auto por WhatsApp.</p>
              }
            </div>
            <p>Al enviar el mensaje por WhatsApp compartes tu número con el equipo de Trovio. La consulta no reserva una pieza.</p>
            <div class="actions">
              <a
                class="button"
                [href]="partRequest()"
                target="_blank"
                rel="noopener noreferrer"
                >Consultar a Trovio por WhatsApp</a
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
          </div>
        } @else {
          <details class="muted" style="margin-bottom: 1rem">
            <summary style="cursor:pointer">
              ¿Cómo se ordenan los resultados?
            </summary>
            <p>
              Damos prioridad a los negocios verificados. Dentro de cada grupo
              consideramos el código, los datos de la pieza y la variedad de
              negocios. Si ordenas por precio, prevalece ese orden.
              <a routerLink="/terminos-condiciones">Ver condiciones</a>
            </p>
          </details>
          <div class="card-grid catalog-grid">
            @for (entry of resultsGrid(); track entry.key) {
              @if (entry.car; as auto) {
                <a class="donor-card catalog-car"
                  [routerLink]="['/autos', auto.id, slug(auto.make + ' ' + auto.model + ' ' + auto.year)]">
                  <div class="car-photo"><div class="photo-seals"><store-seal [overlay]="true" [verified]="auto.verified" [founder]="!!auto.founder" [compact]="true" /></div>
                    @if (auto.thumbnail_url) {
                      <img [src]="auto.thumbnail_url" alt="" loading="lazy" />
                    } @else {
                      <img src="/assets/icons/car.svg" class="car-icon" alt="" />
                    }
                    <span>En desarme</span>
                  </div>
                  <div class="car-body">
                    @if (auto.demo) { <span class="pill demo-label">DEMO · Auto de ejemplo</span> }
                    <h3>{{ auto.make }} {{ auto.model }} {{ auto.year }}</h3>
                    @if (auto.engine) { <p>{{ auto.engine }}</p> }
                    <strong>{{ auto.part_count }} {{ auto.part_count === 1 ? 'pieza publicada' : 'piezas publicadas' }}</strong>
                    <p>{{ auto.business_name }} · {{ auto.commune }}</p>

                    <span class="car-action">{{ auto.part_count ? 'Ver piezas' : 'Consultar al negocio' }} →</span>
                  </div>
                </a>
              } @else {
                <auto-part-card [part]="entry.part" [compact]="true" />
              }
            }
          </div>
          @if (page > 1 || hasMore()) {
          <nav class="pagination catalog-pages" aria-label="Páginas de repuestos">
            <div class="page-buttons">
              <button class="page-number" aria-label="Primera página" [disabled]="page === 1" (click)="search(1, true)">«</button>
              <button class="page-number" aria-label="Página anterior" [disabled]="page === 1" (click)="search(page - 1, true)">‹</button>
              @for (n of pages(); track n) {
                <button class="page-number" [class.current]="n === page"
                  [attr.aria-current]="n === page ? 'page' : null" [attr.aria-label]="'Página ' + n"
                  (click)="search(n, true)">{{ n }}</button>
              }
              <button class="page-number" aria-label="Página siguiente" [disabled]="!hasMore()" (click)="search(page + 1, true)">›</button>
              <button class="page-number" aria-label="Última página" [disabled]="!hasMore()" (click)="search(totalPages(), true)">»</button>
            </div>
            <form ngNativeValidate class="page-jump" (ngSubmit)="goTo(target.valueAsNumber)">
              <label>Página <input #target type="number" inputmode="numeric" aria-label="Ir a la página"
                min="1" [max]="totalPages()" required [value]="page" /></label>
              de {{ totalPages() }}
              <button type="submit" class="button secondary">Ir</button>
            </form>
          </nav>
          }
        }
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
  // Preserve part ranking and insert each source car once, next to its first hit.
  readonly resultsGrid = computed(() => {
    const cars = new Map(this.donors().map(car => [car.id, car]));
    const grid: { key: string; part?: any; car?: any }[] = [];
    for (const part of this.items()) {
      grid.push({ key: 'part-' + part.id, part });
      const car = cars.get(part.donor?.id);
      if (car) {
        grid.push({ key: 'car-' + car.id, car });
        cars.delete(car.id);
      }
    }
    for (const car of cars.values()) grid.push({ key: 'car-' + car.id, car });
    return grid;
  });
  hasMore = signal(false);
  readonly sizes = [12, 24, 48, 96];
  pageSize = 24;
  total = signal(0);
  totalPages = signal(1);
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
  suggestions(): string[] {
    return [...new Set<string>(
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
    )];
  }
  partRequest() {
    const { q, make, model, year, condition, region, commune, city } =
      this.submitted;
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
    const count = Math.min(3, this.totalPages());
    const start = Math.max(1, Math.min(this.page - 1, this.totalPages() - count + 1));
    return Array.from({ length: count }, (_, i) => start + i);
  }
  resize(size: number) {
    this.pageSize = size;
    this.search(1, true);
  }
  goTo(page: number) {
    if (Number.isInteger(page) && page >= 1 && page <= this.totalPages()) this.search(page, true);
  }
  setMake(make: string) {
    if (make !== this.filters.make) this.filters.model = '';
    this.filters.make = make;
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
      'source', 'condition',
      'region',
      'city',
      'commune',
      'minPrice',
      'maxPrice',
    ].some((key) => this.filters[key] !== '' && this.filters[key] != null);
  }
  applied: {key: string; label: string}[] = [];
  private submitted: Record<string, string> = {};
  removeApplied(key: string) {
    this.relax(key);
  }
  relax(key: string) {
    this.filters = { ...this.submitted };
    if (key === 'make') this.filters.model = '';
    if (key === 'commune') this.filters.city = '';
    if (key === 'region') this.filters.commune = this.filters.city = '';
    this.filters[key] = '';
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
        'source', 'condition',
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
      this.filters.q = String(this.filters.q).trim();
      this.submitted = { ...this.filters };
      const labels: Record<string, string> = {
        q: 'Pieza', make: 'Marca', model: 'Modelo', year: 'Año', source: 'Origen', condition: 'Condición',
        region: 'Región', city: 'Ciudad', commune: 'Comuna', minPrice: 'Desde $', maxPrice: 'Hasta $',
        storeId: 'Negocio seleccionado', donorId: 'Auto seleccionado',
      };
      this.applied = Object.entries(labels).filter(([key]) => this.submitted[key])
        .map(([key, label]) => ({ key, label: key.endsWith('Id') ? label :
          label + ' ' + (key==='source' ? (this.submitted[key]==='external'?'Tienda externa':'Trovio') : String(this.submitted[key]).replaceAll('_', ' ')) }));
      const size = Number(params['pageSize']);
      this.pageSize = this.sizes.includes(size) ? size : 24;
      const page = Number(params['page']);
      this.page = Number.isSafeInteger(page) && page > 0 ? page : 1;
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
    this.showcase.set([]);
    this.donors.set([]);
    this.error.set('');
    try {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries({
        ...this.submitted,
        page: this.page,
        pageSize: this.pageSize,
        rotation: this.rotation,
      }))
        if (value !== '' && value != null) query.set(key, String(value));
      if (query.has('minPrice') && query.has('maxPrice') && Number(query.get('minPrice')) > Number(query.get('maxPrice')))
        throw new ClientError('El precio mínimo debe ser menor o igual al máximo.');
      const home =
        this.route.snapshot?.routeConfig?.path === '' &&
        this.page === 1 &&
        !Object.values(this.submitted).some(Boolean);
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
      this.donors.set(query.has('donorId') ? [] : result.donors ?? []);
      this.page = result.page ?? this.page;
      this.total.set(result.total ?? result.items.length);
      this.totalPages.set(result.totalPages ?? this.page + Number(!!result.hasMore));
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
    const filters = paginating ? this.submitted : this.filters;
    void this.router.navigate(['/buscar'], {
      fragment: 'repuestos',
      queryParams: {
        ...filters,
        q: String(filters.q || '').trim(),
        page,
        pageSize: this.pageSize,
        rotation: paginating ? this.rotation : this.newRotation(),
      },
    });
  }
  clear() {
    this.filters = {};
    this.search(1);
  }
}
