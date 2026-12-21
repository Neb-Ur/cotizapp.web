import { Component, Input, Output, EventEmitter } from '@angular/core';
import { RouterLink } from '@angular/router';
import { mapsUrl } from './business-location';
import { slug } from './client';

@Component({
  selector: 'store-contact',
  standalone: true,
  imports: [RouterLink],
  template: `
    <aside class="store-contact-card" aria-label="Contacto del negocio">
      <div class="store-contact-heading">
        <span class="store-icon"
          ><img [src]="business.logo || '/assets/icons/storefront.svg'" alt=""
        /></span>
        <div>
          <span class="eyebrow">Contacto del negocio</span>
          <h2>
            <a [routerLink]="['/negocios', business.id, slug(business.name)]">{{
              business.name
            }}</a>
          </h2>
          @if (business.branchName && business.branchName !== business.name) {
            <p>{{ business.branchName }}</p>
          }
          @if (business.verified && business.profile?.verificationMethod) {
            <p class="store-verified">
              <img
                src="/assets/icons/check-circle.svg"
                alt=""
                class="contact-icon"
              />Trovio Verificado
            </p>
          }
        </div>
      </div>
      <div class="store-contact-actions">
        @if (business.phone) {
          @if (business.profile?.whatsapp) {
            <a
              class="button store-whatsapp"
              [href]="whatsapp()"
              target="_blank"
              rel="noopener noreferrer"
              (click)="contact.emit('whatsapp')"
              ><img
                src="/assets/icons/whatsapp-logo.svg"
                alt=""
                class="contact-icon"
              />Contactar por WhatsApp</a
            >
          }
          <a
            class="button store-call"
            [href]="'tel:+' + business.phone"
            (click)="contact.emit('call')"
            ><img
              src="/assets/icons/phone.svg"
              alt=""
              class="contact-icon"
            /><span>{{ displayPhone() }}</span></a
          >
        } @else {
          <p class="muted">
            El negocio aún no ha informado un teléfono de contacto.
          </p>
        }
      </div>
      <div class="store-location">
        <img src="/assets/icons/map-pin.svg" alt="" class="contact-icon" />
        <div>
          <strong
            >{{ business.commune
            }}{{ business.commune && business.city ? ', ' : ''
            }}{{ business.city }}
            @if (business.region) {
              · {{ business.region }}
            }
          </strong>
          @if (business.profile?.address) {
            <p>{{ business.profile.address }}</p>
          } @else if (map()) {
            <p>Ubicación GPS del negocio.</p>
          } @else {
            <p>Dirección exacta no publicada.</p>
          }
        </div>
        @if (map()) {
          <a
            class="button store-map"
            [href]="map()"
            target="_blank"
            rel="noopener noreferrer"
            >Ver ubicación<img
              src="/assets/icons/arrow-square-out.svg"
              alt=""
              class="contact-icon"
          /></a>
        }
      </div>
    </aside>
    @if (sticky && business.phone) {
      <nav class="mobile-contact-bar" aria-label="Contactar al negocio">
        @if (business.profile?.whatsapp) {
          <a
            class="button store-whatsapp"
            [href]="whatsapp()"
            target="_blank"
            rel="noopener noreferrer"
            (click)="contact.emit('whatsapp')"
            ><img
              src="/assets/icons/whatsapp-logo.svg"
              alt=""
              class="contact-icon"
            />WhatsApp</a
          >
        }
        <a
          class="button store-call"
          [href]="'tel:+' + business.phone"
          (click)="contact.emit('call')"
          ><img
            src="/assets/icons/phone.svg"
            alt=""
            class="contact-icon"
          />Llamar</a
        >
      </nav>
    }
  `,
})
export class StoreContact {
  @Input({ required: true }) business: any;
  @Input() message = '';
  @Input() sticky = false;
  @Output() contact = new EventEmitter<'whatsapp' | 'call'>();
  slug = slug;
  map() {
    return mapsUrl(
      this.business.profile,
      this.business.commune,
      this.business.city,
      this.business.region,
    );
  }
  displayPhone() {
    const phone = this.business.phone;
    return /^569\d{8}$/.test(phone)
      ? `+56 9 ${phone.slice(3, 7)} ${phone.slice(7)}`
      : `+${phone}`;
  }
  whatsapp() {
    return `https://wa.me/${this.business.whatsappPhone ?? this.business.phone}?text=${encodeURIComponent(this.message)}`;
  }
}
