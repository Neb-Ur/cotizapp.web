import { legalVersion } from '../../../functions/src/automotive/terms';
import { PasswordEye } from './password-eye';
import { TerritoryFields } from './territory-fields';
import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AutoClient, ClientError } from './client';
import { AsyncPage } from './shared';
import { BusinessLocationInput } from './business-location';
@Component({
  standalone: true,
  imports: [
    PasswordEye,
    TerritoryFields,
    CommonModule,
    FormsModule,
    RouterLink,
    BusinessLocationInput,
  ],
  template: ` <section class="container section registration">
    <span class="eyebrow">Desarmadurías y tiendas de repuestos</span>
    <h1>Registra tu negocio</h1>
    @if (checkingSession()) {
      <p role="status">Revisando tu sesión…</p>
    } @else if (!hasExistingBusiness()) {
      <p role="status">
        @if (!client.user()) {
          Crea tu cuenta y confirma tu correo para publicar. Si ya tienes cuenta,
          <a routerLink="/login" [queryParams]="{ next: '/publicar-mi-negocio' }">ingresa antes de completar el formulario</a>.
        } @else if (client.profile()?.verified) {
          Tu correo está verificado. Registra el negocio con tu cuenta actual.
        } @else {
          Usaremos tu cuenta actual. Después del registro deberás confirmar tu correo para publicar.
        }
      </p>
    }

    @if (!checkingSession() && hasExistingBusiness()) {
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
    } @else if (!checkingSession()) {
      <form class="panel" ngNativeValidate (ngSubmit)="submit()" #form="ngForm">
        <fieldset [disabled]="busy()">
          <p class="muted">Completa los campos obligatorios. El GPS y el enlace web son opcionales para el registro.</p>
          <h2>1. Datos del responsable</h2>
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
            <div class="password-field">
              <label
                >Contraseña (mínimo 10 caracteres)<input
                  #pwd
                  name="password"
                  type="password"
                  required
                  minlength="10"
                  autocomplete="new-password"
                  [(ngModel)]="password" /></label
              ><password-eye [field]="pwd" />
            </div>
          } @else {
            <p>
              Correo de la cuenta: <strong>{{ client.user()?.email }}</strong>
            </p>
          }
          <h2>2. Datos del negocio</h2>
          <p>Se publicarán el nombre, tipo de negocio, teléfono, región, comuna, ciudad y el enlace que indiques.</p>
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
              <option value="otros">Otros</option>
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
          <label class="check whatsapp-opt"
            ><input
              name="whatsapp"
              type="checkbox"
              [(ngModel)]="value.whatsapp"
            />Este número recibe WhatsApp</label
          >
          <territory-fields [model]="value" />
          <label
            >Dirección del negocio<input
              name="address"
              required
              minlength="5"
              maxlength="300"
              autocomplete="street-address"
              [(ngModel)]="value.address"
          /></label>
          <h2>3. Ubicación y privacidad</h2>
          <business-location-input [(location)]="value.location" />
          <fieldset class="privacy-choice">
            <legend>¿Quién podrá ver la dirección y el punto GPS si lo agregas? (Obligatorio)</legend>
            <label class="check"><input type="radio" name="publicAddress" required
              [value]="false" [(ngModel)]="value.publicAddress" />Solo mi negocio y la administración de Trovio</label>
            <label class="check"><input type="radio" name="publicAddress" required
              [value]="true" [(ngModel)]="value.publicAddress" />Cualquier visitante de la ficha pública</label>
            <p>La comuna y la ciudad son públicas. Puedes cambiar esta elección en el perfil de tu negocio.</p>
          </fieldset>
          <label class="site-field"
            >Sitio web o perfil del negocio <small>Opcional</small
            ><input
              name="link"
              maxlength="300"
              placeholder="https://..."
              [(ngModel)]="value.link"
          /></label>
          <h2>4. Autorizaciones</h2>
          <label class="check"
            ><input
              name="authority"
              type="checkbox"
              required
              [(ngModel)]="value.authority"
            /><span>Soy el responsable y tengo autorización para representar a este
            negocio.</span></label
          >
          <label class="check"
            ><input
              name="agreed"
              type="checkbox"
              required
              [(ngModel)]="value.agreed"
            /><span>Autorizo el tratamiento de mis datos para gestionar mi negocio y
            su verificación. Acepto los
            <a routerLink="/terminos-condiciones" target="_blank"
              >términos de publicación</a
            >
            y la
            <a routerLink="/privacidad" target="_blank"
              >política de privacidad</a
            >.</span></label
          >
          <p class="muted">
            El negocio aparecerá como «Sin verificar»
            hasta que Trovio revise tu negocio. Solicita el sello gratis desde Mi negocio.
          </p>
          @if (error()) { <p class="alert error" role="alert">{{ error() }}</p> }
          <button class="button full" [disabled]="busy()">
            {{ busy() ? 'Creando negocio…' : 'Crear mi negocio gratis' }}
          </button>
        </fieldset>
      </form>
    }
  </section>`,
})
export class BusinessRegistrationPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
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
    region: '',
    city: '',
    publicAddress: null,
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
  checkingSession() {
    return this.client.initializing?.() ?? false;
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
      if (typeof this.value.publicAddress !== 'boolean')
        throw new ClientError('Elige quién podrá ver la dirección y el punto GPS.');
      if (!this.client.user())
        await this.client.createBusinessAccount(
          this.email,
          this.password,
          this.value.responsibleName,
        );
      else if (!this.client.profile()?.accepted)
        await this.client.acceptTerms(this.value.responsibleName);
      await this.client.request(
        '/business/register',
        'POST',
        { ...this.value, legalVersion },
        true,
      );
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
