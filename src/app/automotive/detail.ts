import { UiIcon } from './ui-icon';
import { FraudReport } from './fraud-report';
import { StoreSeal, WhatsappNotice } from './store-trust';
import { conditionLabel, availabilityLabel } from './piece-fields';
import { Component, computed, inject, signal, OnInit, HostListener } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { setPageMeta } from './seo';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AutoClient, errorText, slug } from './client';
import { AsyncPage, PartCard } from './shared';
import { StoreContact } from './store-contact';
import { CustomerRatings } from './customer-ratings';
import { A11yModule } from '@angular/cdk/a11y';

@Component({
  standalone: true,
  imports: [UiIcon, FraudReport, StoreSeal, WhatsappNotice, CommonModule, RouterLink, PartCard, StoreContact, A11yModule, CustomerRatings],
  template: `<section
    class="container section product-detail"
    [class.has-contact-bar]="kind === 'piezas' && store()?.phone"
  >
    @if (kind === 'negocios') {
      <a class="back-link" routerLink="/negocios">← Volver al directorio</a>
    } @else {
      <a class="back-link" routerLink="/buscar">← Volver a buscar</a>
    }
    @if (error()) {
      <div role="alert" class="alert error">
        {{ error() }} <button (click)="load()">Reintentar</button>
      </div>
    }
    @if (busy() && !item()) {
      <div
        class="detail-loading"
        role="status"
        aria-label="Cargando publicación"
      >
        <span class="loading-sr-only">Cargando publicación…</span>
        <div aria-hidden="true">
          @if (kind === 'negocios') {
            <div class="store-loading">
              <div class="skeleton-block skeleton-line"></div>
              <div class="skeleton-block skeleton-title"></div>
              <div class="skeleton-block skeleton-line"></div>
            </div>
          } @else {
          <div class="detail-grid">
            <div class="detail-photo-skeleton skeleton-block"></div>
            <div class="detail-info-skeleton">
              <div class="skeleton-block skeleton-line"></div>
              <div class="skeleton-block skeleton-title"></div>
              <div class="skeleton-block skeleton-price"></div>
              <div class="skeleton-block skeleton-line"></div>
              <div class="skeleton-block detail-text-skeleton"></div>
              <div class="skeleton-block detail-text-skeleton"></div>
              <div class="skeleton-block detail-action-skeleton"></div>
            </div>
          </div>
          }
          <div class="skeleton-block detail-contact-skeleton"></div>
        </div>
      </div>
    }
    @if (item(); as value) {
      <ng-template #checklist>
        <section class="donor-list">
          <h2>Piezas de este auto</h2>
          @if (kind === 'autos' && value.store?.profile?.whatsapp && value.parts?.length) {
            <p>Selecciona las piezas para consultarlas juntas por WhatsApp.</p>
          }
          @for (part of value.listedParts || value.parts || []; track part.id) {
            <div class="donor-row">
              <div class="part-choice">
                @if (kind === 'autos' && value.store?.profile?.whatsapp && part.available !== false) {
                  <input type="checkbox" [id]="'select-'+part.id" [checked]="selection.has(part.id)" (change)="toggle(part)" />
                }
                <label [attr.for]="'select-'+part.id">{{part.name}} @if (part.partNumber) { · {{part.partNumber}} }
                  <small>{{part.available === false ? 'Sin stock' : part.price ? (part.price | currency:'CLP':'symbol-narrow':'1.0-0') : 'Consultar precio'}}</small>
                </label>
              </div>
              @if (value.id === part.id) { <small>Actual</small> }
              @else {
                <a [routerLink]="['/piezas',part.id,slug(part.name)]" [attr.aria-label]="'Ver pieza ' + part.name">→</a>
              }
            </div>
          } @empty { <p>No hay piezas publicadas para este auto.</p> }
          @if (selection.size) { <p role="status">Piezas para consultar · {{selection.size}}</p> }
        </section>
      </ng-template>
      @if (value.demo || value.store?.demo) {
        <p class="alert demo-notice" role="note">
          DEMO · Publicación ficticia para pruebas. Sin venta ni retiro real.
        </p>
      }
      @if (kind === 'piezas') {
        <div class="detail-grid">
          <div class="gallery product-gallery badge-frame">
            <div class="photo-seals"><store-seal [external]="!!value.externalUrl" [overlay]="true" [verified]="value.store?.verified" [founder]="!!value.store?.founder" [date]="value.store?.verifiedAt" [criteria]="true" /></div>

            @if(value.externalUrl && value.media?.[0]?.reference){<small>Imagen referencial de Trovio · La pieza puede variar</small>}
            @if (photos().length) {
              <a
                class="product-main-photo"
                [href]="photos()[selectedPhoto()].url"
                (click)="$event.preventDefault(); expanded.set(true)"
                aria-label="Ampliar foto del producto"
              >
                <img
                  [src]="photos()[selectedPhoto()].url" referrerpolicy="no-referrer" (error)="fallback($event)"
                  [alt]="value.name + ', foto ' + (selectedPhoto() + 1)"
                />
                <span class="photo-expand"
                  ><img src="/assets/icons/arrows-out.svg" alt=""
                /></span>
              </a>
              @if (photos().length > 1) {
                <div class="product-thumbnails" aria-label="Fotos del producto">
                  @for (photo of photos(); track $index) {
                    <button
                      type="button"
                      [class.selected]="selectedPhoto() === $index"
                      [attr.aria-pressed]="selectedPhoto() === $index"
                      [attr.aria-label]="'Ver foto ' + ($index + 1)"
                      (click)="selectedPhoto.set($index)"
                    >
                      <img [src]="photo.thumb || photo.url" referrerpolicy="no-referrer" (error)="fallback($event)" alt="" />
                    </button>
                  }
                </div>
              }
            } @else {
              <div class="image-placeholder large">Sin foto de esta pieza</div>
            }
          </div>
          <article>
            <span class="piece-condition">{{
              condition(value.condition)
            }}</span>
            @if (!value.externalUrl && value.condition !== 'nuevo') {
              <span class="pill">{{ value.details.usage || 'Uso sin informar' }}</span>
            }
            @if (value.donorPhoto) { <p class="muted">Foto del auto de origen</p> }
            <h1>{{ value.name }}</h1>

            <p class="detail-price">
              @if (value.fromPrice && value.price && !chosen()) {
                Desde
              }
              {{
                value.price
                  ? (value.price | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                  : 'Consultar precio'
              }}
            </p>
            @if(value.externalUrl) {
              <div class="info-block external-offer">

                @if(value.details.partBrand){<p>Marca del repuesto · {{value.details.partBrand}}</p>}
                @for (place of value.store.locations; track $index){<p>{{place.commune}} · {{place.region}}</p>}
                @if(value.priceStatus==='aging' && value.price){<p class="pill">Precio pendiente de actualización</p>}
                <p>{{value.price ? 'Precio referencial registrado el' : 'Ficha registrada el'}} {{value.confirmedAt | date:'dd/MM/yyyy'}}. Confirma precio final, disponibilidad y compatibilidad en {{value.store.name}}.</p>
                <p>La compra se realiza en el sitio del vendedor. La indexación no implica una alianza con Trovio.</p>
                <a class="button" [href]="value.externalUrl" target="_blank" rel="noopener noreferrer nofollow">Ver en {{value.store.name}} <tv-icon name="external" /></a>
                <p><a routerLink="/terminos-condiciones">Condiciones</a> · <a routerLink="/contacto" [queryParams]="{motivo:'indexacion'}">Corregir o retirar ficha</a></p>
              </div>
            } @else {
            <div class="product-facts">
              <span
                ><img
                  src="/assets/icons/stack.svg"
                  alt=""
                  class="contact-icon"
                /><strong>{{ availability(value.availability) }}</strong></span
              >
              <span
                >{{ value.stock }}
                {{ value.stock === 1 ? 'unidad' : 'unidades' }}</span
              >
              <span
                ><img
                  src="/assets/icons/calendar-blank.svg"
                  alt=""
                  class="contact-icon"
                />Actualizada:
                {{ value.confirmedAt | date: 'dd/MM/yyyy' }}</span
              >
            </div>
            }
            @if (value.partNumber) {
              <p class="product-reference">
                <img
                  src="/assets/icons/tag.svg"
                  alt=""
                  class="contact-icon"
                />Código de referencia: <strong>{{ value.partNumber }}</strong>
              </p>
            }
            @if (value.details.vin) {
              <p>VIN: {{ value.details.vin }}</p>
            }
            @if (value.details.description) { <p>{{ value.details.description }}</p> }
            @if (value.store?.profile; as profile) {
              <div class="trust-row">
                @if (profile.pickup) { <span class="pill">Retiro en tienda</span> }
                @if (profile.delivery) { <span class="pill">Despacho local</span> }
                @if (profile.shipping) { <span class="pill">Envíos a regiones</span> }
              </div>
            }
            @if (value.donor) {
              <div class="info-block">
                <strong>Vehículo de origen</strong>
                <p>
                  <a
                    [routerLink]="[
                      '/autos',
                      value.donor.id,
                      slug(value.donor.make + ' ' + value.donor.model + ' ' + value.donor.year),
                    ]"
                    >{{ value.donor.make }} {{ value.donor.model }}
                    {{ value.donor.year }}</a
                  >
                  · {{ value.donor.engine || 'Motor no informado' }}
                </p>
                <p class="muted">
                  El origen no confirma por sí solo la aplicación a tu auto.
                </p>
              </div>
            }
            @if (!value.donor && (!value.externalUrl || value.vehicle?.make || value.vehicle?.model || value.vehicle?.year)) {
            <div class="info-block vehicle-reference">
              <img src="/assets/icons/car.svg" alt="" class="contact-icon" />
              <strong>Vehículo de referencia</strong>
              <p>
                {{ value.vehicle?.make }} {{ value.vehicle?.model }}
                {{ value.vehicle?.year }}
              </p>
              <p class="muted">
                Confirma con el negocio que esta pieza sirve para tu vehículo.
              </p>
            </div>
            } @else { <ng-container *ngTemplateOutlet="checklist" /> }
            @if (value.offers?.length > 1) {
              <fieldset>
                <legend>Elige una sucursal para contactar</legend>
                @for (o of value.offers; track o.id) {
                  <label
                    style="display:flex;gap:10px;align-items:center;padding:12px 0"
                  >
                    <input
                      style="width:auto"
                      type="radio"
                      name="sede"
                      [checked]="chosen() === o.id"
                      (change)="choose(o)"
                    />
                    <span
                      ><strong
                        >{{ o.name }} · {{ o.commune }}, {{ o.city }},
                        {{ o.region }}</strong
                      ><br />{{ o.address }} {{ o.hours }}<br />{{
                        o.price
                          ? (o.price
                            | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                          : 'Consultar'
                      }}
                      · {{ o.stock }} disponibles</span
                    >
                  </label>
                }
              </fieldset>
            }
            @if (store(); as business) {
              <store-contact
                [business]="business"
                [message]="message()"
                [sticky]="true"
                (contact)="
                  client.event($event, value.id, business.id, chosen())
                "
              />
            }
          </article>
        </div>
        @if (expanded()) {
          <div
            class="photo-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Foto ampliada del producto"
            cdkTrapFocus
            [cdkTrapFocusAutoCapture]="true"
            (click)="expanded.set(false)"
          >
            <button
              type="button"
              class="photo-close"
              aria-label="Cerrar foto ampliada"
              (click)="expanded.set(false)"
              cdkFocusInitial
            >
              <img src="/assets/icons/x.svg" alt="" />
            </button>
            <img
              [src]="photos()[selectedPhoto()].url" referrerpolicy="no-referrer" (error)="fallback($event)"
              [alt]="value.name"
              (click)="$event.stopPropagation()"
            />
          </div>
        }
      } @else if (kind === 'autos') {
        <span class="eyebrow">Auto en desarme</span>
        <h1>{{ value.make }} {{ value.model }} {{ value.year }}</h1>

        <p>
          {{ value.engine || 'Motor no informado' }} ·
          {{ value.details.transmission || 'Transmisión no informada' }}
        </p>
        <div class="badge-frame"><div class="photo-seals"><store-seal [overlay]="true" [verified]="value.store?.verified" [founder]="!!value.store?.founder" [date]="value.store?.verifiedAt" [criteria]="true" /></div><div class="gallery horizontal">
          @for (photo of value.media; track photo.id) {
            <img [src]="photo.url" [alt]="value.make + ' ' + value.model" />
          } @empty { <div class="image-placeholder">Auto sin fotos</div> }
        </div>
        </div><p>{{ value.details.notes }}</p>
        <ng-container *ngTemplateOutlet="checklist" />
        @if (value.parts?.length) {
          <a class="text-link" routerLink="/buscar" [queryParams]="{ donorId: value.id }">Buscar dentro de este auto →</a>
        }
        @if (store(); as business) {
          <store-contact [business]="business" [message]="message()" (contact)="client.event('contact', business.id)" />
        }
      } @else {
        @for (photo of value.profile.gallery; track photo.id) {
          @if (photo.kind === 'portada') {
            <img
              class="store-cover"
              [src]="photo.url"
              alt="Portada del negocio"
            />
          }
        }
        @if (value.logo) {
          <img
            [src]="value.logo"
            width="80"
            height="80"
            alt="Logotipo del negocio"
          />
        }
        @if (value.verified && value.profile.verificationMethod) {
          <details>
            <summary><store-seal [verified]="true" [founder]="!!value.founder" /> ¿Qué significa?</summary>
            <p>
              Trovio comprobó el establecimiento, su ubicación, el contacto comercial y la relación del
              responsable con el negocio mediante
              {{
                value.profile.verificationMethod === 'video'
                  ? 'video grabado'
                  : value.profile.verificationMethod
              }}
              @if (value.verifiedAt) { el {{ value.verifiedAt | date: 'dd/MM/yyyy' }} }. El sello no
              garantiza el inventario ni las transacciones.
            </p>
          </details>
        } @else { <store-seal [verified]="false" [founder]="!!value.founder" /> }
        <h1>{{ value.name }}</h1>
        <p>
          {{
            value.type === 'repuestera'
              ? 'Tienda de repuestos'
              : value.type === 'otros'
                ? 'Otros'
                : 'Desarmaduría'
          }}
          · {{ value.commune }}, {{ value.city }} · {{ value.region }}
        </p>
        <store-contact [business]="value" [message]="message()"
          (contact)="client.event('contact', value.id)" />
        <p>{{ value.profile.description }}</p>
        @if (value.profile.hours) {
          <p>Horario · {{ value.profile.hours }}</p>
        }
        <div class="trust-row">
          @if (value.profile.pickup) {
            <span class="pill">Retiro en tienda</span>
          }
          @if (value.profile.delivery) {
            <span class="pill">Despacho local</span>
          }
          @if (value.profile.shipping) {
            <span class="pill">Envíos a regiones</span>
          }
          @if (value.profile.social && isWhatsapp(value.profile.social)) {
            <whatsapp-notice #socialNotice [business]="value" (accepted)="client.event('contact', value.id)" />
            <button type="button" class="text-link" (click)="socialNotice.open(value.profile.social)">WhatsApp del perfil</button>
          } @else if (value.profile.social) {
            <a
              [href]="value.profile.social"
              rel="noopener noreferrer"
              target="_blank"
              >Redes sociales</a
            >
          }
        </div>
        <div class="trust-gallery">
          @for (photo of value.profile.gallery; track photo.id) {
            @if (photo.kind !== 'logo' && photo.kind !== 'portada') {
              <a [href]="photo.url" rel="noopener" target="_blank"
                ><img
                  [src]="photo.url"
                  loading="lazy"
                  [alt]="'Foto del local · ' + photo.kind"
              /></a>
            }
          }
        </div>
        @if (value.profile.address) {
          <p>{{ value.profile.address }}</p>
        }
        @if (value.profile.link && isWhatsapp(value.profile.link)) {
          <whatsapp-notice #warning [business]="value" (accepted)="client.event('contact', value.id)" />
          <button type="button" class="text-link" (click)="warning.open(value.profile.link)">WhatsApp del negocio</button>
        } @else if (value.profile.link) {
          <p>
            <a
              [href]="value.profile.link"
              target="_blank"
              rel="noopener noreferrer"
              >Sitio web o perfil del negocio</a
            >
          </p>
        }
        <h2 class="space-top">Inventario publicado</h2>
        <a [routerLink]="['/buscar']" [queryParams]="{ storeId: value.id }"
          >Ver todo el catálogo →</a
        >
        <div class="card-grid space-top">
          @for (part of value.inventory.items; track part.id) {
            <auto-part-card [part]="part" />
          } @empty {
            <p>
              Consulta las piezas que necesitas aunque todavía no estén
              publicadas.
            </p>
          }
        </div>
      }
      @if (value.store?.verified) {
        <p class="muted">El sello verifica al negocio. Trovio no garantiza la pieza ni la compra. <a href="/ayuda#verificacion">Qué revisamos</a></p>
      }
      <fraud-report [target]="kind" [targetId]="value.id" [title]="value.name || [value.make,value.model,value.year].join(' ')" />
      @if (store(); as business) {<customer-ratings [store]="business.id" />}
      @if (notice()) {
        <p role="status" class="alert success">{{ notice() }}</p>
      }
    }
  </section>`,
})
export class DetailPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  document = inject(DOCUMENT);
  meta = inject(Meta);
  title = inject(Title);
  route = inject(ActivatedRoute);
  chosen = signal<string | undefined>(undefined);
  choose(o: any, update = true) {
    const p = this.item(),
      business = p.store;
    this.chosen.set(o.id);
    this.item.set({ ...p, price: o.price, stock: o.stock });
    this.store.set({
      ...business,
      region: o.region,
      city: o.city,
      commune: o.commune,
      phone: o.phone,
      whatsappPhone: o.whatsapp,
      branchName: o.name,
      profile: { address: o.address, location: o.location ?? null, whatsapp: !!o.whatsapp },
    });
    if (update)
      history.replaceState(
        history.state,
        '',
        location.pathname + '?sede=' + o.id,
      );
  }
  item = signal<any>(null);
  store = signal<any>(null);
  selection = new Map<string,string>();
  toggle(part: any) {
    if (!this.selection.delete(part.id)) this.selection.set(part.id, [part.name, part.partNumber].filter(Boolean).join(' · '));
  }
  selectedPhoto = signal(0);
  expanded = signal(false);
  fallback(event:Event){
    const img=event.target as HTMLImageElement;
    if(!img.src.endsWith('/assets/externa-sin-foto.svg'))img.src='/assets/externa-sin-foto.svg';
  }
  photos() {
    const value = this.item();
    return value?.media?.length
      ? value.media
      : value?.legacyPhoto
        ? [value.legacyPhoto]
        : value?.donorPhoto ? [value.donorPhoto] : [];
  }
  @HostListener('document:keydown.escape') closePhoto() {
    this.expanded.set(false);
  }
  kind = 'piezas';
  slug = slug;
  constructor() {
    super();
    this.busy.set(true);
  }
  private loadSequence = 0;
  ngOnDestroy() {
    ++this.loadSequence;
  }
  ngOnInit() {
    this.route.params.subscribe(() => {
      this.selection.clear();
      this.item.set(null);
      this.selectedPhoto.set(0);
      this.expanded.set(false);
      this.store.set(null);
      this.kind = this.route.snapshot.url[0]?.path || 'piezas';
      if (typeof window !== 'undefined') {
        this.chosen.set(undefined);
        void this.load();
      }
    });
  }
  async load() {
    const seq = ++this.loadSequence;
    const finish = this.activity.begin();
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const endpoint = (
        { piezas: 'parts', autos: 'donors', negocios: 'stores' } as any
      )[this.kind];
      const value = await this.client.request(
        `/${endpoint}/${this.route.snapshot.paramMap.get('id')}`,
      );
      if (seq !== this.loadSequence) return;
      this.item.set(value);
      const label =
        this.kind === 'autos'
          ? [value.make, value.model, value.year].join(' ')
          : value.name;
      setPageMeta(
        this.document,
        this.meta,
        this.title,
        `/${this.kind}/${value.id}/${slug(label)}`,
        label,
        this.kind === 'negocios'
          ? `Negocio de repuestos en ${value.commune}, ${value.city}, ${value.region}.`
          : `${label}. Confirma condición, disponibilidad y aplicación con el negocio.`,
      );
      if (value.externalUrl || value.demo || value.store?.demo) {
        this.meta.updateTag({ name: 'robots', content: 'noindex,follow' });
      }
      this.store.set(value.externalUrl ? null : this.kind === 'negocios' ? value : value.store);
      this.chosen.set(undefined);
      if (this.kind === 'piezas' && value.offers?.length) {
        const o =
          value.offers.length === 1
            ? value.offers[0]
            : value.offers.find(
                (o: any) =>
                  o.id === this.route.snapshot.queryParamMap.get('sede'),
              );
        if (o) this.choose(o, false);
        else this.store.set(null);
      }
      this.client.event(
        'view',
        value.id,
        value.store?.id ?? this.store()?.id,
        this.chosen(),
      );
    } catch (error) {
      if (seq === this.loadSequence) this.error.set(errorText(error));
    } finally {
      if (seq === this.loadSequence) this.busy.set(false);
      finish();
    }
  }
  condition = conditionLabel;
  availability = availabilityLabel;
  message() {
    const value = this.item();
    if (this.kind === 'autos' && this.selection.size)
      return `Hola, ¿me confirman precio y disponibilidad para ${value.make} ${value.model} ${value.year}?\n• ${[...this.selection.values()].join('\n• ')}\n${location.origin}${location.pathname}`;
    return `Hola, consulto por ${value.name || [value.make, value.model, value.year].filter(Boolean).join(' ')}${value.partNumber ? ' · Referencia ' + value.partNumber : ''}. ¿Me confirman precio, disponibilidad y aplicación? ${this.store()?.branchName || ''} ${location.origin}${location.pathname}${this.chosen() ? '?sede=' + this.chosen() : ''}`;
  }
  isWhatsapp(link: string) {
    try {
      return /(^|\.)(wa\.me|whatsapp\.com|whatsapp\.net)\.?$/i.test(new URL(link).hostname);
    } catch { return false; }
  }
  async copyContact(s: any) {
    await this.task(async () => {
      await navigator.clipboard.writeText(`+${s.phone}\n${this.message()}`);
      this.notice.set('Contacto y consulta copiados.');
    });
  }

}
@Component({
  standalone: true,
  imports: [StoreSeal, CommonModule, RouterLink],
  template: `<section class="container section">
    <span class="eyebrow">Chile</span>
    <h1>Negocios para encontrar tu repuesto</h1>
    <p>El sello indica que revisamos el negocio. Trovio no garantiza la pieza ni la compra. <a href="/ayuda#verificacion">Qué revisamos</a></p>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
      <button class="button secondary" (click)="load()">Reintentar</button>
    } @else if (loading()) {
      <p role="status">Cargando negocios…</p>
    } @else {
      @if (stores().length) {
        <div class="directory-tools">
          <label>Nombre o ubicación<input type="search" [value]="term()" (input)="term.set($any($event.target).value)" placeholder="Negocio, comuna, ciudad o región" /></label>
          <label>Tipo de negocio<select (change)="type.set($any($event.target).value)" [value]="type()">
            <option value="">Todos</option><option value="repuestera">Tienda de repuestos</option>
            <option value="desarmaduria">Desarmaduría</option><option value="otros">Otros</option>
          </select></label>
          <label>Ordenar<select (change)="alphabetical.set($any($event.target).value === 'az')"><option value="">Verificados primero</option><option value="az">Nombre A–Z</option></select></label>
        </div>
        <p role="status">{{ visible().length }} {{ visible().length === 1 ? 'negocio' : 'negocios' }}</p>
      }
      <div class="business-directory">
        @for (store of visible(); track store.id) {
          <article class="directory-row">
            <div class="business-art">
              @if (cover(store); as banner) {
                <img class="directory-cover" [src]="banner" loading="lazy" alt="" />
              }
              @if (store.logo) {
                <img class="directory-logo" [src]="store.logo" loading="lazy" alt="" />
              } @else { <span aria-hidden="true">{{store.name.slice(0,1)}}</span> }
            </div>
            <div class="directory-info">
              <store-seal [overlay]="true" [compact]="true" [verified]="store.verified" [founder]="!!store.founder" />
              <h2><a [routerLink]="['/negocios', store.id, slug(store.name)]">{{store.name}}</a></h2>
              <p>{{store.type === 'repuestera' ? 'Repuestera' : store.type === 'otros' ? 'Otros' : 'Desarmaduría'}} · {{store.commune}}</p>
              <p>@if (store.city && store.city!==store.commune) { {{store.city}} @if (store.region) { · } }{{store.region}}</p>
              <small>@if(store.rating?.total){★ {{store.rating.average}} / 5 · {{store.rating.total}} reseña(s)}@else{Sin reseñas}</small>
            </div>
            <span class="directory-open" aria-hidden="true">→</span>
          </article>
        } @empty {
          <div class="empty">
            @if (stores().length) {
              <h2>Sin negocios para esos filtros</h2>
              <button type="button" class="button secondary" (click)="term.set(''); type.set('')">Limpiar filtros</button>
            } @else {
            <h2>Estamos incorporando negocios</h2>
            <p>
              Aún no hay negocios disponibles.
            </p>
            <a routerLink="/publicar-mi-negocio">Crear mi negocio</a>
            }
          </div>
        }
      </div>
    }
  </section>`,
})
export class DirectoryPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  cover(store:any) {
    return store.profile?.gallery?.find((image:any)=>image.kind==='portada')?.url;
  }
  stores = signal<any[]>([]);
  term = signal('');
  type = signal('');
  alphabetical = signal(false);
  visible = computed(() => {
    const query = slug(this.term());
    const result = this.stores().filter(s => (!this.type() || this.type() === s.type) &&
      slug([s.name, s.commune, s.city, s.region].join(' ')).includes(query));
    return this.alphabetical() ? result.sort((a,b) => a.name.localeCompare(b.name, 'es')) : result;
  });
  slug = slug;
  loading = signal(true);
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async load() {
    this.loading.set(true);
    await this.task(async () => {
      this.stores.set(await this.client.request('/stores'));
    });
    this.loading.set(false);
  }
}
