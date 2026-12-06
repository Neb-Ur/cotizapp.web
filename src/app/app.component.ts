import { Component, inject, signal, effect, HostListener } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { ROUTE_TITLES, setPageMeta } from './automotive/seo';
import {
  Router,
  RouterLink,
  RouterOutlet,
  NavigationEnd,
} from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { AutoClient, QuoteDraft } from './automotive/client';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, NgTemplateOutlet, A11yModule],
  template: `
    <ng-template #navigationLinks>
      <a routerLink="/buscar">Buscar repuestos</a>
      <a routerLink="/negocios">Negocios</a>
      <a class="list-link" routerLink="/mi-lista"
        >Mi cotización <span>{{ draft.value().lines.length }}</span></a
      >
      @if (client.user()) {
        <a routerLink="/mis-solicitudes">Mis solicitudes</a>
        @if (client.profile()?.store) {
          <a routerLink="/mi-negocio">Mi negocio</a>
        }
        @if (client.profile()?.admin) {
          <a routerLink="/admin">Administración</a>
        }
        <a routerLink="/cuenta">Mi cuenta</a>
        <button class="text-link" (click)="logout()">Salir</button>
      } @else {
        <a class="button small" routerLink="/login">Ingresar</a>
      }
    </ng-template>
    <a class="skip-link" href="#main" [attr.inert]="menu() ? '' : null"
      >Saltar al contenido</a
    >
    <header class="site-header" [attr.inert]="menu() ? '' : null">
      <div class="container header-row">
        <button
          type="button"
          class="menu-toggle"
          (click)="menu.set(true)"
          aria-label="Abrir menú"
          aria-haspopup="dialog"
          [attr.aria-expanded]="menu()"
          [attr.aria-controls]="menu() ? 'mobile-nav' : null"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <a class="wordmark" routerLink="/" aria-label="Trovio, inicio"
          >trovio<span>.</span></a
        >
        <span class="header-location">Repuestos en Santiago</span>
        <nav class="desktop-nav" aria-label="Navegación principal">
          <ng-container [ngTemplateOutlet]="navigationLinks" />
        </nav>
      </div>
    </header>
    @if (menu()) {
      <div
        class="nav-backdrop"
        aria-hidden="true"
        (click)="menu.set(false)"
      ></div>
      <section
        id="mobile-nav"
        class="mobile-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-nav-title"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
      >
        <div class="drawer-header">
          <a
            class="wordmark"
            routerLink="/"
            aria-label="Trovio, inicio"
            (click)="menu.set(false)"
            >trovio<span>.</span></a
          >
          <button
            type="button"
            class="drawer-close"
            aria-label="Cerrar menú"
            cdkFocusInitial
            (click)="menu.set(false)"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <h2 id="mobile-nav-title" class="drawer-title">Navegación</h2>
        <nav aria-label="Navegación móvil" (click)="closeOnNavigation($event)">
          <ng-container [ngTemplateOutlet]="navigationLinks" />
        </nav>
      </section>
    }
    <main id="main" tabindex="-1" [attr.inert]="menu() ? '' : null">
      @if (client.profile()?.demo) {
        <div class="demo-notice" role="note">
          <div class="container">
            Cuenta DEMO · Datos ficticios para pruebas. Sin compras ni ventas
            reales.
          </div>
        </div>
      }
      @if (client.authError()) {
        <div class="container">
          <p role="alert" class="alert error">
            {{ client.authError() }}
            <button class="text-link" (click)="retryAccount()">
              Reintentar cargar mi cuenta
            </button>
          </p>
        </div>
      }
      @if (
        (privatePage() && !client.user() && !client.initializing()) ||
        (blockedArea() &&
          client.profile() &&
          client.profile().status !== 'activo')
      ) {
        <section class="container section">
          <h1>
            {{
              client.user() ? 'Cuenta restringida' : 'Ingresa para continuar'
            }}
          </h1>
          <p>
            Tu información de cuenta es privada. Puedes revisar el acceso,
            privacidad y soporte desde tu cuenta.
          </p>
          <a
            class="button"
            [routerLink]="client.user() ? '/cuenta' : '/login'"
            [queryParams]="{ next: router.url }"
            >{{ client.user() ? 'Revisar mi cuenta' : 'Ingresar' }}</a
          >
        </section>
      } @else {
        <router-outlet />
      }
    </main>
    <footer class="site-footer" [attr.inert]="menu() ? '' : null">
      <div class="container footer-grid">
        <div>
          <a class="wordmark" routerLink="/">trovio<span>.</span></a>
          <p>
            Más oportunidades para tu auto.<br />Repuestos, autos donantes y
            negocios de Santiago.
          </p>
        </div>
        <nav aria-label="Ayuda y condiciones">
          <a routerLink="/publicar-mi-negocio">Publica tu negocio</a
          ><a routerLink="/ayuda">Cómo funciona</a
          ><a routerLink="/contacto">Contacto y soporte</a
          ><a routerLink="/terminos-condiciones">Términos</a
          ><a routerLink="/privacidad">Privacidad</a
          ><button class="text-link" (click)="consent.set(true)">
            Preferencias de analítica
          </button>
        </nav>
      </div>
      <div class="container footer-bottom">
        Trovio conecta consultas y respuestas. La compra y el retiro se
        coordinan directamente con cada negocio.
      </div>
    </footer>
    @if (consent()) {
      <aside
        class="consent-banner"
        aria-label="Preferencias de almacenamiento"
        [attr.inert]="menu() ? '' : null"
      >
        <div>
          <strong>Tú eliges cómo mejorar Trovio</strong>
          <p>
            Usamos almacenamiento necesario para tu sesión y lista. Puedes
            permitir analítica opcional de búsqueda y contacto.
          </p>
          <a routerLink="/privacidad">Ver privacidad</a>
        </div>
        <div class="actions">
          <button class="button secondary" (click)="choose(false)">
            Solo lo necesario</button
          ><button class="button" (click)="choose(true)">
            Permitir analítica
          </button>
        </div>
      </aside>
    }
  `,
})
export class AppComponent {
  client = inject(AutoClient);
  draft = inject(QuoteDraft);
  router = inject(Router);
  meta = inject(Meta);
  document = inject(DOCUMENT);
  title = inject(Title);
  menu = signal(false);
  consent = signal(false);
  privatePage = signal(false);
  blockedArea = signal(false);
  constructor() {
    if (typeof localStorage !== 'undefined') {
      try {
        this.consent.set(!localStorage.getItem('trovio.analytics'));
      } catch {}
    }
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.menu.set(false);
        this.blockedArea.set(
          /^\/(mis-solicitudes|mi-negocio|admin)(\/|$)/.test(
            event.urlAfterRedirects,
          ),
        );
        const path = event.urlAfterRedirects.split(/[?#]/)[0];
        const privatePage =
          /^\/(mi-lista|mis-solicitudes|mi-negocio|admin|cuenta|login|registro|recuperar-clave|verificar-correo|invitacion)/.test(
            event.urlAfterRedirects,
          );
        this.privatePage.set(
          /^\/(mis-solicitudes|mi-negocio|admin|cuenta)/.test(
            event.urlAfterRedirects,
          ),
        );
        this.meta.updateTag({
          name: 'robots',
          content:
            privatePage ||
            ['/buscar', '/repuestos'].includes(path) ||
            this.router.routerState.snapshot.root.firstChild?.routeConfig
              ?.path === '**'
              ? 'noindex,nofollow'
              : 'index,follow',
        });
        setPageMeta(
          this.document,
          this.meta,
          this.title,
          path,
          ROUTE_TITLES[path] || 'Trovio, repuestos para tu auto',
          'Encuentra piezas y autos donantes. Cotiza repuestos con negocios con correo verificado de Santiago.',
        );
      }
    });
    effect((onCleanup) => {
      if (!this.menu()) return;
      const body = this.document.body;
      const previousOverflow = body.style.overflow;
      body.style.overflow = 'hidden';
      onCleanup(() => {
        body.style.overflow = previousOverflow;
      });
    });
    effect(() => {
      if (!this.client.initializing()) {
        const draft = this.draft.value();
        if (
          draft.lines.some((l: any) => l.photoIds?.length) &&
          draft.photoOwnerId !== this.client.user()?.uid
        ) {
          draft.lines.forEach((l: any) => (l.photoIds = []));
          delete draft.photoOwnerId;
          this.draft.persist();
          this.draft.warning.set(
            'Las fotos privadas se retiraron de la lista al cambiar o cerrar la cuenta. Puedes adjuntarlas nuevamente.',
          );
        }
      }
    });
    effect(() => {
      if (this.client.expired() && !this.client.user())
        void this.router.navigate(['/login'], {
          queryParams: { reason: 'inactivity' },
        });
    });
  }
  @HostListener('document:keydown.escape', ['$event'])
  closeWithEscape(event: Event) {
    if (this.menu()) {
      event.preventDefault();
      this.menu.set(false);
    }
  }
  @HostListener('window:resize')
  closeOnDesktop() {
    if (this.document.defaultView?.matchMedia('(min-width: 900px)').matches)
      this.menu.set(false);
  }
  closeOnNavigation(event: Event) {
    if ((event.target as Element)?.closest('a,button')) this.menu.set(false);
  }
  retryAccount() {
    void this.client.refreshProfile().catch(() => {});
  }
  async logout() {
    if (await this.router.navigateByUrl('/')) await this.client.logout();
  }
  choose(yes: boolean) {
    try {
      localStorage.setItem('trovio.analytics', yes ? 'yes' : 'no');
    } catch {}
    this.consent.set(false);
  }
}
