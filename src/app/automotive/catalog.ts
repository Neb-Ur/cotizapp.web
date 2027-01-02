import {partCategories} from '../../../functions/src/automotive/part-categories';
import { Campaigns,adConsent } from './advertising';
import { MobileMarket } from './mobile-market';
import { UiIcon } from './ui-icon';
import {CatalogPager,catalogSizes} from './catalog-pager';
import { InventorySelect } from './inventory-select';
import { catalogHero } from '../../../functions/src/automotive/public-meta';
import { StoreSeal } from './store-trust';
import { analyticsVersion } from './traffic-pages';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';
import { TerritoryFields } from './territory-fields';
import { vehicleMakes, vehicleModels, normalized } from './piece-fields';
import { Component, computed, effect, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, ClientError, slug, errorText } from './client';
import { AsyncPage, PartCard } from './shared';

@Component({
  standalone: true,
  imports: [Campaigns, UiIcon, CatalogPager,InventorySelect, StoreSeal, TerritoryFields, CommonModule, FormsModule, RouterLink, PartCard],
  template: `@if(!market.mobile()){`+catalogHero+`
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
              <option value="">Relevancia</option><option value="recent">Más recientes</option>
              <option value="price">Precio menor</option>
              <option value="price_desc">Precio mayor</option>
            </select></label
          >
        </div>
        <div class="filter-actions">
          <details [open]="advanced()">
            <summary><tv-icon name="filter" /> Más filtros</summary>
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
                  <option value="nuevo">Nuevo</option><option value="sin_informar">Sin informar</option>
                  <option value="buen_estado">Buen estado</option>
                  <option value="en_desarme">En desarme</option>
                  <option value="con_detalles">Con detalles</option>
                  <option value="para_reparar">Para reparar o repuestos</option>
                </select></label
              >
              <label>Origen<select name="source" [(ngModel)]="filters.source">
                <option value="">Todos</option><option value="trovio">Trovio</option><option value="external">Tienda indexada</option>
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
              La ubicación corresponde a la tienda. Confirma el stock antes de ir. El año informado no garantiza
              compatibilidad. El rango de precios excluye piezas «Consultar
              precio».
            </p>
            <button type="submit" class="button" [disabled]="busy()">
              Aplicar filtros
            </button>
          </details>
          <button class="text-link" type="button" (click)="clear()">
            <tv-icon name="clear" /> Limpiar filtros
          </button>
        </div>
      </form>
    </section>
    }@else{
      <section class="market-search market-home">
        @if(home()){<h1>Tu próximo repuesto, en un solo lugar.</h1>}
        <form role="search" (ngSubmit)="search(1)">
            <div class="search-modes"><strong>Buscar repuestos</strong>
              <button type="button" (click)="market.open('ai')"><tv-icon name="spark"/>Búsqueda IA</button>
            </div>
          <app-inventory-select label="Buscar repuestos" inputName="q" placeholder="Repuesto o código OEM"
            [maxLength]="160" [options]="suggestions()" [(value)]="filters.q" [searchField]="true"/>
          <button type="submit" class="button" aria-label="Buscar repuestos"><tv-icon name="search"/></button>
        </form>
      </section>
      <div class="market-filters">
        <button (click)="openPanel(panel,'Filtros')"><tv-icon name="filter"/>Filtros @if(advanced()){·}</button>
        <button (click)="openPanel(panel,'Mi vehículo')"><span>{{filters.make || 'Mi vehículo'}} {{filters.model}}</span><tv-icon name="down"/></button>
        <button aria-label="Ordenar" (click)="openPanel(panel,'Ordenar')" [class.active-sort]="filters.sort"><tv-icon name="sort"/></button>
      </div>
      <dialog #panel class="market-sheet" aria-labelledby="panel-title" (cancel)="filters=backup" (click)="$event.target===panel ? cancelPanel(panel) : null">
        <form class="sheet-body" ngNativeValidate (ngSubmit)="panel.close();search(1)">
          <div class="market-heading"><h2 id="panel-title">{{section}}</h2>
            <button type="button" aria-label="Cerrar" (click)="cancelPanel(panel)"><tv-icon name="close"/></button>
          </div>
          @switch(section){
            @case('Mi vehículo'){
              <label>Marca<select name="make" [ngModel]="filters.make" (ngModelChange)="setMake($event)">
                <option value="">Todas</option>@for(m of makes();track m){<option [value]="m">{{m}}</option>}
              </select></label>
              <label>Modelo<select name="model" [(ngModel)]="filters.model" [disabled]="!filters.make">
                <option value="">Todos</option>@for(m of models();track m){<option [value]="m">{{m}}</option>}
              </select></label>
              <label>Año<input type="number" name="year" min="1886" [max]="maxYear" placeholder="Todos" [(ngModel)]="filters.year"/></label>
              <small>El año informado no garantiza compatibilidad.</small>
            }
            @case('Ordenar'){
              @for(o of orders;track o[0]){
                <label class="order-choice"><input type="radio" name="sort" [(ngModel)]="filters.sort" [value]="o[0]"/>{{o[1]}}</label>
              }
            }
            @default{
              <label>Categoría<select name="category" [(ngModel)]="filters.category"><option value="">Todas</option>
                @for(c of categories;track c[0]){<option [value]="c[0]">{{c[0]}}</option>}
              </select></label>
              <label
                >Condición<select
                  name="condition"
                  [(ngModel)]="filters.condition"
                >
                  <option value="">Todas</option>
                  <option value="nuevo">Nuevo</option><option value="sin_informar">Sin informar</option>
                  <option value="buen_estado">Buen estado</option>
                  <option value="en_desarme">En desarme</option>
                  <option value="con_detalles">Con detalles</option>
                  <option value="para_reparar">Para reparar o repuestos</option>
                </select></label
              >
              <label>Origen<select name="source" [(ngModel)]="filters.source">
                <option value="">Todos</option><option value="trovio">Trovio</option><option value="external">Tienda indexada</option>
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
              <small>La ubicación corresponde a la tienda. Los rangos excluyen piezas sin precio.</small>
            }
          }
          <div class="sheet-actions"><button type="button" class="text-link" (click)="panel.close();clear()">Limpiar todo</button>
            <button type="submit" class="button">Aplicar</button></div>
        </form>
      </dialog>
    }
    @if(market.mobile() && home()){
      <section class="market-discover">
        <tv-campaigns/>
        @if(availableCategories().length){
        <div class="market-heading"><h2>Explora categorías</h2>@if(availableCategories().length>4){<button [attr.aria-expanded]="expanded" (click)="expanded=!expanded">{{expanded?'Ver menos':'Ver todas'}}</button>}</div>
        <div class="category-strip" [class.expanded]="expanded">
          @for(c of availableCategories();track c[0]){
            <a routerLink="/buscar" [queryParams]="{category:c[0]}">@if(c[0]==='Accesorios'){<span class="accessory"><tv-icon name="tools"/></span>}@else{<img [src]="'/assets/referencias/'+c[1]+'.webp'" alt=""/>}{{c[0]}}</a>
          }
        </div>
        }
        @if(showcase().length){
          <div class="market-heading"><h2>Repuestos destacados</h2><a routerLink="/buscar">Ver más</a></div>
          <div class="card-grid catalog-grid">
            @for(part of showcase().slice(0,2);track part.id){<auto-part-card [part]="part" [compact]="true"/>}
          </div>
        }
        @if(!showcase().length){<ng-container *ngTemplateOutlet="latest"/>}
        <a class="market-help" [href]="partRequest()" target="_blank" rel="noopener noreferrer">
          <tv-icon name="spark"/><span><b>¿No encuentras tu repuesto?</b> Pide ayuda por WhatsApp</span><tv-icon name="arrow"/>
        </a>
        @if(showcase().length){<ng-container *ngTemplateOutlet="latest"/>}
        <ng-template #latest>
          @if(error()){<p role="alert">{{error()}} <button (click)="load()">Reintentar</button></p>}
          @else if(busy()){<p role="status">Cargando repuestos…</p>}
          @else if(items().length){
            <div class="market-heading"><h2>Últimos repuestos</h2><a routerLink="/buscar" [queryParams]="{sort:'recent'}">Ver más</a></div>
            <div class="card-grid catalog-grid">
              @for(part of items().slice(0,4);track part.id){<auto-part-card [part]="part" [compact]="true"/>}
            </div>
          }@else if(!showcase().length){<p role="status">Aún no hay repuestos publicados.</p>}
        </ng-template>
        <div class="market-heading"><h2>{{shops().length?'Negocios destacados':'Negocios'}}</h2><a routerLink="/negocios">Ver todos</a></div>
        @for(shop of shops();track shop.id){
          <a class="market-shop" [routerLink]="['/negocios',shop.id,slug(shop.name)]">
            @if(shop.logo){<img [src]="shop.logo" alt=""/>}@else{<tv-icon name="shop"/>}
            <span><b>{{shop.name}}</b>{{shop.commune}}</span><tv-icon name="arrow"/>
          </a>
        }
      </section>
    }@else{
    @if(home()){<div class="container" style="margin-top:22px"><tv-campaigns/></div>}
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
            @if(!market.mobile()){<span class="eyebrow">Contacto directo con negocios</span>}
            <h2 id="results-title">{{ market.mobile() ? "Resultados" : applied.length ? 'Resultados de búsqueda' : 'Repuestos y autos en desarme' }}</h2>
          </div>
          <a routerLink="/negocios">Ver negocios <tv-icon name="arrow" /></a>
        </div>
        @if (applied.length) {
          <div class="applied" aria-label="Filtros aplicados">
            @for (filter of applied; track filter.key) {
              <button type="button" [attr.aria-label]="'Quitar ' + filter.label" (click)="removeApplied(filter.key)">
                {{ filter.label }} <tv-icon name="close" />
              </button>
            }
          </div>
        }
        @if (!busy() && !error() && resultsGrid().length) {
          @if(!market.mobile()){
          <catalog-pager [top]="true"  [page]="page" [last]="totalPages()" [size]="pageSize" [total]="total()" [count]="items().length" (move)="search($event,true)" (changeSize)="resize($event)" />
          }@else{<div class="market-count">{{total() | number}} repuestos · Página {{page}} de {{totalPages()}}</div>}
          @if (donors().length) {<p class="muted">{{donors().length}} {{donors().length === 1 ? 'auto en desarme' : 'autos en desarme'}} en esta página</p>}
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
          @if(market.mobile()){
            <section class="mobile-no-hits">
              <strong>{{page>1?'Esta página ya no tiene resultados':applied.length?'Sin coincidencias':'Aún no hay repuestos publicados'}}</strong>
              <p>{{applied.length?'Prueba otro nombre o quita un filtro.':'Puedes pedir ayuda para encontrar una pieza.'}}</p>
              <div>
                @if(page>1){<button (click)="search(1)">Primera página</button>}
                @else if(applied.length){<button (click)="clear()">Limpiar filtros</button>}
                <button (click)="market.open('ai')"><tv-icon name="spark"/> Abrir chat</button>
              </div>
              <details><summary>Consultar a Trovio por WhatsApp</summary>
                <p>Al enviar el mensaje compartes tu número con Trovio. La consulta no reserva una pieza.</p>
                <a [href]="partRequest()" target="_blank" rel="noopener noreferrer">Ir a WhatsApp ↗</a>
              </details>
            </section>
          }@else{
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
          }
        } @else {
          <details class="muted" style="margin-bottom: 1rem">
            <summary style="cursor:pointer">
              ¿Cómo se ordenan los resultados?
            </summary>
            <p>
              Damos prioridad a los negocios verificados. Dentro de cada grupo
              consideramos el código, los datos de la pieza y la variedad de
              negocios. También puedes ordenar por precio o por fecha de incorporación al catálogo.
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
          @if (market.mobile() || page > 1 || hasMore()) {
            <catalog-pager [page]="page" [last]="totalPages()" [size]="pageSize" [total]="total()" [count]="items().length" (move)="search($event,true)" (changeSize)="resize($event)" />
          }
        }
      </section>
    }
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
  market=inject(MobileMarket);
  private mobileLayout=this.market.mobile();
  private readonly layout=effect(()=>{
    const mobile=this.market.mobile();
    if(mobile===this.mobileLayout)return;
    this.mobileLayout=mobile;
    if(this.home())void this.load();
  });
  shops=signal<any[]>([]);
  section='';
  expanded=false;
  backup:any={};
  categories=[['Motor','bomba'],['Iluminación','optico'],['Frenos','disco'],['Suspensión','amortiguador'],
    ['Carrocería','espejo'],['Transmisión','embrague'],['Electricidad','alternador'],['Accesorios','']];
  readonly availableCategories=computed(()=>{
    const names=[...this.items(),...this.showcase()].map(p=>String(p.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
    return this.categories.filter(([label])=>{
      const pattern=partCategories.get(label);
      if(!pattern)return false;
      const match=new RegExp(pattern);
      return names.some(name=>match.test(name));
    });
  });
  orders=[['','Relevancia'],['recent','Más recientes'],['price','Precio menor'],['price_desc','Precio mayor']];
  openPanel(panel:HTMLDialogElement,section:string){
    this.backup={...this.filters};
    this.section=section;
    panel.scrollTop=0;
    panel.showModal();
  }
  cancelPanel(panel:HTMLDialogElement){
    this.filters=this.backup;
    panel.close();
  }
  home(){
    return this.route.snapshot?.routeConfig?.path==='' && this.page===1 && !Object.values(this.submitted).some(Boolean);
  }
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
  readonly sizes = catalogSizes;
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
  resize(size: number) {
    this.pageSize = size;
    this.search(1, true);
  }
  setMake(make: string) {
    if (make !== this.filters.make) this.filters.model = '';
    this.filters.make = make;
  }
  private mergeOptions(base:string[],extras:string[]){
    const values=new Map<string,string>();
    for(const value of [...base,...extras]){
      const key=normalized(value);
      if(key && !values.has(key))values.set(key,value.trim());
    }
    return Array.from(values.values()).sort((a,b)=>a.localeCompare(b,'es'));
  }
  makes() {
    const config=this.client.config();
    return this.mergeOptions(vehicleMakes(config),(config?.filterVehicles||[]).flatMap((v:any)=>v.make.split(/[,;|]/)));
  }
  models() {
    const config=this.client.config();
    const extras=(config?.filterVehicles||[]).filter((v:any)=>v.make.split(/[,;|]/).some((m:string)=>normalized(m)===normalized(this.filters.make))).flatMap((v:any)=>(v.pairs?.[normalized(this.filters.make)] ?? v.model).split(/[,;|]/));
    return this.mergeOptions(vehicleModels(config,this.filters.make),extras);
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
        'category',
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
        q: 'Pieza', category:'Categoría', make: 'Marca', model: 'Modelo', year: 'Año', source: 'Origen', condition: 'Condición',
        region: 'Región', city: 'Ciudad', commune: 'Comuna', minPrice: 'Desde $', maxPrice: 'Hasta $',
        storeId: 'Negocio seleccionado', donorId: 'Auto seleccionado',
      };
      this.applied = Object.entries(labels).filter(([key]) => this.submitted[key])
        .map(([key, label]) => ({ key, label: key.endsWith('Id') ? label :
          label + ' ' + (key==='source' ? (this.submitted[key]==='external'?'Tienda indexada':'Trovio') : key.endsWith('Price') ? Number(this.submitted[key]).toLocaleString('es-CL') : String(this.submitted[key]).replaceAll('_', ' ')) }));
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
      const home=this.home();
      if(!home && adConsent()){
        try{
          const context=new URLSearchParams();
          for(const key of ['make','region','category'])if(this.submitted[key])context.set(key,this.submitted[key].slice(0,100));
          sessionStorage.setItem('trovio.adContext',context.toString());
        }catch{}
      }
      if(home && this.market.mobile()){
        query.set('sort','recent');
        query.set('pageSize','10');
        void this.client.request('/stores?home=1').then(stores=>{
          if(seq===this.loadSequence)this.shops.set(stores);
        }).catch(()=>this.shops.set([]));
      }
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
      fragment: this.market.mobile()?undefined:'repuestos',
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
