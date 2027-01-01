import { MobileMarket } from './mobile-market';
import { UiIcon } from './ui-icon';
import { StoreSeal } from './store-trust';
import { RequestActivity } from './request-activity';
import { conditionLabel, availabilityLabel } from './piece-fields';
import { Component, Input, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { errorText, slug } from './client';

@Component({
  selector: 'auto-part-card',
  standalone: true,
  imports: [UiIcon, StoreSeal, CommonModule, RouterLink],
  template: ` <article class="part-card" [class.compact-part]="compact">
    <div class="badge-frame"><div class="photo-seals"><store-seal [external]="!!part.externalUrl" [overlay]="true" [verified]="part.store?.verified" [founder]="!!part.store?.founder" [compact]="true"  /></div>
    <a
      class="part-image"
      [routerLink]="['/piezas', part.id, slug(part.name)]"
      [queryParams]="
        part.offers?.length === 1 ? { sede: part.offers[0].id } : null
      "
    >
      @if (part.media?.[0] || part.legacyPhoto || part.donorPhoto; as photo) {
        <img
          [src]="photo.thumbnail_url || photo.url" referrerpolicy="no-referrer" (error)="fallback($event)"
          [alt]="part.donorPhoto ? 'Auto de origen de ' + part.name : part.name"
          loading="lazy"
          width="480"
          height="320"
        />
      } @else {
        <span class="image-placeholder">Sin foto de esta pieza</span>
      }
      @if (part.media?.[0]?.reference) { <span class="image-label">Imagen referencial</span> } @else if (part.donorPhoto || (part.condition && part.condition !== 'sin_informar')) { <span class="image-label">{{ part.donorPhoto ? 'Foto del auto' : condition(part.condition) }}</span> }</a
    >
    @if(compact && market.mobile()){
      <button class="save-part" [attr.aria-pressed]="market.has(part.id)" [attr.aria-label]="'Favorito · '+part.name" (click)="market.toggle(part)"><tv-icon name="heart"/></button>
    }
    </div><div class="part-body">

      @if (part.sponsored) {
        <span class="pill">Patrocinado</span>
      } @else if (part.featured) {
        <span class="pill">★ Destacado</span>
      }
      @if (part.store?.demo) {
        <span class="pill demo-label">DEMO · Pieza de ejemplo</span>
      }
      @if (!compact && part.condition !== 'nuevo' && part.details?.usage) {
        <span class="pill">{{ part.details.usage }}</span>
      }
      <h3>
        <a
          class="part-title-link"
          [routerLink]="['/piezas', part.id, slug(part.name)]"
          [queryParams]="
            part.offers?.length === 1 ? { sede: part.offers[0].id } : null
          "
          >{{ part.name }}</a
        >
      </h3>
      <p class="muted">
        {{ part.vehicle?.make }} {{ part.vehicle?.model }}
        {{ part.vehicle?.year }}
        @if (compact && part.donorPhoto) { · {{condition(part.condition)}} }
        @if (compact && !part.donor && part.details?.usage) { · {{part.details.usage}} }
      </p>
      @if (compact) {
        @if (part.donor; as car) {
          <a class="part-origin" [routerLink]="['/autos', car.id, slug(car.make + ' ' + car.model + ' ' + car.year)]">
            Auto en desarme →
          </a>
        } @else {
          @if (!part.externalUrl) { <span class="loose-label">Pieza suelta</span> }
        }
      }
      @if (!compact && part.details?.description) {
        <p class="part-description">{{ part.details.description }}</p>
      }
      <div class="price">
        @if (part.fromPrice && part.price) {
          Desde
        }
        {{
          part.price
            ? (part.price | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
            : 'Consultar precio'
        }}
      </div>
      @if(part.externalUrl && part.priceStatus==='aging' && part.price){ <small>Precio pendiente de actualización</small> }
      @if (!compact || !part.externalUrl) { <p class="availability">
        {{ part.externalUrl ? 'Tienda indexada' : availability(part.availability) }}
      </p> }
      @if(!compact && part.store?.logo){<img class="store-logo" [src]="part.store.logo" alt="" loading="lazy"/>}
      @if (compact && part.store) {
        <div class="seller-line">@if (part.externalUrl) { <tv-icon name="shop" /> }@if (part.store.logo) {<img [src]="part.store.logo" alt="" loading="lazy" />}<span>{{ part.store.name }} @if (part.store.commune) { · {{ part.store.commune }} }</span></div>
      }

      @if (compact && part.externalUrl) {
        <a class="part-origin offer-link" [attr.aria-label]="'Ver en tienda indexada · ' + part.store?.name" [href]="part.externalUrl" target="_blank" rel="noopener noreferrer nofollow">Ver en tienda <tv-icon name="external" /></a>
      }
      @if (!compact && part.externalUrl) {
        <a class="store-link" [href]="part.externalUrl" target="_blank" rel="noopener noreferrer nofollow">Ver en {{part.store.name}} ↗</a>
      } @else if (!compact) {
        <a
          class="store-link"
          [routerLink]="['/negocios', part.store.id, slug(part.store.name)]"
          >{{ part.store.name }}</a
        >
        <p>@if(part.store.rating?.total){★ {{part.store.rating.average}} / 5 · {{part.store.rating.total}} reseña(s)}@else{Sin reseñas}</p>
        <p class="muted">
          {{ part.store.commune }}
          @if (part.store.city && part.store.city !== part.store.commune) {
            , {{ part.store.city }}
          }
          @if (part.store.region) {
            · {{ part.store.region }}
          }
          @if (part.offers?.length > 1) {
            · {{ part.offers.length }} sedes
          }
        </p>
      }
    </div>
  </article>`,
})
export class PartCard {
  market=inject(MobileMarket);
  @Input({ required: true }) part: any;
  @Input() compact = false;
  fallback(event:Event){
    const img=event.target as HTMLImageElement;
    if(!img.src.endsWith('/assets/externa-sin-foto.svg'))img.src='/assets/externa-sin-foto.svg';
  }
  slug = slug;
  condition = conditionLabel;
  availability = availabilityLabel;
}
export class AsyncPage {
  protected activity = inject(RequestActivity);
  busy = signal(false);
  error = signal('');
  notice = signal('');
  async task(fn: () => Promise<void>) {
    if (this.busy()) return;
    const finishActivity = this.activity.begin();
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
      finishActivity();
    }
  }
}
