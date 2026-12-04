import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AutoClient, safeNext, uid } from './client';
import { AsyncPage } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `<section class="container section auth-width">
    <a class="eyebrow" routerLink="/">Trovio · Repuestos para tu auto</a>
    <div class="panel">
      <h1>
        {{
          mode === 'register'
            ? 'Crea tu cuenta'
            : mode === 'recover'
              ? 'Recupera tu acceso'
              : mode === 'verify'
                ? 'Verifica tu correo'
                : 'Qué bueno tenerte de vuelta'
        }}
      </h1>
      @if (error()) {
        <p class="alert error" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="alert success" role="status">{{ notice() }}</p>
      }
      @if (mode === 'verify') {
        <p>
          Revisa el mensaje que enviamos a
          <strong>{{ client.user()?.email }}</strong> y abre el enlace de
          verificación. Tu lista de piezas sigue guardada.
        </p>
        @if (client.user()) {
          <div class="stack">
            <button class="button" [disabled]="busy()" (click)="check()">
              Ya verifiqué mi correo</button
            ><button
              class="button secondary"
              [disabled]="busy() || cooldown() > 0"
              (click)="resend()"
            >
              Reenviar correo
              @if (cooldown()) {
                ({{ cooldown() }} s)
              }</button
            ><button class="text-link" (click)="changeEmail()">
              Usar otra cuenta</button
            ><label
              >Corregir mi correo<input
                type="email"
                [(ngModel)]="newEmail"
                autocomplete="email" /></label
            ><button
              class="button secondary"
              [disabled]="busy() || !newEmail"
              (click)="correctEmail()"
            >
              Enviar verificación al correo corregido
            </button>
          </div>
        } @else {
          <a class="button" routerLink="/login" [queryParams]="{ next: next }"
            >Ingresa para continuar</a
          >
        }
      } @else {
        <form (ngSubmit)="submit()" #form="ngForm">
          <fieldset [disabled]="busy()">
            @if (mode === 'register') {
              <label
                >Nombre o alias<input
                  name="name"
                  [(ngModel)]="name"
                  maxlength="100"
                  autocomplete="name"
              /></label>
            }
            <label
              >Correo electrónico<input
                name="email"
                type="email"
                required
                email
                maxlength="160"
                [(ngModel)]="email"
                autocomplete="email"
            /></label>
            @if (mode !== 'recover') {
              <label
                >Contraseña<input
                  name="password"
                  type="password"
                  required
                  [minlength]="mode === 'register' ? 10 : 1"
                  [(ngModel)]="password"
                  [autocomplete]="
                    mode === 'register' ? 'new-password' : 'current-password'
                  "
              /></label>
            }
            @if (mode === 'register') {
              <p class="muted">
                Usa al menos diez caracteres. Puedes buscar sin cuenta; tu
                cuenta te permite enviar solicitudes y recibir respuestas.
              </p>
              <label class="check"
                ><input
                  name="terms"
                  type="checkbox"
                  required
                  [(ngModel)]="terms"
                />Acepto los
                <a routerLink="/terminos-condiciones" target="_blank"
                  >términos</a
                >
                y la
                <a routerLink="/privacidad" target="_blank"
                  >política de privacidad</a
                >.</label
              >
            }
            @if (mode === 'login') {
              <label class="check"
                ><input
                  name="remember"
                  type="checkbox"
                  [(ngModel)]="remember"
                />Recordarme en este dispositivo</label
              >
            }
            <button class="button full" [disabled]="busy() || form.invalid">
              {{
                busy()
                  ? 'Un momento…'
                  : mode === 'register'
                    ? 'Crear cuenta'
                    : mode === 'recover'
                      ? 'Enviar instrucciones'
                      : 'Ingresar'
              }}
            </button>
          </fieldset>
        </form>
        @if (mode === 'login') {
          <a class="text-link" routerLink="/recuperar-clave"
            >Olvidé mi contraseña</a
          >
          <p>
            ¿Primera vez?
            <a routerLink="/registro" [queryParams]="{ next: next }"
              >Crear cuenta</a
            >
          </p>
        } @else {
          <a routerLink="/login" [queryParams]="{ next: next }"
            >Volver a ingresar</a
          >
        }
      }
    </div>
    <p class="muted">
      ¿Quieres publicar un negocio?
      <a routerLink="/publicar-mi-negocio">Solicita la incorporación</a>.
    </p>
  </section>`,
})
export class AccessPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  router = inject(Router);
  route = inject(ActivatedRoute);
  mode = 'login';
  next = '/mis-solicitudes';
  email = '';
  password = '';
  name = '';
  newEmail = '';
  terms = false;
  remember = true;
  cooldown = signal(0);
  ngOnInit() {
    this.mode = this.route.snapshot.data['mode'] || 'login';
    this.next = safeNext(this.route.snapshot.queryParamMap.get('next'));
    if (this.route.snapshot.queryParamMap.get('reason') === 'inactivity')
      this.notice.set('La sesión terminó por inactividad. Ingresa nuevamente.');
  }
  async submit() {
    await this.task(async () => {
      if (this.mode === 'recover') {
        await this.client.recover(this.email);
        this.notice.set(
          'Si existe una cuenta con ese correo, recibirás instrucciones para recuperar el acceso.',
        );
        return;
      }
      if (this.mode === 'register') {
        if (!this.terms) return;
        await this.client.register(
          this.email,
          this.password,
          this.name,
          this.next,
        );
        await this.router.navigate(['/verificar-correo'], {
          queryParams: { next: this.next },
        });
      } else {
        await this.client.login(this.email, this.password, this.remember);
        await this.router.navigateByUrl(
          this.client.profile()?.accepted
            ? this.next
            : '/cuenta?next=' + encodeURIComponent(this.next),
        );
      }
    });
  }
  async resend() {
    await this.task(async () => {
      await this.client.sendVerification(this.next);
      this.notice.set(
        'Enviamos el correo de verificación. Revisa también spam.',
      );
      this.cooldown.set(60);
      const timer = setInterval(() => {
        this.cooldown.update((x) => x - 1);
        if (this.cooldown() <= 0) clearInterval(timer);
      }, 1000);
    });
  }
  async check() {
    await this.task(async () => {
      if (await this.client.checkVerification())
        await this.router.navigateByUrl(this.next);
      else
        this.notice.set(
          'El correo todavía no aparece verificado. Abre el enlace y vuelve a intentar.',
        );
    });
  }
  async correctEmail() {
    await this.task(async () => {
      await this.client.correctEmail(this.newEmail, this.next);
      this.notice.set(
        'Abre el enlace enviado al correo corregido y luego pulsa Ya verifiqué mi correo.',
      );
    });
  }
  async changeEmail() {
    await this.client.logout();
    await this.router.navigate(['/registro'], {
      queryParams: { next: this.next },
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `<section class="container section auth-width">
    <span class="eyebrow">Vende tus repuestos en Trovio</span>
    <h1>Tu inventario, más fácil de encontrar</h1>
    <p>
      Cuéntanos sobre tu desarmaduría o tienda de repuestos de Santiago.
      Verificamos el negocio y su contacto antes de habilitar las publicaciones.
    </p>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (received()) {
      <div class="panel">
        <span class="pill">Solicitud recibida</span>
        <h2>Vamos a conocernos</h2>
        <p>
          El equipo revisará tus datos y te contactará. Durante el piloto, el
          primer contacto suele coordinarse dentro de dos días hábiles.
        </p>
        <p>
          Referencia: <strong>{{ received() }}</strong>
        </p>
        <p>
          La cuenta del negocio se activa después de la revisión y la
          invitación.
        </p>
        <a routerLink="/">Volver a buscar repuestos</a>
      </div>
    } @else {
      <form class="panel" (ngSubmit)="submit()" #form="ngForm">
        <fieldset [disabled]="busy()">
          <label
            >Nombre comercial<input
              name="name"
              required
              maxlength="160"
              [(ngModel)]="value.name" /></label
          ><label
            >Tipo de negocio<select name="type" [(ngModel)]="value.type">
              <option value="desarmaduria">Desarmaduría</option>
              <option value="repuestera">Tienda de repuestos</option>
            </select></label
          ><label
            >Comuna de operación<select
              name="commune"
              required
              [(ngModel)]="value.commune"
            >
              <option value="">Selecciona una comuna</option>
              @for (commune of client.config()?.communes || []; track commune) {
                <option>{{ commune }}</option>
              }
            </select></label
          ><label
            >Nombre del contacto<input
              name="contactName"
              required
              maxlength="100"
              [(ngModel)]="value.contactName"
              autocomplete="name" /></label
          ><label
            >Correo del responsable<input
              name="email"
              type="email"
              email
              required
              maxlength="160"
              [(ngModel)]="value.email"
              autocomplete="email" /></label
          ><label
            >Teléfono comercial<input
              name="phone"
              type="tel"
              required
              [(ngModel)]="value.phone"
              placeholder="+56 9…"
              autocomplete="tel" /></label
          ><label
            >Marcas que atiendes <small>Opcional</small
            ><input
              name="brands"
              maxlength="500"
              [(ngModel)]="value.brands" /></label
          ><label
            >Sitio o perfil comercial <small>Opcional</small
            ><input
              name="link"
              maxlength="300"
              [(ngModel)]="value.link" /></label
          ><label class="honeypot" aria-hidden="true"
            >Sitio web<input
              name="website"
              tabindex="-1"
              autocomplete="off"
              [(ngModel)]="value.website"
          /></label>
          <p class="muted">
            Usaremos estos datos para revisar tu incorporación y coordinar el
            contacto. <a routerLink="/privacidad">Privacidad</a>.
          </p>
          <button class="button full" [disabled]="busy() || form.invalid">
            {{ busy() ? 'Registrando…' : 'Solicitar incorporación' }}
          </button>
        </fieldset>
      </form>
    }
  </section>`,
})
export class ApplicationPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  received = signal('');
  value: any = {
    id: uid(),
    name: '',
    type: 'desarmaduria',
    commune: '',
    contactName: '',
    email: '',
    phone: '',
    brands: '',
    link: '',
    website: '',
  };
  ngOnInit() {
    if (typeof window !== 'undefined')
      void this.task(async () => {
        await this.client.loadConfig();
      });
  }
  async submit() {
    await this.task(async () => {
      const result = await this.client.request(
        '/applications',
        'POST',
        this.value,
      );
      this.received.set(result.reference || 'En revisión');
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `<section class="container section narrow">
    <h1>Activa tu negocio</h1>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (invitation(); as inv) {
      <div class="panel">
        <span class="pill">Negocio aprobado</span>
        <h2>{{ inv.business }}</h2>
        <p>Usa la cuenta del correo autorizado: {{ inv.emailHint }}</p>
        @if (!client.user()) {
          <a class="button" routerLink="/login" [queryParams]="{ next: next }"
            >Ingresar</a
          ><a
            class="button secondary"
            routerLink="/registro"
            [queryParams]="{ next: next }"
            >Crear cuenta</a
          >
        } @else if (!client.profile()?.accepted) {
          <a class="button" routerLink="/cuenta" [queryParams]="{ next: next }"
            >Aceptar condiciones de la cuenta</a
          >
        } @else if (!client.profile()?.verified) {
          <a
            class="button"
            routerLink="/verificar-correo"
            [queryParams]="{ next: next }"
            >Verificar mi correo</a
          >
        } @else {
          <form (ngSubmit)="accept()" #form="ngForm">
            <fieldset [disabled]="busy()">
              <label
                >Dirección comercial para verificación<input
                  name="address"
                  required
                  maxlength="300"
                  [(ngModel)]="value.address" /></label
              ><label class="check"
                ><input
                  name="publicAddress"
                  type="checkbox"
                  [(ngModel)]="value.publicAddress"
                />Mostrar esta dirección públicamente</label
              ><label
                >Modalidad de retiro<input
                  name="pickup"
                  maxlength="400"
                  [(ngModel)]="value.pickup"
                  placeholder="Retiro coordinado en el local" /></label
              ><label
                >Teléfono comercial<input
                  name="phone"
                  type="tel"
                  required
                  [(ngModel)]="value.phone"
                  placeholder="+56 9…" /></label
              ><label class="check"
                ><input
                  name="whatsapp"
                  type="checkbox"
                  [(ngModel)]="value.whatsapp"
                />Este número recibe WhatsApp comercial</label
              ><label
                >Horario<input
                  name="hours"
                  maxlength="300"
                  [(ngModel)]="value.hours" /></label
              ><label
                >Marcas atendidas
                <small>Separadas por coma; vacío si atiendes todas</small
                ><input name="brands" [(ngModel)]="brands" /></label
              ><label class="check"
                ><input
                  name="authority"
                  type="checkbox"
                  required
                  [(ngModel)]="value.authority"
                />Tengo autorización para representar a este negocio.</label
              ><label class="check"
                ><input
                  name="agreed"
                  type="checkbox"
                  required
                  [(ngModel)]="value.agreed"
                />Acepto las
                <a routerLink="/terminos-condiciones" target="_blank"
                  >condiciones de publicación y respuesta a cotizaciones</a
                >.</label
              ><button class="button full" [disabled]="busy() || form.invalid">
                Activar y agregar inventario
              </button>
            </fieldset>
          </form>
        }
      </div>
    } @else if (busy()) {
      <p role="status">Revisando invitación…</p>
    }
    <a routerLink="/contacto">Solicitar ayuda o una nueva invitación</a>
  </section>`,
})
export class InvitationPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  route = inject(ActivatedRoute);
  router = inject(Router);
  invitation = signal<any>(null);
  token = '';
  next = '';
  brands = '';
  value: any = {
    address: '',
    publicAddress: false,
    pickup: '',
    phone: '',
    whatsapp: false,
    hours: '',
    authority: false,
    agreed: false,
  };
  ngOnInit() {
    this.token = this.route.snapshot.queryParamMap.get('token') || '';
    this.next = '/invitacion?token=' + encodeURIComponent(this.token);
    if (typeof window !== 'undefined')
      void this.task(async () => {
        await this.client.ready();
        this.invitation.set(
          await this.client.request(
            '/invitation?token=' + encodeURIComponent(this.token),
          ),
        );
      });
  }
  async accept() {
    await this.task(async () => {
      await this.client.request(
        '/invitation/accept',
        'POST',
        {
          ...this.value,
          token: this.token,
          brands: this.brands
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        },
        true,
      );
      await this.client.refreshProfile();
      await this.router.navigateByUrl('/mi-negocio');
    });
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `<section class="container section narrow">
    <h1>Tu cuenta</h1>
    <p>{{ client.profile()?.email }}</p>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (client.profile() && !client.profile()?.accepted) {
      <form class="panel" (ngSubmit)="accept()" #termsForm="ngForm">
        <h2>Trovio ahora se enfoca en repuestos</h2>
        <p>
          Tu cuenta sigue siendo la misma. Revisa las condiciones para enviar
          consultas a negocios verificados.
        </p>
        <label
          >Nombre o alias<input
            name="name"
            maxlength="100"
            [(ngModel)]="name" /></label
        ><label class="check"
          ><input
            name="accepted"
            type="checkbox"
            required
            [(ngModel)]="accepted"
          />Acepto los <a routerLink="/terminos-condiciones">términos</a> y la
          <a routerLink="/privacidad">política de privacidad</a>
          vigentes.</label
        ><button class="button" [disabled]="busy() || termsForm.invalid">
          Aceptar y continuar
        </button>
      </form>
    }
    <section class="panel">
      <h2>Acceso y privacidad</h2>
      @if (!client.profile()?.verified) {
        <a class="button secondary" routerLink="/verificar-correo"
          >Verificar correo</a
        >
      }
      <button
        class="button secondary"
        [disabled]="busy()"
        (click)="exportData()"
      >
        Descargar mis datos
      </button>
      <p>
        Para consultar información histórica de la versión de ferreterías y
        maestros, <a routerLink="/contacto">contacta a Trovio</a>.
      </p>
      <form (ngSubmit)="changePassword()" #passForm="ngForm">
        <label
          >Nueva contraseña<input
            type="password"
            name="newPassword"
            required
            minlength="10"
            autocomplete="new-password"
            [(ngModel)]="password" /></label
        ><button
          class="button secondary"
          [disabled]="busy() || passForm.invalid"
        >
          Cambiar contraseña
        </button>
      </form>
      <button
        class="text-link danger"
        [disabled]="busy()"
        (click)="deleteAccount()"
      >
        Solicitar eliminación de mi cuenta y datos
      </button>
    </section>
    <section class="panel">
      <h2>Preferencia de analítica</h2>
      <p>
        Los eventos opcionales ayudan a mejorar búsqueda y contacto. Puedes
        cambiar tu elección.
      </p>
      <div class="actions">
        <button class="button secondary" (click)="analytics(true)">
          Permitir analítica opcional</button
        ><button class="button secondary" (click)="analytics(false)">
          Solo lo necesario
        </button>
      </div>
    </section>
  </section>`,
})
export class AccountPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  router = inject(Router);
  route = inject(ActivatedRoute);
  name = '';
  accepted = false;
  password = '';
  ngOnInit() {
    this.name = this.client.profile()?.name || '';
  }
  async accept() {
    await this.task(async () => {
      if (!this.accepted) return;
      await this.client.acceptTerms(this.name);
      await this.router.navigateByUrl(
        safeNext(this.route.snapshot.queryParamMap.get('next')),
      );
    });
  }
  async exportData() {
    await this.task(async () => {
      const data = await this.client.request(
        '/account/export',
        'GET',
        undefined,
        true,
      );
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'mis-datos-trovio.json';
      anchor.click();
      URL.revokeObjectURL(url);
      this.notice.set('Datos descargados.');
    });
  }
  async changePassword() {
    await this.task(async () => {
      await this.client.password(this.password);
      this.password = '';
      this.notice.set('Contraseña actualizada.');
    });
  }
  async deleteAccount() {
    if (
      !confirm(
        'Tu cuenta quedará restringida y tus publicaciones se pausarán. Trovio tramitará la eliminación y la información histórica. ¿Continuar?',
      )
    )
      return;
    await this.task(async () => {
      const result = await this.client.request(
        '/account/delete',
        'POST',
        { confirm: true },
        true,
      );
      this.notice.set(result.message);
      await this.client.refreshProfile();
    });
  }
  analytics(yes: boolean) {
    localStorage.setItem('trovio.analytics', yes ? 'yes' : 'no');
    this.notice.set('Preferencia guardada.');
  }
}
