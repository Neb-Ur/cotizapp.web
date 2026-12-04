import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, QuoteDraft, slug } from './client';
import { AsyncPage, PartCard } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PartCard],
  template: `
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="pill">Repuestos · Santiago</span>
          <h1>
            La pieza que buscas.<br /><em>Más opciones para encontrarla.</em>
          </h1>
          <p>
            Encuentra repuestos de desarmadurías y tiendas verificadas. O
            consulta varias piezas con una sola solicitud.
          </p>
          <a class="text-link light" routerLink="/mi-lista"
            >¿Necesitas varias piezas? Arma tu cotización →</a
          >
        </div>
        <div class="hero-note">
          <span class="hero-symbol">T.</span
          ><strong>Tu auto tiene otra oportunidad.</strong
          ><span>Busca. Consulta. Coordina con el negocio.</span>
        </div>
      </div>
    </section>
    <section class="container search-wrap">
      <form class="search-panel" (ngSubmit)="search(1)">
        <label class="search-main"
          >¿Qué repuesto buscas?<input
            type="search"
            name="q"
            [(ngModel)]="filters.q"
            placeholder="Alternador, farol Yaris o código OEM"
            maxlength="160" /></label
        ><button class="button" [disabled]="busy()">Buscar repuestos</button>
        <div class="filters">
          <label
            >Marca del vehículo<input
              name="make"
              [(ngModel)]="filters.make"
              placeholder="Ej. Toyota"
              list="makes" /></label
          ><label
            >Modelo<input
              name="model"
              [(ngModel)]="filters.model"
              placeholder="Ej. Yaris" /></label
          ><label
            >Año<input
              name="year"
              type="number"
              min="1886"
              [max]="maxYear"
              [(ngModel)]="filters.year"
              placeholder="Todos"
          /></label>
          <label
            >Sistema<select name="system" [(ngModel)]="filters.system">
              <option value="">Todos</option>
              @for (system of client.config()?.systems || []; track system) {
                <option>{{ system }}</option>
              }
            </select></label
          ><label
            >Condición<select name="condition" [(ngModel)]="filters.condition">
              <option value="">Todas</option>
              <option value="usado">Usado</option>
              <option value="nuevo">Nuevo</option>
              <option value="reacondicionado">Reacondicionado</option>
              <option value="para_reparar">Para reparar</option>
            </select></label
          ><label
            >Ordenar<select name="sort" [(ngModel)]="filters.sort">
              <option value="">Relevancia</option>
              <option value="price">Precio menor</option>
            </select></label
          ><label
            >Disponibilidad<select
              name="availability"
              [(ngModel)]="filters.availability"
            >
              <option value="">Todas las publicadas</option>
              <option value="confirmada">Confirmada recientemente</option>
            </select></label
          >
          @if (filters.storeId) {
            <p class="filter-chip">
              Catálogo de un negocio
              <button type="button" (click)="filters.storeId = ''; search(1)">
                Quitar filtro
              </button>
            </p>
          }
          <button class="text-link" type="button" (click)="clear()">
            Limpiar filtros
          </button>
        </div>
      </form>
      <datalist id="makes">
        @for (make of makes; track make) {
          <option [value]="make"></option>
        }
      </datalist>
    </section>
    <section class="container section">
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
        <p role="status" class="empty">Buscando repuestos…</p>
      } @else if (!items().length) {
        <div class="empty">
          <h3>Todavía no encontramos esa pieza</h3>
          <p>
            Puede estar en un auto que aún no tiene todas sus piezas publicadas.
            Descríbela y consulta a los negocios.
          </p>
          <a class="button" routerLink="/mi-lista" (click)="prepare()"
            >Cotizar lo que necesito</a
          >
        </div>
      } @else {
        <div class="card-grid">
          @for (part of items(); track part.id) {
            <auto-part-card [part]="part" />
          }
        </div>
        <nav class="pagination" aria-label="Páginas de repuestos">
          @if (page > 1) {
            <button class="button secondary" (click)="search(page - 1)">
              Anterior
            </button>
          }
          <span>Página {{ page }}</span>
          @if (hasMore()) {
            <button class="button secondary" (click)="search(page + 1)">
              Siguiente
            </button>
          }
        </nav>
      }
    </section>
    @if (donors().length) {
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
              <h3>{{ auto.make }} {{ auto.model }}</h3>
              <strong
                >{{ auto.year }}
                <span class="muted">{{ auto.engine }}</span></strong
              >
              <p>{{ auto.business_name }} · {{ auto.commune }}</p>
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
      <a class="button" routerLink="/publicar-mi-negocio"
        >Solicitar incorporación</a
      >
    </section>
  `,
})
export class CatalogPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  draft = inject(QuoteDraft);
  route = inject(ActivatedRoute);
  router = inject(Router);
  items = signal<any[]>([]);
  donors = signal<any[]>([]);
  hasMore = signal(false);
  page = 1;
  maxYear = new Date().getFullYear() + 1;
  filters: any = {
    q: '',
    make: '',
    model: '',
    year: '',
    system: '',
    condition: '',
    sort: '',
    availability: '',
    storeId: '',
  };
  slug = slug;
  makes = [
    'Toyota',
    'Hyundai',
    'Kia',
    'Chevrolet',
    'Nissan',
    'Suzuki',
    'Peugeot',
    'Citroën',
    'Renault',
    'Volkswagen',
    'Ford',
    'Mazda',
    'Honda',
    'Mitsubishi',
    'Subaru',
    'Mahindra',
  ];
  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      this.filters = {
        q: '',
        make: '',
        model: '',
        year: '',
        system: '',
        condition: '',
        sort: '',
        availability: '',
        storeId: '',
        ...params,
      };
      this.page = Number(params['page']) || 1;
      if (typeof window !== 'undefined') void this.load();
    });
  }
  async load() {
    await this.task(async () => {
      await this.client.loadConfig();
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries({
        ...this.filters,
        page: this.page,
      }))
        if (value) query.set(key, String(value));
      const result = await this.client.request('/catalog?' + query);
      this.items.set(result.items);
      this.donors.set(result.donors);
      this.hasMore.set(result.hasMore);
      this.client.event('search');
    });
  }
  search(page: number) {
    void this.router.navigate(['/buscar'], {
      queryParams: { ...this.filters, page },
    });
  }
  clear() {
    this.filters = {};
    this.search(1);
  }
  prepare() {
    if (!this.draft.value().lines.length) this.draft.add();
    if (this.filters.q) this.draft.value().lines.at(-1).name = this.filters.q;
    for (const key of ['make', 'model', 'year'])
      if (this.filters[key])
        this.draft.value().vehicle[key] = this.filters[key];
    this.draft.persist();
  }
}
