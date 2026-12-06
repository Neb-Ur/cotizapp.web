import { conditionLabel, availabilityLabel } from './piece-fields';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { setPageMeta } from './seo';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, QuoteDraft, slug } from './client';
import { AsyncPage, PartCard } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, PartCard],
  template: `<section class="container section">
    <a class="back-link" routerLink="/buscar">← Volver a buscar</a>
    @if (error()) {
      <div role="alert" class="alert error">
        {{ error() }} <button (click)="load()">Reintentar</button>
      </div>
    }
    @if (busy()) {
      <p role="status">Cargando publicación…</p>
    }
    @if (item(); as value) {
      @if (value.demo || value.store?.demo) {
        <p class="alert demo-notice" role="note">
          DEMO · Publicación ficticia para pruebas. Sin venta ni retiro real.
        </p>
      }
      @if (kind === 'piezas') {
        <div class="detail-grid">
          <div class="gallery">
            @for (photo of value.media; track photo.id) {
              <a [href]="photo.url" target="_blank" rel="noopener"
                ><img [src]="photo.url" [alt]="value.name"
              /></a>
            }
            @if (!value.media.length && value.legacyPhoto) {
              <img [src]="value.legacyPhoto.url" [alt]="value.name" />
            }
            @if (!value.media.length && !value.legacyPhoto) {
              <div class="image-placeholder large">Sin foto de esta pieza</div>
            }
          </div>
          <article>
            <span class="eyebrow">{{ condition(value.condition) }}</span>
            <h1>{{ value.name }}</h1>
            <p class="detail-price">
              {{
                value.price
                  ? (value.price | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
                  : 'A cotizar'
              }}
            </p>
            <p>{{ availability(value.availability) }} · Una pieza física</p>
            <p class="muted">
              Publicación actualizada:
              {{ value.confirmedAt | date: 'dd/MM/yyyy' }}
            </p>
            @if (value.partNumber) {
              <p>
                Referencia: <strong>{{ value.partNumber }}</strong>
              </p>
            }
            @if (value.details.position) {
              <p>Posición: {{ value.details.position }}</p>
            }
            <p>{{ value.details.description }}</p>
            @if (value.donor) {
              <div class="info-block">
                <strong>Vehículo de origen</strong>
                <p>
                  <a
                    [routerLink]="[
                      '/autos',
                      value.donor.id,
                      slug(value.donor.make + ' ' + value.donor.model),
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
            <div class="info-block">
              <strong>Vehículo de referencia</strong>
              <p>
                {{ value.vehicle?.make }} {{ value.vehicle?.model }}
                {{ value.vehicle?.year }}
              </p>
              <p class="muted">
                Confirma con el negocio que esta pieza sirve para tu vehículo.
              </p>
            </div>
            <div class="actions">
              <button
                class="button"
                [disabled]="value.availability === 'vendida'"
                (click)="add()"
              >
                Agregar a mi cotización</button
              ><a class="button secondary" routerLink="/mi-lista"
                >Ver mi lista</a
              >
            </div>
          </article>
        </div>
      } @else if (kind === 'autos') {
        <span class="eyebrow">Auto donante · Piezas por consultar</span>
        <h1>{{ value.make }} {{ value.model }} {{ value.year }}</h1>
        <p>
          {{ value.engine || 'Motor no informado' }} ·
          {{ value.details.transmission || 'Transmisión no informada' }}
        </p>
        <div class="gallery horizontal">
          @for (photo of value.media; track photo.id) {
            <img [src]="photo.url" [alt]="value.make + ' ' + value.model" />
          }
        </div>
        <p>{{ value.details.notes }}</p>
        <button class="button" (click)="consultAuto()">
          Preguntar por piezas de este auto
        </button>
        <h2 class="space-top">Piezas publicadas</h2>
        <a [routerLink]="['/buscar']" [queryParams]="{ donorId: value.id }"
          >Ver todas las piezas publicadas de este auto →</a
        >
        <div class="card-grid">
          @for (part of value.parts; track part.id) {
            <auto-part-card [part]="part" />
          } @empty {
            <p>
              El negocio aún no ha cargado sus piezas. Puedes consultar las que
              necesitas.
            </p>
          }
        </div>
      } @else {
        <span class="pill">✓ Correo del responsable verificado</span>
        <h1>{{ value.name }}</h1>
        <p>
          {{
            value.type === 'repuestera' ? 'Tienda de repuestos' : 'Desarmaduría'
          }}
          · {{ value.commune }}, Santiago
        </p>
        <p>{{ value.profile.pickup }}</p>
        @if (value.profile.address) {
          <p>{{ value.profile.address }}</p>
        }
        @if (value.profile.hours) {
          <p>Horario: {{ value.profile.hours }}</p>
        }
        @if (value.profile.link) {
          <p>
            <a
              [href]="value.profile.link"
              target="_blank"
              rel="noopener noreferrer"
              >Sitio web o perfil del negocio</a
            >
          </p>
        }
        @if (value.profile.brands?.length) {
          <p>Marcas que atiende: {{ value.profile.brands.join(', ') }}</p>
        }
        <button class="button" (click)="consultStore(value)">
          Cotizar con este negocio
        </button>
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
      @if (store(); as business) {
        <aside class="contact-panel">
          <div>
            <span class="eyebrow">Contacto comercial · Santiago</span>
            <h2>
              <a
                [routerLink]="['/negocios', business.id, slug(business.name)]"
                >{{ business.name }}</a
              >
            </h2>
            <p>✓ Correo verificado · {{ business.commune }}</p>
            <p>{{ business.profile.pickup }}</p>
          </div>
          <div class="actions">
            @if (business.profile.whatsapp && business.phone) {
              <a
                class="button whatsapp"
                [href]="whatsapp(business)"
                target="_blank"
                rel="noopener"
                (click)="client.event('contact', business.id)"
                >Consultar por WhatsApp</a
              >
            }
            @if (business.phone) {
              <a
                class="button secondary"
                [href]="'tel:+' + business.phone"
                (click)="client.event('contact', business.id)"
                >Llamar: +{{ business.phone }}</a
              >
            }
            <button class="text-link" (click)="copyContact(business)">
              Copiar contacto y consulta
            </button>
          </div>
          <small
            >El responsable verificó su correo. Trovio no certifica su identidad
            ni el estado de las piezas. Confirma condición, aplicación y
            disponibilidad de la pieza directamente.</small
          >
        </aside>
      }
      @if (notice()) {
        <p role="status" class="alert success">{{ notice() }}</p>
      }
      <button class="text-link" (click)="report()">
        Reportar un problema con esta publicación
      </button>
    }
  </section>`,
})
export class DetailPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  document = inject(DOCUMENT);
  meta = inject(Meta);
  title = inject(Title);
  draft = inject(QuoteDraft);
  route = inject(ActivatedRoute);
  router = inject(Router);
  item = signal<any>(null);
  store = signal<any>(null);
  kind = 'piezas';
  slug = slug;
  ngOnInit() {
    this.route.params.subscribe(() => {
      this.kind = this.route.snapshot.url[0]?.path || 'piezas';
      if (typeof window !== 'undefined') void this.load();
    });
  }
  async load() {
    await this.task(async () => {
      const endpoint = (
        { piezas: 'parts', autos: 'donors', negocios: 'stores' } as any
      )[this.kind];
      const value = await this.client.request(
        `/${endpoint}/${this.route.snapshot.paramMap.get('id')}`,
      );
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
          ? `Negocio con correo verificado en ${value.commune}, Santiago.`
          : `${label}. Confirma condición, disponibilidad y aplicación con el negocio.`,
      );
      if (value.demo || value.store?.demo) {
        this.meta.updateTag({ name: 'robots', content: 'noindex,follow' });
      }
      this.store.set(this.kind === 'negocios' ? value : value.store);
      this.client.event('view', value.id);
    });
  }
  condition = conditionLabel;
  availability = availabilityLabel;
  add() {
    void this.task(async () => {
      this.draft.add(this.item());
      this.notice.set(
        'Pieza agregada a tu lista. Puedes seguir buscando o enviar tu solicitud.',
      );
    });
  }
  consultStore(s: any) {
    if (
      !this.draft.value().storeIds.includes(s.id) &&
      this.draft.value().storeIds.length < 5
    )
      this.draft.value().storeIds.push(s.id);
    if (!this.draft.value().lines.length) this.draft.add();
    this.draft.persist();
    void this.router.navigateByUrl('/mi-lista');
  }
  consultAuto() {
    const d = this.item();
    this.draft.value().vehicle = {
      make: d.make,
      model: d.model,
      year: d.year,
      engine: d.engine,
      transmission: d.details.transmission,
    };
    this.consultStore(d.store);
  }
  message() {
    const value = this.item();
    return `Hola, consulto por ${value.name || [value.make, value.model, value.year].filter(Boolean).join(' ')}${value.partNumber ? ' · Referencia ' + value.partNumber : ''}. ¿Me confirman precio, disponibilidad y aplicación? ${location.origin}${location.pathname}`;
  }
  whatsapp(s: any) {
    return `https://wa.me/${s.phone}?text=${encodeURIComponent(this.message())}`;
  }
  async copyContact(s: any) {
    await this.task(async () => {
      await navigator.clipboard.writeText(`+${s.phone}\n${this.message()}`);
      this.notice.set('Contacto y consulta copiados.');
    });
  }
  async report() {
    if (!this.client.user()) {
      void this.router.navigate(['/login'], {
        queryParams: { next: location.pathname },
      });
      return;
    }
    const message = window.prompt(
      'Describe el problema para que Trovio lo revise:',
    );
    if (message)
      await this.task(async () => {
        await this.client.request(
          '/reports',
          'POST',
          { resource: location.pathname, message },
          true,
        );
        this.notice.set('Reporte recibido. Lo revisaremos.');
      });
  }
}
@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `<section class="container section">
    <span class="eyebrow">Santiago</span>
    <h1>Negocios para encontrar tu repuesto</h1>
    <p>
      Desarmadurías y tiendas de repuestos con correo verificado, con contacto
      comercial directo.
    </p>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (busy()) {
      <p role="status">Cargando negocios…</p>
    }
    <div class="card-grid space-top">
      @for (store of stores(); track store.id) {
        <article class="donor-card">
          <span class="pill">✓ Correo verificado</span>
          <h2>
            <a [routerLink]="['/negocios', store.id, slug(store.name)]">{{
              store.name
            }}</a>
          </h2>
          <p>
            {{
              store.type === 'repuestera'
                ? 'Tienda de repuestos'
                : 'Desarmaduría'
            }}
            · {{ store.commune }}
          </p>
          <p>{{ store.profile.pickup }}</p>
          <a
            class="text-link"
            [routerLink]="['/negocios', store.id, slug(store.name)]"
            >Ver inventario y contacto →</a
          >
        </article>
      } @empty {
        <div class="empty">
          <h2>Estamos incorporando negocios</h2>
          <p>
            El catálogo se abrirá con negocios con correo verificado e
            inventario real.
          </p>
          <a routerLink="/publicar-mi-negocio">Crear mi negocio</a>
        </div>
      }
    </div>
  </section>`,
})
export class DirectoryPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  stores = signal<any[]>([]);
  slug = slug;
  ngOnInit() {
    if (typeof window !== 'undefined')
      void this.task(async () =>
        this.stores.set(await this.client.request('/stores')),
      );
  }
}
