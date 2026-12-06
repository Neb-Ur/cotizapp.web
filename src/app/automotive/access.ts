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
          Abre el enlace del correo de verificación para
          <strong>{{ client.user()?.email }}</strong>.
          @if (next.startsWith('/mi-negocio')) {
            Tu negocio queda guardado mientras verificas el correo.
          } @else {
            Tu lista de piezas sigue guardada.
          }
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
      <a routerLink="/publicar-mi-negocio">Crea tu negocio</a>.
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
        if (this.client.profile()?.store && !this.client.profile()?.verified) {
          await this.router.navigate(['/verificar-correo'], {
            queryParams: { next: '/mi-negocio' },
          });
          return;
        }
        if (
          this.client.profile()?.store &&
          !this.route.snapshot.queryParamMap.has('next')
        )
          this.next = '/mi-negocio';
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
          consultas a negocios con correo verificado.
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
