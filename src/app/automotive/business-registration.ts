import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AutoClient, ClientError } from './client';
import { AsyncPage } from './shared';
import { BusinessLocationInput } from './business-location';
import { SellerPlans } from './seller-plans';
import { SELLER_PLANS } from '../../../functions/src/automotive/seller-plans';
@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BusinessLocationInput,
    SellerPlans,
  ],
  template: ` <section class="container section auth-width">
    <span class="eyebrow">Desarmadurías y tiendas de repuestos</span>
    <h1>Registra tu negocio</h1>
    <p>Crea tu cuenta gratis y verifica tu correo para empezar a publicar.</p>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (hasExistingBusiness()) {
      <div class="panel">
        <h2>Tu cuenta ya tiene un negocio</h2>
        <p>{{ client.profile().store.business_name }}</p>
        @if (!client.profile()?.verified) {
          <a
            class="button"
            routerLink="/verificar-correo"
            [queryParams]="{ next: '/mi-negocio' }"
            >Verificar mi correo</a
          >
        } @else {
          <a class="button" routerLink="/mi-negocio">Ir a mi negocio</a>
        }
      </div>
    } @else {
      <section class="panel" aria-labelledby="seller-plan-title">
        <h2 id="seller-plan-title">Planes para vendedores</h2>
        <seller-plans [plans]="client.config()?.sellerPlans || sellerPlans" />
      </section>
      <form class="panel" (ngSubmit)="submit()" #form="ngForm">
        <fieldset [disabled]="busy()">
          <h2>Datos del responsable</h2>
          <label
            >Nombre completo del responsable<input
              name="responsibleName"
              required
              minlength="3"
              maxlength="100"
              autocomplete="name"
              [(ngModel)]="value.responsibleName"
          /></label>
          <label
            >RUT del responsable<input
              name="responsibleRut"
              required
              maxlength="15"
              placeholder="12.345.678-5"
              [(ngModel)]="value.responsibleRut"
          /></label>
          <p class="muted">
            El nombre y RUT del responsable son privados: solo los ve tu negocio
            y administración. La validación del RUT comprueba su formato y
            dígito verificador.
          </p>
          @if (!client.user()) {
            <label
              >Correo electrónico<input
                name="email"
                type="email"
                required
                email
                maxlength="160"
                autocomplete="email"
                [(ngModel)]="email"
            /></label>
            <label
              >Contraseña<input
                name="password"
                type="password"
                required
                minlength="10"
                autocomplete="new-password"
                [(ngModel)]="password"
            /></label>
            <p>
              ¿Ya tienes cuenta?
              <a
                routerLink="/login"
                [queryParams]="{ next: '/publicar-mi-negocio' }"
                >Ingresa con tu cuenta</a
              >.
            </p>
          } @else {
            <p>
              Correo de la cuenta: <strong>{{ client.user()?.email }}</strong>
            </p>
          }
          <h2>Datos del negocio</h2>
          <label
            >Nombre del negocio<input
              name="businessName"
              required
              minlength="2"
              maxlength="160"
              [(ngModel)]="value.name"
          /></label>
          <label
            >Tipo de negocio<select name="type" [(ngModel)]="value.type">
              <option value="desarmaduria">Desarmaduría</option>
              <option value="repuestera">Tienda de repuestos</option>
            </select></label
          >
          <label
            >Teléfono del negocio<input
              name="phone"
              type="tel"
              required
              maxlength="30"
              autocomplete="tel"
              placeholder="+56 9 1234 5678"
              [(ngModel)]="value.phone"
          /></label>
          <label class="check"
            ><input
              name="whatsapp"
              type="checkbox"
              [(ngModel)]="value.whatsapp"
            />Este número recibe WhatsApp</label
          >
          <label
            >Ciudad<input
              name="city"
              required
              minlength="2"
              maxlength="100"
              autocomplete="address-level2"
              [(ngModel)]="value.city"
          /></label>
          <label
            >Dirección del negocio<input
              name="address"
              [required]="!value.location"
              minlength="5"
              maxlength="300"
              autocomplete="street-address"
              [(ngModel)]="value.address"
          /></label>
          <business-location-input [(location)]="value.location" />
          <label class="check"
            ><input
              name="publicAddress"
              type="checkbox"
              [(ngModel)]="value.publicAddress"
            />Mostrar dirección y ubicación en la ficha pública</label
          >
          <label
            >Comuna<select name="commune" required [(ngModel)]="value.commune">
              <option value="">Selecciona una comuna</option>
              @for (commune of client.config()?.communes || []; track commune) {
                <option>{{ commune }}</option>
              }
            </select></label
          >
          <label
            >Sitio web o perfil del negocio <small>Opcional</small
            ><input
              name="link"
              maxlength="300"
              placeholder="https://..."
              [(ngModel)]="value.link"
          /></label>
          <label class="check"
            ><input
              name="authority"
              type="checkbox"
              required
              [(ngModel)]="value.authority"
            />Soy el responsable y tengo autorización para representar a este
            negocio.</label
          >
          <label class="check"
            ><input
              name="agreed"
              type="checkbox"
              required
              [(ngModel)]="value.agreed"
            />Acepto los
            <a routerLink="/terminos-condiciones" target="_blank"
              >términos de publicación</a
            >
            y la
            <a routerLink="/privacidad" target="_blank"
              >política de privacidad</a
            >.</label
          >
          <p class="muted">
            La tienda queda habilitada después de verificar el correo, sin
            revisión ni invitación previa. Correo verificado no significa
            identidad o negocio certificado por Trovio.
          </p>
          <button class="button full" [disabled]="busy() || form.invalid">
            {{ busy() ? 'Creando negocio…' : 'Crear mi negocio gratis' }}
          </button>
        </fieldset>
      </form>
    }
  </section>`,
})
export class BusinessRegistrationPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  sellerPlans = SELLER_PLANS;
  router = inject(Router);
  email = '';
  password = '';
  value: any = {
    responsibleName: '',
    responsibleRut: '',
    name: '',
    type: 'desarmaduria',
    address: '',
    location: null,
    city: 'Santiago',
    publicAddress: true,
    commune: '',
    phone: '',
    whatsapp: false,
    link: '',
    authority: false,
    agreed: false,
  };
  ngOnInit() {
    if (typeof window !== 'undefined')
      void this.task(async () => {
        await this.client.ready();
        await this.client.loadConfig();
      });
  }
  hasExistingBusiness() {
    const s = this.client.profile()?.store;
    return (
      !!s &&
      !(
        s.auto_registration_method === 'legacy' &&
        s.auto_status === 'pendiente_activacion' &&
        !s.auto_verified_at
      )
    );
  }
  async submit() {
    await this.task(async () => {
      const phone = this.value.phone.trim().replace(/[\s()+-]/g, '');
      if (!/^\d{8,15}$/.test(phone) || /^(56)?0+$/.test(phone))
        throw new ClientError('Revisa el teléfono en formato internacional.');
      if (!this.client.user())
        await this.client.createBusinessAccount(
          this.email,
          this.password,
          this.value.responsibleName,
        );
      else if (!this.client.profile()?.accepted)
        await this.client.acceptTerms(this.value.responsibleName);
      await this.client.request('/business/register', 'POST', this.value, true);
      await this.client.refreshProfile();
      if (this.client.profile()?.verified)
        await this.router.navigateByUrl('/mi-negocio');
      else {
        try {
          await this.client.sendVerification('/mi-negocio');
        } catch {
          /* The saved registration remains accessible; verification screen offers retry. */
        }
        await this.router.navigate(['/verificar-correo'], {
          queryParams: { next: '/mi-negocio' },
        });
      }
    });
  }
}
