import {SellerAds} from './seller-ads';
import { PieceUsage } from './piece-usage';
import { CustomerRatings } from './customer-ratings';
import {StoreVerification} from './verification';
import { PagePlaceholder } from './page-placeholder';
import {
  conditionLabel,
  conditionConflict,
  CatalogEntry,
  inventoryOptions,
  pieceSuggestions,
  normalized,
  publicationLabel,
  storeStatusLabel,
  vehicleMakes,
  vehicleModels,
} from './piece-fields';
import { A11yModule } from '@angular/cdk/a11y';
import {
  Input, ChangeDetectorRef,
  Component,
  inject,
  signal,
  OnInit,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AutoClient, uid } from './client';
import { SellerStatistics } from './seller-statistics';
import { BusinessSubscription } from './business-subscription';
import { AsyncPage } from './shared';
import { InventorySelect } from './inventory-select';
import { LoosePartsEditor } from './loose-parts-editor';
import { remainingListings, UpcomingAction } from './seller-plans';
import { branchManagementEnabled, subscriptionSalesEnabled } from '../../../functions/src/automotive/seller-plans';

@Component({
  selector: 'business-account',
  standalone: true,
  imports: [
    SellerAds, PieceUsage,
    CustomerRatings,
    CommonModule,
    FormsModule,
    RouterLink,
    A11yModule,
    InventorySelect,
    LoosePartsEditor,
    BusinessSubscription,
    UpcomingAction,
    StoreVerification, SellerStatistics,
    PagePlaceholder,
  ],
  template: `
    @if (!data() && busy()) {
      <page-placeholder />
    }
    <section class="container section merchant" [hidden]="!data() && busy()">
    @if (!account) {
    <div class="section-heading">
      <div>
        <h1>{{ data()?.store.name || 'Mi negocio' }}</h1>
        @if (data()) {
          <span class="pill">{{
            data().store.status === 'activo'
              ? data().store.verified ? 'Verificado por Trovio' : 'Sin verificar'
              : statusLabel(data().store.status)
          }}</span>
        }
      </div>
      <a
        class="merchant-help"
        routerLink="/ayuda"
        aria-label="Ayuda"
        title="Ayuda"
        >?</a
      >
    </div>
    <nav class="tabs" aria-label="Secciones del negocio">
      <a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'inventory' }"
        [class.active]="tab === 'inventory'"
        [attr.aria-current]="tab === 'inventory' ? 'page' : null"
        aria-label="Inventario"
        title="Inventario"
        ><svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10" /></svg
        ><span>Inventario</span></a
      ><a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'catalog' }"
        [class.active]="tab === 'catalog'"
        [attr.aria-current]="tab === 'catalog' ? 'page' : null"
        aria-label="Mi catálogo"
        title="Mi catálogo"
        ><svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z" /></svg
        ><span>Catálogo</span></a>
      <a routerLink="/mi-negocio" [queryParams]="{tab:'ads'}" [class.active]="tab==='ads'" [attr.aria-current]="tab==='ads'?'page':null"><span>Mis anuncios</span></a>
      <a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'statistics' }"
        [class.active]="tab === 'statistics'"
        [attr.aria-current]="tab === 'statistics' ? 'page' : null"
        aria-label="Estadísticas"
        title="Estadísticas"
        ><svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 3v18h18M8 16v-5m5 5V5m5 11V9" /></svg
        ><span>Estadísticas</span></a
      >
      <a routerLink="/publicidad" title="Publicidad" aria-label="Publicidad"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M3 9h7l10-5v16l-10-5H3zM6 15l2 6h4l-2-6"/></svg><span>Publicidad ↗</span></a>
      @if (canManageSubscription()) {
      <a
        routerLink="/mi-negocio"
        [queryParams]="{ tab: 'subscription' }"
        [class.active]="tab === 'subscription'"
        [attr.aria-current]="tab === 'subscription' ? 'page' : null"
        aria-label="Suscripción"
        title="Suscripción"
        ><svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 5h18v14H3zM3 10h18M7 15h3" /></svg
        ><span>Suscripción</span></a
      >
      }
      @if (branchManagementEnabled) {
      <a routerLink="/mi-negocio" [queryParams]="{tab:'branches'}" [class.active]="tab === 'branches'" [attr.aria-current]="tab === 'branches' ? 'page' : null"><span>Mis sucursales</span></a>
      <a routerLink="/mi-negocio" [queryParams]="{tab:'team'}" [class.active]="tab === 'team'" [attr.aria-current]="tab === 'team' ? 'page' : null"><span>Mis cuentas</span></a>
      } @else {
        <button type="button" class="upcoming-tab" disabled>Sucursales<small>Próximamente</small></button>
        <button type="button" class="upcoming-tab" disabled>Equipo<small>Próximamente</small></button>
      }
    </nav>
    }
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
      @if (!data()) {
        <button class="button secondary" (click)="load()">Reintentar</button>
      }
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (busy()) {
      <p role="status" class="merchant-loading">
        Actualizando…
      </p>
    }
    @if(tab==='ads') {<seller-ads />} @else if (data(); as d) {
      <details><summary>Reseñas y apelaciones</summary><customer-ratings scope="seller" /></details>
      @if (d.store.status === 'pendiente_activacion') {
        <p class="alert">
          Verifica tu correo para iniciar la revisión comercial.
          <a routerLink="/contacto">Contacta a Trovio</a>.
        </p>
      }
      @if (d.store.status === 'suspendido') {
        <p class="alert error">
          El negocio fue bloqueado por administración. Puedes consultar tu
          inventario y <a routerLink="/contacto">contactar a soporte</a>. Las
          publicaciones están suspendidas. {{d.store.private.suspensionNotice}}
        </p>
      }
      @if(!d.store.verified && d.store.status==='activo' && tab!=='profile'){
        <div class="trust-notice"><span>Puedes publicar sin sello. {{d.store.verificationNotice || 'Verifica tu negocio gratis para aparecer primero en las recomendaciones.'}}</span><a routerLink="/cuenta" fragment="negocio">Verificar negocio →</a></div>
      }
      @if (tab === 'statistics') {
        <seller-statistics />
      } @else if (tab === 'subscription') {
        <app-business-subscription
          [data]="d"
          [editable]="canEdit()"
          [billingReturn]="billingReturn"
          [reload]="reloadBusiness"
        />
      } @else if (tab === 'branches' || tab === 'team') {
        <section class="panel management">
          @if (!branchManagementEnabled) {
            <h2>{{tab === 'team' ? 'Equipo' : 'Sucursales'}}</h2>
            <p>Próximamente podrás gestionar locales y asignar personas a cada sucursal.</p>
          } @else if (tab === 'branches') {
            <h2>Mis sucursales</h2>
            <p>{{d.sellerPlan?.branchLimit || 1}} {{d.sellerPlan?.branchLimit > 1 ? 'locales incluidos' : 'local incluido'}} · Cada pieza ocupa un solo cupo entre todas las sucursales. El stock se registra por local.</p>
            <strong>{{d.store.name}}</strong><p>{{d.store.commune}} · {{d.store.city}}</p>
          } @else {
            <h2>Mis cuentas</h2>
            <p>Administras todas las sucursales de este negocio. Cada sede contempla una persona adicional con acceso asignado.</p>
            <strong>Administrador</strong><p>{{d.store.email}}</p>
          }
          @if (branchManagementEnabled && d.sellerPlan?.branchLimit > 1) {
            <a class="button" routerLink="/sucursales" [queryParams]="{seccion:tab}">{{tab === 'team' ? 'Gestionar equipo' : 'Gestionar sucursales'}}</a>
          }
          @if (!branchManagementEnabled || !(d.sellerPlan?.branchLimit > 1)) {
            <upcoming-action [label]="tab === 'team' ? 'Agregar persona por sucursal' : 'Agregar sucursal'" />
          }
        </section>
      } @else if (tab === 'inventory') {
        @if (d.sellerPlan; as plan) {
          <section class="quota-bar" aria-label="Uso del plan">
            <strong>Plan {{plan.name}}</strong>
            <span>Piezas sueltas <b>{{plan.activeCount}} / {{plan.activeLimit ?? '∞'}}</b></span>
            <span>Autos en desarme <b>{{plan.donorCount || 0}} / {{plan.donorLimit ?? '∞'}}</b></span>
            @if (plan.id === 'gratis') {
              <details><summary>Opciones del plan</summary>
                <upcoming-action label="Ampliar cupos" />
                <upcoming-action label="Destacar en portada" />
                <upcoming-action label="Fotos adicionales" />
              </details>
            }
          </section>
        }
        <div class="actions inventory-add">
          <button class="button" [disabled]="!canEdit()" (click)="openDonor()">
            Agregar auto donante
          </button>
          <button
            class="button secondary"
            [disabled]="!canEdit()"
            (click)="openPart()"
          >
            Agregar pieza suelta
          </button>
        </div>

        @if (d.sellerPlan?.featuredLimit || d.sellerPlan?.id === 'fundador') {
          <details class="merchant-tip">
            <summary>
              <strong
                >{{ d.sellerPlan.featuredCount }}
                @if (d.sellerPlan.featuredLimit != null) { de {{ d.sellerPlan.featuredLimit }} } destacados</strong
              >
            </summary>
            Usa el menú ⋯ de una pieza disponible para destacarla. Los destacados
            participan en la rotación de hasta cuatro espacios patrocinados entre
            los primeros veinte resultados relevantes.
            @if (d.sellerPlan.homepage) {
              Tus destacados también rotan en la portada.
            }
          </details>
        }
        <label class="inventory-search">
          Buscar en mi inventario
          <input
            type="search"
            [(ngModel)]="query"
            placeholder="Pieza, referencia, código o vehículo"
          />
        </label>
        @if (d.donors.length) {
          <div class="section-heading inventory-heading">
            <h2 id="donors-title">Autos donantes</h2>
            <span>{{ filteredDonors().length }} de {{ d.donors.length }}</span>
          </div>
          <div class="stock-table">
            <table aria-labelledby="donors-title">
              <thead>
                <tr>
                  <th scope="col">Foto</th>
                  <th scope="col">Auto</th>
                  <th scope="col" class="desktop-column">Estado</th>
                  <th scope="col">Piezas</th>
                  <th scope="col" class="row-actions-heading">Acciones</th>
                </tr>
              </thead>
              <tbody>
                @for (auto of filteredDonors(); track auto.id) {
                  <tr>
                    <td class="stock-photo">
                      <ng-container
                        *ngTemplateOutlet="
                          thumbnail;
                          context: {
                            $implicit: auto.media[0],
                            label: vehicleName(auto),
                          }
                        "
                      />
                    </td>
                    <th scope="row">
                      <strong>{{ vehicleName(auto) }}</strong>
                      <small>{{
                        reference(auto.internal_code, auto.engine)
                      }}</small>
                      <small class="mobile-column">{{
                        auto.overLimit ? "Oculto por límite del plan" : donorState(auto.state)
                      }}</small>
                    </th>
                    <td class="desktop-column">{{ auto.overLimit ? "Oculto por límite del plan" : donorState(auto.state) }}</td>
                    <td>
                      <button
                        type="button"
                        class="text-link stock-hit"
                        [attr.aria-label]="'Ver piezas de ' + vehicleName(auto)"
                        (click)="showDonorParts(auto, partsTitle)"
                      >
                        {{ piecesFor(auto.id) }}
                      </button>
                    </td>
                    <td class="stock-actions">
                      <button
                        type="button"
                        class="stock-more"
                        [disabled]="busy()"
                        [attr.aria-label]="'Acciones para ' + vehicleName(auto)"
                        (click)="openActions(actionsDialog, 'auto', auto)"
                      >
                        ⋯
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="stock-empty">
                      {{
                        d.donors.length
                          ? 'No hay autos que coincidan con la búsqueda.'
                          : 'Todavía no hay autos donantes.'
                      }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <div class="section-heading inventory-heading space-top">
          <h2 id="parts-title" #partsTitle tabindex="-1">Piezas</h2>
          <span>{{ filteredParts().length }} de {{ d.parts.length }}</span>
        </div>
        @if (d.donors.length || origin) {
          <div class="stock-filter">
            <label
              >Origen
              <select [(ngModel)]="origin">
                <option value="">Todas las piezas</option>
                <option value="loose">Piezas sueltas</option>
                @for (auto of d.donors; track auto.id) {
                  <option [value]="auto.id">
                    {{ vehicleName(auto) }} · {{ auto.internal_code }}
                  </option>
                }
              </select>
            </label>
          </div>
        }
        <div class="stock-table">
          <table aria-labelledby="parts-title">
            <thead>
              <tr>
                <th scope="col">Foto</th>
                <th scope="col">Pieza</th>
                <th scope="col" class="desktop-column">Origen</th>
                <th scope="col" class="desktop-column">Estado</th>
                <th scope="col">Precio</th>
                <th scope="col" class="row-actions-heading">Acciones</th>
              </tr>
            </thead>
            <tbody>
              @for (p of filteredParts(); track p.id) {
                <tr>
                  <td class="stock-photo">
                    <ng-container
                      *ngTemplateOutlet="
                        thumbnail;
                        context: {
                          $implicit: p.media[0] || p.legacyPhoto || donorImage(p.donor_id),
                          label: p.name || 'Pieza',
                        }
                      "
                    />
                  </td>
                  <th scope="row">
                    <strong>{{ p.name || 'Borrador sin nombre' }}</strong>
                    @if (p.featured) {
                      <span class="pill">★ Destacada</span>
                    }
                    <small class="desktop-column">{{
                      reference(p.details.internalCode, p.part_number)
                    }}</small>
                    <small class="mobile-column">{{
                      p.donor_id ? donorName(p.donor_id) : 'Pieza suelta'
                    }}</small>
                    <small class="mobile-column">{{ partStatus(p) }}</small>
                  </th>
                  <td class="desktop-column">
                    {{ p.donor_id ? donorName(p.donor_id) : 'Pieza suelta' }}
                    @if (!p.donor_id) {
                      <small
                        >{{ p.vehicle_make }} {{ p.vehicle_model }}
                        {{ p.vehicle_year }}</small
                      >
                    }
                  </td>
                  <td class="desktop-column">
                    <span class="pill muted">{{ partStatus(p) }}</span><small>{{
                      condition(p.condition)
                    }}</small>
                  </td>
                  <td class="stock-price">
                    {{
                      p.price
                        ? (p.price
                          | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                        : 'Sin precio'
                    }}<small
                      >{{ p.stock }}
                      {{ p.stock === 1 ? 'unidad' : 'unidades' }}</small
                    >
                  </td>
                  <td class="stock-actions">
                    <button
                      type="button"
                      class="stock-more"
                      [disabled]="busy()"
                      [attr.aria-label]="
                        'Acciones para ' + (p.name || 'borrador')
                      "
                      (click)="openActions(actionsDialog, 'pieza', p)"
                    >
                      ⋯
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="stock-empty">
                    {{
                      d.parts.length
                        ? 'No hay piezas que coincidan con los filtros.'
                        : 'Agrega una pieza suelta o carga piezas desde un auto donante.'
                    }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (tab === 'catalog') {
        <section aria-labelledby="own-catalog-title">
          <h2 id="own-catalog-title">Mi catálogo</h2>
          <p class="muted">
            Agrega marcas, modelos o piezas para reutilizarlos en tu inventario.
          </p>
          <div class="business-profile-grid">
            <form class="panel" (ngSubmit)="saveCatalogEntry()">
              <h3>
                {{ catalogDraft.id ? 'Editar opción' : 'Agregar opción' }}
              </h3>
              <fieldset [disabled]="!canEdit()">
                <label
                  >Tipo de opción
                  <select
                    name="catalogKind"
                    [(ngModel)]="catalogDraft.kind"
                    [disabled]="!!catalogDraft.id"
                    (ngModelChange)="
                      catalogDraft.make = ''; catalogDraft.name = ''
                    "
                  >
                    <option value="make">Marca</option>
                    <option value="model">Modelo</option>
                    <option value="part">Nombre de pieza</option>
                  </select>
                </label>
                @if (catalogDraft.kind === 'model') {
                  <label
                    >Marca
                    <select
                      name="catalogMake"
                      [(ngModel)]="catalogDraft.make"
                      required
                    >
                      <option value="">Selecciona la marca</option>
                      @for (make of makes(); track make) {
                        <option [value]="make">{{ make }}</option>
                      }
                    </select>
                  </label>
                }
                <label
                  >Nombre<input
                    name="catalogName"
                    [(ngModel)]="catalogDraft.name"
                    [maxlength]="catalogDraft.kind === 'part' ? 120 : 80"
                    required
                /></label>
                <div class="actions">
                  <button
                    class="button"
                    [disabled]="
                      !catalogDraft.name.trim() ||
                      (catalogDraft.kind === 'model' && !catalogDraft.make)
                    "
                  >
                    {{
                      catalogDraft.id
                        ? 'Guardar cambios'
                        : 'Agregar al catálogo'
                    }}
                  </button>
                  @if (catalogDraft.id) {
                    <button
                      type="button"
                      class="text-link"
                      (click)="resetCatalogDraft()"
                    >
                      Cancelar
                    </button>
                  }
                </div>
              </fieldset>
            </form>
            <section class="panel">
              <h3>Mis opciones</h3>
              <label
                >Filtrar opciones
                <select
                  [(ngModel)]="catalogFilter"
                  aria-label="Filtrar opciones"
                >
                  <option value="all">Todas</option>
                  <option value="make">Marcas</option>
                  <option value="model">Modelos</option>
                  <option value="part">Piezas</option>
                </select>
              </label>
              <p class="muted">
                Tus publicaciones existentes conservan sus datos.
              </p>
              <div class="stock-table">
                <table aria-label="Mis opciones de catálogo">
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Tipo</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (entry of catalogEntries(); track entry.id) {
                      <tr>
                        <td>
                          {{ entry.make ? entry.make + ' · ' : ''
                          }}{{ entry.name }}
                        </td>
                        <td>{{ catalogLabels[entry.kind] }}</td>
                        <td>
                          <div class="actions">
                            <button
                              type="button"
                              class="text-link"
                              [disabled]="!canEdit()"
                              (click)="editCatalogEntry(entry)"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              class="text-link"
                              [disabled]="!canEdit()"
                              (click)="removeCatalogEntry(entry)"
                            >
                              Quitar
                            </button>
                          </div>
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="3">
                          Todavía no hay opciones propias en esta lista.
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </section>
      } @else {
        <section
          class="business-profile"
          aria-labelledby="business-profile-title"
        >
          <div class="section-heading">
            <div>
              <h2 id="business-profile-title">
                {{
                  editingProfile
                    ? 'Editar perfil del negocio'
                    : 'Perfil del negocio'
                }}
              </h2>
            </div>
            @if (!editingProfile) {
              <button
                class="button secondary"
                [disabled]="!canEdit()"
                (click)="openProfileEditor()"
              >
                Editar perfil
              </button>
            }
          </div>
          @if (!editingProfile) {
            @if(d.store.status!=='suspendido'){<store-verification [store]="d.store" (changed)="load()"/>}
            <div class="business-profile-grid">
              <section class="panel">
                <h3>Datos del negocio</h3>
                <dl class="business-facts">
                  <div>
                    <dt>Nombre</dt>
                    <dd>{{ d.store.name }}</dd>
                  </div>
                  <div>
                    <dt>Tipo</dt>
                    <dd>
                      {{
                        d.store.type==='otros'?'Otros':d.store.type === 'repuestera'
                          ? 'Tienda de repuestos'
                          : 'Desarmaduría'
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>Publicación</dt>
                    <dd>
                      {{
                        d.store.status === 'activo'
                          ? 'Activa'
                          : statusLabel(d.store.status)
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>Correo de la cuenta</dt>
                    <dd>
                      {{
                        d.store.email || client.user()?.email || 'No informado'
                      }}<small>{{
                        d.store.emailVerified
                          ? 'Correo verificado'
                          : 'Pendiente de verificación'
                      }}</small>
                    </dd>
                  </div>
                </dl>
              </section>
              <section class="panel">
                <h3>Contacto y ubicación</h3>
                <dl class="business-facts">
                  <div>
                    <dt>Teléfono del negocio</dt>
                    <dd>
                      {{ d.store.phone || 'No informado'
                      }}<small>{{
                        d.store.profile.whatsapp
                          ? 'Recibe WhatsApp'
                          : 'Llamadas telefónicas'
                      }}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Región</dt>
                    <dd>{{ d.store.region || 'No informada' }}</dd>
                  </div>
                  <div>
                    <dt>Ciudad</dt>
                    <dd>{{ d.store.city || 'No informada' }}</dd>
                  </div>
                  <div>
                    <dt>Comuna</dt>
                    <dd>{{ d.store.commune || 'No informada' }}</dd>
                  </div>
                  <div>
                    <dt>Dirección</dt>
                    <dd>
                      {{
                        d.store.private.address ||
                          d.store.profile.address ||
                          'No informada'
                      }}<small>{{
                        d.store.profile.address
                          ? 'Visible en la ficha pública'
                          : 'Dirección privada'
                      }}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Sitio web o perfil</dt>
                    <dd>
                      @if (d.store.profile.link) {
                        <a
                          [href]="d.store.profile.link"
                          target="_blank"
                          rel="noopener noreferrer"
                          >{{ d.store.profile.link }}</a
                        >
                      } @else {
                        No informado
                      }
                    </dd>
                  </div>
                </dl>
              </section>
              <section class="panel business-responsible">
                <h3>Responsable</h3>
                <p class="muted">
                  Visible solo para tu negocio y administración.
                </p>
                <dl class="business-facts">
                  <div>
                    <dt>Nombre completo</dt>
                    <dd>
                      {{ d.store.private.responsibleName || 'No informado' }}
                    </dd>
                  </div>
                  <div>
                    <dt>RUT</dt>
                    <dd>
                      {{ d.store.private.responsibleRut || 'No informado' }}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          } @else {
            <form
              class="panel"
              (ngSubmit)="saveProfile()"
              #profileForm="ngForm"
            >
              <fieldset [disabled]="busy() || !canEdit()">
                <p><strong>{{ profile.name }}</strong><br />
                  {{ profile.address }} · {{ profile.city }}, {{ profile.commune }}, {{ profile.region }}<br />
                  {{ profile.location ? 'GPS registrado' : 'Sin GPS registrado' }}
                </p>
                <p class="muted">Para cambiar el nombre, la dirección o el GPS del negocio,
                  <a routerLink="/contacto">contacta a Trovio</a>.
                </p>
                <div class="form-grid">
                  <label
                    >Tipo de negocio<select
                      name="businessType"
                      [(ngModel)]="profile.type"
                    >
                      <option value="desarmaduria">Desarmaduría</option>
                      <option value="repuestera">Tienda de repuestos</option><option value="otros">Otros</option>
                    </select></label
                  >
                  <label
                    >Teléfono del negocio<input
                      name="profilePhone"
                      required
                      type="tel"
                      maxlength="30"
                      autocomplete="tel"
                      placeholder="+56 9 1234 5678"
                      [(ngModel)]="profile.phone"
                  /></label>
                  <label class="span-2"
                    ><span
                      >Sitio web o perfil del negocio
                      <small>Opcional</small></span
                    ><input
                      name="profileLink"
                      maxlength="300"
                      placeholder="https://..."
                      [(ngModel)]="profile.link"
                  /></label>
                </div>
                <p class="muted">Si tu negocio está verificado, cambiar el tipo de negocio, el teléfono o los datos del responsable, o activar WhatsApp, requiere una nueva revisión. Las publicaciones pueden seguir visibles sin el sello.</p>
                <div class="form-grid">
                  <label>Nombre del responsable<input name="responsibleName" required [(ngModel)]="profile.responsibleName"/></label>
                  <label>RUT del responsable<input name="responsibleRut" required [(ngModel)]="profile.responsibleRut"/></label>
                  <label>Descripción comercial<textarea name="description" maxlength="800" [(ngModel)]="profile.description"></textarea></label>
                  <label>Atención al público<input name="hours" placeholder="Lun a vie, 9 a 18 h" [(ngModel)]="profile.hours"/></label>
                  <label>Red social<input name="social" [(ngModel)]="profile.social"/></label>
                </div>
                <label class="check"><input type="checkbox" name="pickup" [(ngModel)]="profile.pickup"/>Retiro presencial</label>
                <label class="check"><input type="checkbox" name="delivery" [(ngModel)]="profile.delivery"/>Despacho a domicilio</label>
                <label class="check"><input type="checkbox" name="shipping" [(ngModel)]="profile.shipping"/>Envíos a regiones</label>
                <label class="check"
                  ><input
                    type="checkbox"
                    name="profileWhatsapp"
                    [(ngModel)]="profile.whatsapp"
                  />Este número recibe WhatsApp</label
                >
                <label class="check"
                  ><input
                    type="checkbox"
                    name="profilePublicAddress"
                    [(ngModel)]="profile.publicAddress"
                  />Mostrar dirección y GPS en la ficha pública. Ocultarlos conserva el registro privado.</label
                >
                <label
                  >Publicación del negocio<select
                    name="status"
                    [(ngModel)]="profile.status"
                  >
                    <option value="activo">Activa</option>
                    <option value="pausado">Pausada temporalmente</option>
                  </select></label
                >
                <div class="actions">
                  <button
                    class="button"
                    [disabled]="busy() || profileForm.invalid"
                  >
                    {{
                      busy() ? 'Guardando…' : 'Guardar cambios'
                    }}</button><button
                    type="button"
                    class="button secondary"
                    (click)="cancelProfileEdit()"
                  >
                    Cancelar
                  </button>
                </div>
              </fieldset>
            </form>
          }
        </section>
      }
    }
    <ng-template #thumbnail let-photo let-label="label">
      @if (photo?.url || photo?.thumbnail_url) {
        <button
          type="button"
          class="stock-thumbnail"
          [attr.aria-label]="'Ampliar foto de ' + label"
          (click)="
            openPreview(imageDialog, photo.url || photo.thumbnail_url, label)
          "
        >
          <img [src]="photo.thumbnail_url || photo.url" alt="" loading="lazy" />
        </button>
      } @else {
        <span class="stock-no-photo" role="img" aria-label="Sin foto">—</span>
      }
    </ng-template>
    @if (data()?.showFounderWelcome) {
      <div class="editor-overlay">
        <section class="editor-dialog" cdkTrapFocus [cdkTrapFocusAutoCapture]="true"
          role="dialog" aria-modal="true" aria-labelledby="founder-title">
          <span class="eyebrow">Negocio fundador</span>
          <h2 id="founder-title">¡Felicitaciones! Eres parte del plan Fundador</h2>
          <p>Gracias por confiar en Trovio desde el comienzo. Tu plan es gratuito y permanente.</p>
          <ul>
            <li>200 piezas sueltas y 10 autos en desarme activos.</li>
            <li>Piezas vinculadas a tus autos sin consumir cupos.</li>
            <li>Sucursales y equipos estarán disponibles próximamente.</li>
            <li>Sello exclusivo de negocio fundador y promoción en nuestras redes.</li>
          </ul>
          @if (error()) { <p role="alert" class="alert error">{{error()}}</p> }
          <button type="button" class="button full" [disabled]="busy()" (click)="acknowledgeFounder()" cdkFocusInitial>¡Excelente, comenzar!</button>
        </section>
      </div>
    }
    <dialog
      #imageDialog
      class="stock-dialog stock-preview"
      aria-label="Vista ampliada de la foto"
      (click)="$event.target === imageDialog && imageDialog.close()"
      (close)="preview = null"
    >
      <button
        type="button"
        class="stock-more preview-close"
        aria-label="Cerrar foto"
        (click)="imageDialog.close()"
        autofocus
      >
        ×
      </button>
      @if (preview) {
        <img [src]="preview.url" [alt]="preview.label" />
      }
    </dialog>
    <dialog
      #actionsDialog
      class="stock-dialog stock-menu"
      aria-labelledby="stock-menu-title"
      (close)="clearActions(actionsDialog)"
    >
      @if (rowAction; as action) {
        <div class="section-heading">
          <h2 id="stock-menu-title">
            {{
              action.type === 'auto'
                ? vehicleName(action.row)
                : action.row.name || 'Borrador sin nombre'
            }}
          </h2>
          <button
            type="button"
            class="stock-more"
            aria-label="Cerrar acciones"
            (click)="actionsDialog.close()"
            autofocus
          >
            ×
          </button>
        </div>
        @if (action.type === 'auto') {
          <button
            class="button"
            [disabled]="!canEdit()"
            (click)="actionsDialog.close(); openBatch(action.row)"
          >
            Cargar piezas
          </button>
          <button
            class="button secondary"
            (click)="actionsDialog.close(); openDonor(action.row)"
          >
            Editar auto
          </button>
          <button
            class="button secondary"
            [disabled]="!canEdit() || action.row.state === 'archivado'"
            (click)="actionsDialog.close(); archiveDonor(action.row)"
          >
            Archivar auto y piezas
          </button>
          <button
            class="button secondary danger"
            [disabled]="!canEdit()"
            (click)="actionsDialog.close(); deleteInventory('auto', action.row)"
          >
            Eliminar auto y piezas
          </button>
        } @else {
          <button
            class="button secondary"
            (click)="actionsDialog.close(); openPart(action.row)"
          >
            Editar pieza
          </button>
          @if (
            (data()?.sellerPlan?.featuredLimit || data()?.sellerPlan?.id === 'fundador') &&
            action.row.state === 'publicado' &&
            action.row.stock > 0 &&
            action.row.availability === 'disponible'
          ) {
            <button
              class="button secondary"
              [disabled]="
                !canEdit() ||
                busy() ||
                (!action.row.featured && data().sellerPlan.featuredLimit != null &&
                  data().sellerPlan.featuredCount >=
                    data().sellerPlan.featuredLimit)
              "
              (click)="actionsDialog.close(); feature(action.row)"
            >
              {{ action.row.featured ? 'Quitar destacado' : 'Destacar pieza' }}
            </button>
          } @else if (data()?.sellerPlan?.id === 'gratis') {
            <upcoming-action label="Destacar pieza" />
          }
          <button
            class="button secondary"
            [disabled]="!canEdit()"
            (click)="
              actionsDialog.close();
              quick(
                action.row,
                action.row.state === 'publicado' ? 'pausado' : 'publicado'
              )
            "
          >
            {{ action.row.state === 'publicado' ? 'Pausar' : 'Publicar' }}
          </button>
          @if (action.row.availability !== 'vendida') {
            <button
              class="button secondary"
              [disabled]="!canEdit()"
              (click)="actionsDialog.close(); sold(action.row)"
            >
              Marcar vendida
            </button>
          }
          <button
            class="button secondary"
            [disabled]="!canEdit()"
            (click)="actionsDialog.close(); duplicate(action.row)"
          >
            Duplicar
          </button>
          <button
            class="button secondary"
            [disabled]="!canEdit() || action.row.state === 'archivado'"
            (click)="actionsDialog.close(); quick(action.row, 'archivado')"
          >
            Archivar pieza
          </button>
          <button
            class="button secondary danger"
            [disabled]="!canEdit()"
            (click)="
              actionsDialog.close(); deleteInventory('pieza', action.row)
            "
          >
            Eliminar pieza
          </button>
        }
      }
    </dialog>
    @if (donorDraft; as auto) {
      <div class="editor-overlay">
        <section
          class="editor-dialog"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="donor-title"
        >
          <div class="section-heading">
            <h2 id="donor-title">
              {{
                auto.revision ? 'Editar auto donante' : 'Agregar auto donante'
              }}
            </h2>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          @if (notice()) {
            <p role="status" class="alert success">{{ notice() }}</p>
          }
          <form (ngSubmit)="saveDonor(false)">
            <fieldset
              [disabled]="busy() || data()?.store.status === 'suspendido'"
            >
              <p class="muted">Para publicar, completa marca, modelo y año. El auto usa un cupo de autos en desarme, no de piezas sueltas.</p>
              <div class="form-grid">
                <label
                  >Marca<app-inventory-select
                    label="Marca"
                    [options]="makes()"
                    [(value)]="auto.make"
                    (valueChange)="auto.model = ''"
                    [disabled]="busy()"
                /></label>
                <label
                  >Modelo<app-inventory-select
                    label="Modelo"
                    [options]="models(auto.make)"
                    [(value)]="auto.model"
                    [disabled]="busy()"
                /></label>
                <label
                  >Año<input
                    name="year"
                    type="number"
                    min="1886"
                    [max]="maxYear"
                    [(ngModel)]="auto.year" /></label
                ><label
                  ><span>Motor <small>Opcional</small></span
                  ><input
                    name="engine"
                    maxlength="80"
                    [(ngModel)]="auto.engine" /></label
                ><label
                  >Versión<input
                    name="version"
                    maxlength="100"
                    [(ngModel)]="auto.version" /></label
                ><label
                  >Transmisión<app-inventory-select
                    label="Transmisión"
                    [options]="transmissions"
                    [(value)]="auto.transmission"
                    [allowCustom]="false"
                    [disabled]="busy()"
                /></label>
                <label
                  ><span>VIN <small>Opcional</small></span
                  ><input name="donorVin" maxlength="17" [(ngModel)]="auto.vin"
                /></label>
                <label
                  >Publicación<select
                    name="donorState"
                    [(ngModel)]="auto.state"
                  >
                    <option value="borrador">Guardar borrador</option>
                    <option value="publicado">
                      Publicar: piezas por consultar
                    </option>
                    <option value="archivado">Archivar auto</option>
                  </select></label
                ><label class="span-2"
                  >Observaciones<textarea
                    name="notes"
                    maxlength="1000"
                    [(ngModel)]="auto.notes"
                  ></textarea>
                </label>
              </div>
              <div class="photos">
                @for (photo of auto.media || []; track photo.id) {
                  <div>
                    <img
                      [src]="photo.thumbnail_url"
                      alt="Foto real del auto"
                    /><button
                      type="button"
                      class="text-link"
                      (click)="removePhoto(photo.id, 'auto')"
                    >
                      Quitar
                    </button>
                  </div>
                }
              </div>
              <label class="file-label"
                >Tomar o agregar una foto real del auto
                <small
                  >{{photoCount(auto.media?.length || 0, true)}} · JPG, PNG, WebP o AVIF. Al seleccionar una foto
                  se guarda inmediatamente y, si el auto es nuevo, se crea como
                  borrador.</small
                ><input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  [disabled]="busy() || auto.media?.length >= photoLimit(true)" (change)="photo('auto', $event)"
              /></label>
              <div class="actions editor-actions">
                <button class="button secondary" [disabled]="busy()">
                  {{ busy() ? 'Guardando…' : 'Guardar auto' }}
                </button>
                <button
                  class="button"
                  type="button"
                  [disabled]="busy()"
                  (click)="saveDonor(true)"
                >
                  {{ busy() ? 'Guardando…' : 'Guardar y cargar piezas' }}
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      </div>
    }
    @if (looseOpen) {
      <app-loose-parts-editor
        [approved]="canEdit()" [catalog]="data()?.catalog || []"
        [sellerPlan]="data()?.sellerPlan"
        (cancelled)="looseOpen = false"
        (saved)="looseSaved($event)"
      />
    }
    @if (partDraft; as p) {
      <div class="editor-overlay">
        <section
          class="editor-dialog"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="part-title"
        >
          <div class="section-heading">
            <h2 id="part-title">
              {{
                p.revision
                  ? 'Editar pieza'
                  : p.donorId
                    ? 'Agregar pieza'
                    : 'Agregar pieza suelta'
              }}
            </h2>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          @if (notice()) {
            <p role="status" class="alert success">{{ notice() }}</p>
          }
          @if (data()?.sellerPlan; as plan) {
            @if (p.donorId) {
              <p class="muted">Esta pieza está vinculada a un auto en desarme y no consume cupos de piezas sueltas.</p>
            } @else {
              <p class="muted">Plan {{ plan.name }} · {{ plan.activeLimit === null ? 'Sin límite' : remainingListings(plan) + ' cupos' }} de piezas sueltas disponibles.</p>
            }
          }
          <form (ngSubmit)="savePart()">
            <fieldset
              [disabled]="busy() || data()?.store.status === 'suspendido'"
            >
              <div class="form-grid">
                <label class="span-2"
                  >Nombre de la pieza<app-inventory-select
                    label="Nombre de la pieza"
                    [options]="suggestions()"
                    [(value)]="p.name"
                    [disabled]="busy()"
                    placeholder="Nombre y posición de la pieza"
                /></label>
                @if (p.revision || p.donorId) {
                  <label
                    >Auto de origen <small>Opcional</small
                    ><select
                      name="donorId"
                      [(ngModel)]="p.donorId"
                      (ngModelChange)="changeDonor()"
                    >
                      <option [ngValue]="null">
                        Pieza suelta, sin auto donante
                      </option>
                      @for (d of data()?.donors || []; track d.id) {
                        <option [value]="d.id">
                          {{ d.make }} {{ d.model }} {{ d.year }} ·
                          {{ d.internal_code }}
                        </option>
                      }
                    </select></label
                  >
                }
                @if (!p.donorId) {
                  <label
                    >Marca del vehículo<app-inventory-select
                      label="Marca del vehículo"
                      [options]="makes()"
                      [(value)]="p.vehicle.make"
                      (valueChange)="p.vehicle.model = ''"
                      [disabled]="busy()"
                  /></label>
                  <label
                    >Modelo del vehículo<app-inventory-select
                      label="Modelo del vehículo"
                      [options]="models(p.vehicle.make)"
                      [(value)]="p.vehicle.model"
                      [disabled]="busy()"
                  /></label>
                  <label
                    >Año del vehículo<input
                      name="vehicleYear"
                      type="number"
                      min="1886"
                      [max]="maxYear"
                      [(ngModel)]="p.vehicle.year"
                  /></label>
                } @else {
                  <p>
                    Vehículo: {{ donorName(p.donorId) }}. Se completa desde el
                    auto donante.
                  </p>
                }
                @if (!p.donorId && p.condition !== 'nuevo') {
                  <piece-usage [(usage)]="p.usage" [disabled]="busy()" />
                }
                <label
                  >Condición<select name="condition" [(ngModel)]="p.condition">
                    @if (!p.donorId || p.condition === 'nuevo') { <option value="nuevo">Nuevo</option> }
                    <option value="buen_estado">Buen estado</option>
                    <option value="en_desarme">En desarme</option>
                    <option value="con_detalles">Con detalles</option>
                    <option value="para_reparar">
                      Para reparar o repuestos
                    </option>
                  </select></label
                ><label
                  >Precio final por unidad en CLP<input
                    name="price"
                    type="number"
                    min="1"
                    max="2000000000"
                    [(ngModel)]="p.price"
                    placeholder="Vacío: Sin precio" /></label
                ><label
                  >Cantidad<input
                    name="stock"
                    type="number"
                    min="1"
                    max="99999"
                    step="1"
                    [(ngModel)]="p.stock" /></label
                ><label
                  >Disponibilidad<select
                    name="availability"
                    [(ngModel)]="p.availability"
                  >
                    <option value="disponible">Disponible</option>
                    <option value="vendida">Vendida</option>
                  </select></label
                ><label
                  >VIN <small>Opcional</small
                  ><input
                    name="partVin"
                    maxlength="17"
                    [(ngModel)]="p.vin" /></label
                ><label
                  >Estado de publicación<select
                    name="partState"
                    [(ngModel)]="p.state"
                  >
                    <option value="borrador">Borrador</option>
                    <option value="publicado">Publicada</option>
                    <option value="pausado">Pausada</option>
                    <option value="archivado">Archivada</option>
                  </select></label
                ><label class="span-2"
                  >Descripción y defectos conocidos<textarea
                    name="description"
                    maxlength="1200"
                    [(ngModel)]="p.description"
                  ></textarea>
                </label>
                  @if (conditionConflict(p)) {
                    <p class="field-error" role="status">Revisa la condición y la descripción. Indican estados distintos para la misma pieza.</p>
                  }
              </div>
              <p class="muted">
                Agrupa unidades con el mismo estado y precio. Si tienen daños
                distintos, publícalas por separado.
              </p>
              <p class="muted">
                Buen estado: sin daños conocidos que afecten su uso. Con
                detalles: describe el desgaste o daño. Para reparar o repuestos:
                explica qué necesita reparación.
              </p>
              @if (p.donorId) {
                <p>La foto de la pieza es opcional. Si no subes una, se mostrará la foto del auto de origen cuando esté disponible.</p>
                @if (!p.media.length && donorImage(p.donorId); as origin) {
                  <img width="100" [src]="origin.thumbnail_url || origin.url" alt="Auto de origen" />
                }
              }
              <div class="photos">
                @for (image of p.media || []; track image.id) {
                  <div>
                    <img
                      [src]="image.thumbnail_url"
                      alt="Foto real de la pieza"
                    /><button
                      type="button"
                      class="text-link"
                      (click)="removePhoto(image.id, 'pieza')"
                    >
                      Quitar
                    </button>
                  </div>
                }
              </div>
              @if (data()?.sellerPlan?.id !== 'fundador' && p.media.length > (data()?.sellerPlan?.photoLimit || 1)) {
                <p>
                  Conservamos tus fotos. Solo se muestran públicamente las
                  primeras que permite tu plan.
                </p>
              }
              <label class="file-label"
                >Agregar foto real de esta unidad
                <small
                  >{{photoCount(p.media.length)}} ·
                  se puede publicar sin foto. Al seleccionar una foto se guarda
                  inmediatamente y, si la pieza es nueva, se crea como
                  borrador.</small
                ><input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  [disabled]="
                    data()?.sellerPlan?.id !== 'fundador' && p.media.length >= (data()?.sellerPlan?.photoLimit || 1)
                  "
                  (change)="photo('pieza', $event)" /></label
              >
              @if (data()?.sellerPlan?.id === 'gratis') {
                <upcoming-action label="Fotos adicionales" />
              }
              <button class="button full">
                {{ busy() ? 'Guardando…' : 'Guardar pieza' }}
              </button>
            </fieldset>
          </form>
        </section>
      </div>
    }
    @if (batchAuto; as auto) {
      <div class="editor-overlay">
        <section
          class="editor-dialog wide batch-editor"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-title"
        >
          <div class="section-heading">
            <div>
              <span class="eyebrow"
                >{{ auto.make }} {{ auto.model }} {{ auto.year }}</span
              >
              <h2 id="batch-title">Seleccionar repuestos</h2>
            </div>
            <button class="text-link" (click)="closeEditor()">Cerrar</button>
          </div>
          <p class="batch-intro">
            Las fotos son opcionales. Si no subes una foto de la pieza, se usará la del auto en desarme cuando esté disponible, sin ocupar cupo.
          </p>
          <p class="muted">Las piezas de este auto no consumen los cupos de piezas sueltas. Publica el auto para que sus repuestos sean visibles.</p>
          <label class="batch-search"
            ><img src="/assets/icons/magnifying-glass.svg" alt="" /><input
              type="search"
              aria-label="Buscar repuesto"
              [(ngModel)]="batchQuery"
              placeholder="Buscar repuesto…"
          /></label>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          <form (ngSubmit)="saveBatch(true)" novalidate>
            <fieldset [disabled]="busy() || !canEdit()">
              <div class="section-heading batch-toolbar">
                <label class="check"
                  ><input
                    type="checkbox"
                    [checked]="allBatchSelected()"
                    [indeterminate]="
                      someVisibleBatchSelected() && !allBatchSelected()
                    "
                    (change)="selectAllBatch($event)"
                  />Seleccionar todo</label
                >
                <span
                  >{{ selectedVisibleBatchCount() }} de
                  {{ visibleBatchRows().length }}</span
                >
              </div>
              <div class="batch-list" aria-label="Piezas del auto donante">
                @for (row of visibleBatchRows(); track row.id) {
                  <details
                    class="batch-piece"
                    [class.selected]="row.selected"
                    [open]="row.expanded"
                    (toggle)="row.expanded = $any($event.target).open"
                  >
                    <summary>
                      <input
                        type="checkbox"
                        [name]="row.id + 'selected'"
                        [ngModel]="row.selected"
                        (ngModelChange)="selectBatchRow(row, $event)"
                        (click)="$event.stopPropagation()"
                        [attr.aria-label]="
                          row.name || 'Seleccionar nueva pieza'
                        "
                      />
                      <span>{{ row.name || 'Nueva pieza' }}</span>
                      <img
                        class="batch-chevron"
                        src="/assets/icons/chevron-down.svg"
                        alt=""
                      />
                    </summary>
                    <div class="batch-piece-fields">
                      @if (row.custom) {
                        <label class="batch-full"
                          >Nombre de la pieza<input
                            [name]="row.id + 'name'"
                            [(ngModel)]="row.name"
                            maxlength="120"
                            placeholder="Nombre y posición"
                        /></label>
                      }
                      <label
                        >Precio CLP<input
                          [name]="row.id + 'price'"
                          [(ngModel)]="row.price"
                          [disabled]="!row.selected || busy()"
                          [attr.aria-label]="'Precio de ' + row.name"
                          type="number"
                          inputmode="numeric"
                          min="1"
                          max="2000000000"
                          placeholder="$ 0"
                      /></label>
                      <label
                        >Estado<app-inventory-select
                          [label]="'Estado de ' + row.name"
                          [options]="conditions"
                          [labels]="conditionLabels"
                          [allowCustom]="false"
                          [(value)]="row.condition"
                          [disabled]="!row.selected || busy()"
                      /></label>
                      @if (row.selected && needsDescription(row)) {
                        <label class="batch-full"
                          >Detalles o daños<input
                            [name]="row.id + 'description'"
                            [(ngModel)]="row.description"
                            [attr.aria-label]="'Detalles de ' + row.name"
                            placeholder="Describe daños o detalles"
                            maxlength="1200"
                        /></label>
                      }
                      <div class="batch-full batch-photos">
                        <label>Fotos de la pieza (opcional)
                          <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple
                            [disabled]="busy() || !row.selected || row.files?.length >= photoLimit()"
                            (change)="pickImages(row,$event)" />
                        </label>
                        <small>{{row.files?.length || 0}} seleccionadas · {{photoLimit() === unlimited ? 'Sin límite de plan' : 'Disponibles: ' + (photoLimit() - (row.files?.length || 0))}}</small>
                        @for (file of row.files; track $index) {
                          <button type="button" class="text-link" [disabled]="busy()" (click)="row.files.splice($index,1)">Quitar {{file.name}}</button>
                        }
                      </div>
                      <label class="batch-availability"
                        >Disponible para venta<input
                          type="checkbox"
                          role="switch"
                          [name]="row.id + 'available'"
                          [(ngModel)]="row.available"
                          [disabled]="!row.selected || busy()"
                          [attr.aria-label]="row.name + ' disponible'"
                      /></label>
                    </div>
                  </details>
                } @empty {
                  <p class="stock-empty">
                    No encontramos ese repuesto. Puedes agregar otra pieza.
                  </p>
                }
              </div>
              <button
                type="button"
                class="text-link batch-add"
                (click)="addCustomBatch()"
              >
                + Agregar otra pieza
              </button>
              <p class="muted">
                Para publicar, completa precio y estado de cada pieza
                seleccionada. Describe los daños cuando corresponda. Las fotos
                se agregan después.
              </p>
              <div class="batch-footer">
                <p class="batch-selection-count" role="status">
                  <img src="/assets/icons/cube.svg" alt="" />{{ batch.length }}
                  {{
                    batch.length === 1
                      ? 'repuesto seleccionado'
                      : 'repuestos seleccionados'
                  }}
                </p>
                <div class="actions batch-save-actions">
                  <button class="button" [disabled]="!canEdit() || !batch.length">
                    {{
                      busy()
                        ? 'Guardando…'
                        : 'Guardar y publicar (' + batch.length + ')'
                    }}
                  </button>
                  <button
                    type="button"
                    class="button secondary"
                    [disabled]="busy() || !batch.length"
                    (click)="saveBatch(false)"
                  >
                    {{ busy() ? 'Guardando…' : 'Guardar como borrador' }}
                  </button>
                  <button
                    type="button"
                    class="text-link"
                    (click)="closeEditor()"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </fieldset>
          </form>
        </section>
      </div>
    }
  </section>`,
})
export class InventoryPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  private changeDetector = inject(ChangeDetectorRef);
  route = inject(ActivatedRoute);
  data = signal<any>(null);
  remainingListings = remainingListings;
  private savedEditor = '';
  @Input() account = false;
  readonly branchManagementEnabled = branchManagementEnabled;
  photoLimit(auto = false) {
    const plan = this.data()?.sellerPlan;
    return plan?.id === 'fundador' ? Infinity : auto ? 3 : plan?.photoLimit ?? 1;
  }
  photoCount(count: number, auto = false) {
    const max = this.photoLimit(auto);
    return max === Infinity ? `${count} fotos · Sin límite de plan` :
      `${count} de ${max} fotos · Disponibles para subir: ${Math.max(0,max-count)}`;
  }
  donorImage(id: string) {
    return id && this.data()?.donors.find((a:any)=>a.id === id)?.media?.[0];
  }
  tab = 'inventory';
  query = '';
  origin = '';
  preview: { url: string; label: string } | null = null;
  rowAction: { type: 'auto' | 'pieza'; row: any } | null = null;
  donorDraft: any = null;
  partDraft: any = null;
  looseOpen = false;
  batchAuto: any = null;
  batchRows: any[] = [];
  batchQuery = '';
  get batch() {
    return this.batchRows.filter((p) => p.selected);
  }
  transmissions = ['Manual', 'Automática', 'Mixta'];
  conditions = [
    'buen_estado',
    'en_desarme',
    'con_detalles',
    'para_reparar',
  ];
  conditionLabels = Object.fromEntries(
    this.conditions.map((v) => [v, conditionLabel(v)]),
  );
  condition = conditionLabel;
  publication = publicationLabel;
  statusLabel = storeStatusLabel;
  catalogDraft: {
    id?: string;
    kind: CatalogEntry['kind'];
    name: string;
    make?: string;
  } = { kind: 'make', name: '', make: '' };
  catalogFilter = 'all';
  catalogLabels = { make: 'Marca', model: 'Modelo', part: 'Pieza' };
  catalogEntries(): CatalogEntry[] {
    return (this.data()?.catalog || []).filter(
      (entry: CatalogEntry) =>
        this.catalogFilter === 'all' || entry.kind === this.catalogFilter,
    );
  }
  resetCatalogDraft() {
    this.catalogDraft = { kind: this.catalogDraft.kind, name: '', make: '' };
  }
  editCatalogEntry(entry: CatalogEntry) {
    this.catalogDraft = { ...entry };
    this.error.set('');
  }
  async saveCatalogEntry() {
    if (!this.canEdit()) return;
    const { id, ...entry } = this.catalogDraft;
    await this.task(async () => {
      const result = await this.client.request(
        '/inventory/catalog' + (id ? '/' + id : ''),
        id ? 'PUT' : 'POST',
        entry,
        true,
      );
      this.data.update((data) => ({ ...data, catalog: result.catalog }));
      this.resetCatalogDraft();
      this.notice.set('Opción guardada en tu catálogo.');
    });
  }
  async removeCatalogEntry(entry: CatalogEntry) {
    if (!this.canEdit()) return;
    await this.task(async () => {
      const result = await this.client.request(
        '/inventory/catalog/' + entry.id,
        'DELETE',
        undefined,
        true,
      );
      this.data.update((data) => ({ ...data, catalog: result.catalog }));
      if (this.catalogDraft.id === entry.id) this.resetCatalogDraft();
      this.notice.set('Opción quitada de tu catálogo.');
    });
  }
  makes() {
    return vehicleMakes(
      inventoryOptions(this.client.config(), this.data()?.catalog),
    );
  }
  models(make: string) {
    return vehicleModels(
      inventoryOptions(this.client.config(), this.data()?.catalog),
      make,
    );
  }
  suggestions() {
    return pieceSuggestions(this.client.config(), this.data()?.catalog);
  }
  changeDonor() {
    const d = this.data()?.donors.find(
      (d: any) => d.id === this.partDraft.donorId,
    );
    if (d)
      this.partDraft.vehicle = { make: d.make, model: d.model, year: d.year };
  }
  profile: any = {};
  editingProfile = false;
  maxYear = new Date().getFullYear() + 1;
  billingReturn = false;
  canManageSubscription() {
    const subscription = this.data()?.subscription;
    return this.data()?.sellerPlan?.id === 'fundador' || subscriptionSalesEnabled || !!(subscription && (subscription.status !== 'cancelled' ||
      subscription.settlementPending || subscription.reviewRequired || this.data()?.sellerPlan?.id !== 'gratis'));
  }
  ngOnInit() {
    if (typeof window === 'undefined') return;
    let first=true;
    this.route.queryParams.subscribe((params) => {
      if (this.account) { this.tab = 'profile'; return; }
      this.billingReturn = params['billing'] === 'return';
      const next = this.billingReturn ? 'subscription' : params['tab'];
      if (next === 'subscription' && this.data() && !this.canManageSubscription()) {
        this.tab = 'inventory';
        return;
      }
      this.tab = ['ads', 'profile', 'catalog', 'subscription', 'statistics', 'team', 'branches'].includes(
        next,
      )
        ? next
        : 'inventory';
      this.notice.set('');
      this.error.set('');
      if(!first && this.tab!=='ads'&&!this.data()&&!this.busy())void this.load();
      first=false;
    });
    if(this.tab!=='ads')void this.load();
  }
  readonly reloadBusiness = () => this.refresh();
  async refresh() {
    const [result] = await Promise.all([
      this.client.request('/inventory', 'GET', undefined, true),
      this.client.loadConfig(true),
    ]);
    this.data.set(result);
    if (this.tab === 'subscription' && !this.canManageSubscription()) this.tab = 'inventory';
    this.resetProfile();
    const account = this.client.profile();
    if (
      this.tab === 'subscription' &&
      account?.showPlanWelcome &&
      result.sellerPlan &&
      this.client.config()?.sellerPlans?.length
    ) {
      await this.client.request('/business/plans-seen', 'POST', {}, true);
      this.client.profile.update((profile) =>
        profile?.uid === account.uid
          ? { ...profile, showPlanWelcome: false }
          : profile,
      );
    }
  }
  async acknowledgeFounder() {
    await this.task(async () => {
      await this.client.request('/business/founder-seen','POST',{},true);
      this.data.update(d=>({...d,showFounderWelcome:false}));
      this.client.profile.update(p=>p ? {...p,showFounderWelcome:false} : p);
    });
  }
  resetProfile() {
    const store = this.data().store;
    const pending = store.private.pendingIdentity ?? {};
    this.profile = {
      name: store.name,
      type: pending.type ?? store.type,
      phone: pending.phone ?? store.phone,
      region: store.region || '',
      city: store.city || '',
      commune: store.commune,
      address: store.private.address || store.profile.address || '',
      location: store.private.location || store.profile.location || null,
      publicAddress: !!(store.profile.address || store.profile.location),
      link: store.profile.link || '',
      whatsapp: pending.whatsapp ?? !!store.profile.whatsapp,
      status: store.status,
      revision: store.revision,
      responsibleName: pending.responsibleName ?? store.private.responsibleName,
      responsibleRut: pending.responsibleRut ?? store.private.responsibleRut,
      description:store.profile.description,hours:store.profile.hours,social:store.profile.social,pickup:store.profile.pickup===true,delivery:store.profile.delivery,shipping:store.profile.shipping,
    };
  }
  openProfileEditor() {
    this.resetProfile();
    this.editingProfile = true;
    this.notice.set('');
    this.error.set('');
  }
  cancelProfileEdit() {
    this.resetProfile();
    this.editingProfile = false;
    this.error.set('');
  }

  async load() {
    await this.task(() => this.refresh());
  }
  canEdit() {
    return (
      !this.busy() &&
      !['suspendido', 'pendiente_activacion'].includes(
        this.data()?.store.status,
      )
    );
  }
  vehicleName(auto: any) {
    return (
      [auto.make, auto.model, auto.year].filter(Boolean).join(' ') ||
      'Auto sin identificar'
    );
  }
  reference(...values: string[]) {
    return values.filter(Boolean).join(' · ');
  }
  donorState(state: string) {
    return (
      (
        {
          borrador: 'Borrador',
          publicado: 'Publicado',
          archivado: 'Archivado',
        } as Record<string, string>
      )[state] || state
    );
  }
  partStatus(p: any) {
    if (p.overLimit) return 'Oculta por límite del plan';
    return p.availability === 'vendida' ? 'Vendida' : this.publication(p.state);
  }
  openPreview(dialog: HTMLDialogElement, url: string, label: string) {
    this.preview = { url, label };
    this.changeDetector.detectChanges();
    dialog.showModal();
  }
  openActions(dialog: HTMLDialogElement, type: 'auto' | 'pieza', row: any) {
    this.rowAction = { type, row };
    this.changeDetector.detectChanges();
    dialog.showModal();
  }
  clearActions(dialog: HTMLDialogElement) {
    if (!dialog.open) this.rowAction = null;
  }
  showDonorParts(auto: any, heading: HTMLElement) {
    this.origin = auto.id;
    this.query = '';
    heading.focus();
    heading.scrollIntoView({ block: 'start' });
  }
  filteredDonors() {
    const query = normalized(this.query);
    return (this.data()?.donors || []).filter((d: any) =>
      normalized(`${d.make} ${d.model} ${d.year} ${d.internal_code}`).includes(
        query,
      ),
    );
  }
  filteredParts() {
    const query = normalized(this.query);
    return (this.data()?.parts || []).filter(
      (p: any) =>
        (!this.origin ||
          (this.origin === 'loose'
            ? !p.donor_id
            : p.donor_id === this.origin)) &&
        normalized(
          `${p.name} ${p.part_number} ${p.details.internalCode} ${p.vehicle_make} ${p.vehicle_model} ${p.vehicle_year}`,
        ).includes(query),
    );
  }
  piecesFor(id: string) {
    return this.data()?.parts.filter((p: any) => p.donor_id === id).length || 0;
  }
  donorName(id: string) {
    const d = this.data()?.donors.find((d: any) => d.id === id);
    return d ? `${d.make} ${d.model} ${d.year}` : 'Pieza suelta';
  }
  openDonor(d?: any) {
    this.closeEditor(false);
    this.donorDraft = d
      ? {
          ...structuredClone(d),
          internalCode: d.internal_code,
          version: d.details.version,
          transmission: d.details.transmission,
          notes: d.details.notes,
          vin: d.details.vin || '',
        }
      : {
          id: uid(),
          revision: 0,
          make: '',
          model: '',
          year: null,
          engine: '',
          version: '',
          transmission: '',
          internalCode: '',
          vin: '',
          notes: '',
          state: 'borrador',
          media: [],
        };
    this.savedEditor = JSON.stringify(this.donorDraft);
  }
  inputPart(p: any) {
    return {
      ...structuredClone(p),
      ...p.details,
      partNumber: p.part_number,
      donorId: p.donor_id,
      description: p.details.description || p.description,
      vehicle: {
        make: p.vehicle_make,
        model: p.vehicle_model,
        year: p.vehicle_year,
      },
      confirmAvailability: false,
    };
  }
  newPart() {
    return {
      id: uid(),
      revision: 0,
      donorId: null,
      name: '',
      system: 'Otros',
      partNumber: '',
      vin: '',
      stock: 1,
      price: null,
      condition: 'buen_estado',
      state: 'borrador',
      availability: 'disponible',
      position: '',
      description: '',
      internalCode: '',
      brand: '',
      vehicle: { make: '', model: '', year: null },
      media: [],
      confirmAvailability: false,
    };
  }
  openPart(p?: any) {
    this.closeEditor(false);
    if (!p) {
      this.looseOpen = true;
      return;
    }
    this.partDraft = this.inputPart(p);
    this.savedEditor = JSON.stringify(this.partDraft);
  }
  async looseSaved(result: { count: number; published: boolean }) {
    this.looseOpen = false;
    await this.task(async () => {
      await this.refresh();
      this.notice.set(
        `${result.count} ${result.count === 1 ? 'pieza' : 'piezas'} ${result.published ? (result.count === 1 ? 'publicada' : 'publicadas') : result.count === 1 ? 'guardada como borrador' : 'guardadas como borrador'}.`,
      );
    });
  }
  duplicate(p: any) {
    this.openPart(p);
    Object.assign(this.partDraft, {
      id: uid(),
      revision: 0,
      stock: 1,
      state: 'borrador',
      internalCode: '',
      media: [],
      confirmAvailability: false,
    });
    this.notice.set(
      'Copia creada como borrador. Confirma los datos de esta unidad.',
    );
  }
  hasPendingEditorChanges() {
    const draft = this.donorDraft || this.partDraft;
    return !!(
      this.looseOpen ||
      this.batch.length ||
      (draft && JSON.stringify(draft) !== this.savedEditor)
    );
  }
  closeEditor(ask = true) {
    if (ask && this.busy()) return;
    if (
      ask &&
      this.hasPendingEditorChanges() &&
      !confirm(
        '¿Cerrar el editor? Guarda primero los cambios que quieras conservar.',
      )
    )
      return;
    this.error.set('');
    this.notice.set('');
    this.looseOpen = false;
    this.donorDraft = null;
    this.partDraft = null;
    this.batchAuto = null;
    this.batchRows = [];
    this.savedEditor = '';
  }
  @HostListener('window:beforeunload', ['$event']) warnBeforeUnload(
    event: BeforeUnloadEvent,
  ) {
    if (this.hasPendingEditorChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  canLeave() {
    return (
      !this.hasPendingEditorChanges() ||
      confirm(
        'Hay un editor abierto. ¿Salir sin guardar los cambios pendientes?',
      )
    );
  }
  async saveDonor(loadPieces: boolean) {
    await this.task(async () => {
      const draft = this.donorDraft;
      if (
        loadPieces &&
        (!draft.make.trim() ||
          !draft.model.trim() ||
          !Number.isInteger(draft.year) ||
          draft.year < 1886 ||
          draft.year > this.maxYear)
      ) {
        this.error.set(
          'Completa la marca, el modelo y un año válido para cargar las piezas.',
        );
        return;
      }
      await this.client.request(
        '/inventory/donors/' + draft.id,
        'PUT',
        { ...draft, archiveParts: draft.state === 'archivado' },
        true,
      );
      await this.refresh();
      const saved = this.data().donors.find((d: any) => d.id === draft.id);
      if (loadPieces) this.openBatch(saved);
      else this.closeEditor(false);
      this.notice.set('Auto guardado.');
    });
  }
  async savePart() {
    await this.task(async () => {
      const draft = this.partDraft;
      await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts: [draft] },
        true,
      );
      await this.refresh();
      const saved = this.data().parts.find((p: any) => p.id === draft.id);
      Object.assign(draft, this.inputPart(saved));
      this.savedEditor = JSON.stringify(draft);
      this.notice.set('Pieza guardada.');
    });
  }
  async quick(p: any, state: string) {
    await this.task(async () => {
      await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts: [{ ...this.inputPart(p), state }] },
        true,
      );
      await this.refresh();
      this.notice.set('Estado actualizado.');
    });
  }
  async sold(p: any) {
    await this.task(async () => {
      await this.client.request(
        '/inventory/parts',
        'PUT',
        {
          parts: [
            {
              ...this.inputPart(p),
              stock: 0,
              availability: 'vendida',
              confirmAvailability: true,
            },
          ],
        },
        true,
      );
      await this.refresh();
      this.notice.set(
        'Pieza marcada como vendida y retirada de los resultados.',
      );
    });
  }
  async archiveDonor(auto: any) {
    if (
      !confirm(
        '¿Archivar este auto y sus piezas? Dejarán de verse en el catálogo y conservarás sus datos.',
      )
    )
      return;
    await this.task(async () => {
      await this.client.request(
        '/inventory/donors/' + auto.id,
        'PUT',
        {
          ...auto,
          internalCode: auto.internal_code,
          ...auto.details,
          state: 'archivado',
          archiveParts: true,
        },
        true,
      );
      await this.refresh();
      this.notice.set('Auto y piezas archivados.');
    });
  }
  async deleteInventory(type: 'auto' | 'pieza', row: any) {
    const message =
      type === 'auto'
        ? '¿Eliminar definitivamente este auto, todas sus piezas y sus fotos? Esta acción no se puede deshacer.'
        : '¿Eliminar definitivamente esta pieza y sus fotos? Esta acción no se puede deshacer.';
    if (!confirm(message)) return;
    await this.task(async () => {
      await this.client.request(
        '/inventory/' + (type === 'auto' ? 'donors/' : 'parts/') + row.id,
        'DELETE',
        { revision: row.revision },
        true,
      );
      await this.refresh();
      this.notice.set(
        type === 'auto' ? 'Auto y piezas eliminados.' : 'Pieza eliminada.',
      );
    });
  }
  openBatch(auto: any) {
    this.closeEditor(false);
    this.batchAuto = structuredClone(auto);
    this.batchQuery = '';
    this.batchRows = this.suggestions().map((name) => ({
      ...this.newPart(),
      name,
      selected: false,
      expanded: false,
      available: true,
      donorId: auto.id,
    }));
  }
  visibleBatchRows() {
    const query = normalized(this.batchQuery);
    return this.batchRows.filter((row) => normalized(row.name).includes(query));
  }
  selectedVisibleBatchCount() {
    return this.visibleBatchRows().filter((row) => row.selected).length;
  }
  someVisibleBatchSelected() {
    return this.visibleBatchRows().some((row) => row.selected);
  }
  allBatchSelected() {
    const rows = this.visibleBatchRows();
    return rows.length > 0 && rows.every((row) => row.selected);
  }
  selectBatchRow(row: any, selected: boolean) {
    row.selected = selected;
    row.expanded = selected;
  }
  selectAllBatch(event: Event) {
    const selected = (event.target as HTMLInputElement).checked;
    this.visibleBatchRows().forEach((row) => {
      row.selected = selected;
      if (!selected) row.expanded = false;
    });
  }
  addCustomBatch() {
    if (this.batch.length >= 100) {
      this.error.set('Guarda este lote antes de continuar.');
      return;
    }
    this.batchQuery = '';
    this.batchRows.push({
      ...this.newPart(),
      selected: true,
      expanded: true,
      custom: true,
      available: true,
      donorId: this.batchAuto.id,
    });
  }
  readonly conditionConflict = conditionConflict;
  needsDescription(p: any) {
    return !['nuevo', 'buen_estado'].includes(p.condition);
  }
  readonly unlimited = Infinity;
  pickImages(row:any,event:Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    this.error.set('');
    const next = [...(row.files || []), ...files];
    if (next.length > this.photoLimit()) {
      this.error.set('Superas el cupo de fotos de esta pieza.');
    } else if (files.some(file=>file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))) {
      this.error.set('Usa fotos JPG, PNG, WebP o AVIF de hasta 8 MB.');
    } else row.files = next;
  }
  async saveBatch(publish = true) {
    if (!this.batch.length) return;
    if (this.batch.length > 100) {
      this.error.set('Selecciona hasta 100 piezas por lote.');
      return;
    }
    if (publish) {
      if (this.batchAuto.state !== 'publicado') {
        this.error.set('Publica el auto en desarme antes de publicar sus piezas. Puedes guardarlas como borrador.');
        return;
      }
      const invalid = this.batch.find(
        (p) =>
          !p.name.trim() ||
          !Number.isInteger(p.price) ||
          p.price < 1 ||
          p.price > 2000000000 ||
          !this.conditions.includes(p.condition) ||
          (this.needsDescription(p) && !p.description.trim()),
      );
      if (
        invalid ||
        !this.batchAuto.make ||
        !this.batchAuto.model ||
        !this.batchAuto.year
      ) {
        if (invalid) {
          this.batchQuery = '';
          invalid.expanded = true;
        }
        this.error.set(
          'Completa nombre, precio válido y estado de todas las piezas seleccionadas. Describe los daños cuando corresponda. No se guardó el lote.',
        );
        return;
      }
    }
    await this.task(async () => {
      const uploads = this.batch.flatMap(row => (row.files || []).map((file:File) => ({file,id:row.id,name:row.name})));
      const parts = this.batch.map(
        ({ selected, expanded, custom, available, files, ...p }) => ({
          ...p,
          usage: 'Usada',
          stock: available ? 1 : 0,
          availability: available ? 'disponible' : 'vendida',
          state: publish ? 'publicado' : 'borrador',
        }),
      );
      const result = await this.client.request(
        '/inventory/parts',
        'PUT',
        { parts, requireComplete: publish },
        true,
      );
      this.batchRows = [];
      this.batchAuto = null;
      const failed = new Set<string>();
      for (const upload of uploads) {
        try { await this.client.upload('pieza', upload.id, upload.file); }
        catch { failed.add(upload.name); }
      }
      await this.refresh();
      if (failed.size) this.error.set('Piezas guardadas. Reintenta las fotos desde Editar pieza en ' + [...failed].join(', '));
      this.notice.set(
        `${result.published} piezas publicadas y ${result.drafts} borradores guardados.`,
      );
    });
  }
  async feature(part: any) {
    await this.task(async () => {
      await this.client.request(
        '/inventory/parts/' + part.id + '/featured',
        'PUT',
        { enabled: !part.featured },
        true,
      );
      await this.refresh();
      this.notice.set(
        part.featured ? 'Destacado retirado.' : 'Pieza destacada.',
      );
    });
  }
  async photo(type: string, event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    if (!file) return;
    await this.task(async () => {
      const draft = type === 'auto' ? this.donorDraft : this.partDraft;
      if (!draft.revision) {
        if (type === 'auto')
          await this.client.request(
            '/inventory/donors/' + draft.id,
            'PUT',
            { ...draft, state: 'borrador' },
            true,
          );
        else
          await this.client.request(
            '/inventory/parts',
            'PUT',
            { parts: [{ ...draft, state: 'borrador' }] },
            true,
          );
        await this.refresh();
        const saved = (
          type === 'auto' ? this.data().donors : this.data().parts
        ).find((x: any) => x.id === draft.id);
        draft.revision = saved.revision;
        this.savedEditor = JSON.stringify({ ...draft, state: 'borrador' });
      }
      const photo = await this.client.upload(type, draft.id, file);
      draft.media.push(photo);
      this.updateInventoryMedia(type, draft);
      this.notice.set('Foto guardada.');
    });
    input.value = '';
  }
  async removePhoto(id: string, type: string) {
    await this.task(async () => {
      await this.client.request('/media/' + id, 'DELETE', undefined, true);
      const draft = type === 'auto' ? this.donorDraft : this.partDraft;
      draft.media = draft.media.filter((p: any) => p.id !== id);
      this.updateInventoryMedia(type, draft);
    });
  }
  updateInventoryMedia(type: string, draft: any) {
    const key = type === 'auto' ? 'donors' : 'parts';
    if (this.savedEditor) {
      const saved = JSON.parse(this.savedEditor);
      saved.media = [...draft.media];
      this.savedEditor = JSON.stringify(saved);
    }
    this.data.update((current) => ({
      ...current,
      [key]: current[key].map((row: any) =>
        row.id === draft.id ? { ...row, media: [...draft.media] } : row,
      ),
    }));
  }
  async saveProfile() {
    await this.task(async () => {
      const { name, address, region, city, commune, location, ...editable } = this.profile;
      await this.client.request(
        '/inventory/profile',
        'PUT',
        editable,
        true,
      );
      await this.refresh();
      this.editingProfile = false;
      this.notice.set('Perfil del negocio actualizado.');
    });
  }
}
