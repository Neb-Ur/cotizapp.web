import { Component, inject, signal, effect } from '@angular/core';
import { DOCUMENT } from '@angular/common';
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
  imports: [RouterOutlet, RouterLink],
  template: `
    <a class="skip-link" href="#main">Saltar al contenido</a>
    <header class="site-header">
      <div class="container header-row">
        <a class="wordmark" routerLink="/" aria-label="Trovio, inicio"
          >trovio<span>.</span></a
        ><span class="header-location">Repuestos en Santiago</span
        ><button
          class="menu-toggle"
          (click)="menu.set(!menu())"
          [attr.aria-expanded]="menu()"
          aria-controls="main-nav"
        >
          Menú
        </button>
        <nav
          id="main-nav"
          [class.open]="menu()"
          (click)="menu.set(false)"
          aria-label="Navegación principal"
        >
          <a routerLink="/buscar">Buscar repuestos</a
          ><a routerLink="/negocios">Negocios</a
          ><a class="list-link" routerLink="/mi-lista"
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
            <a routerLink="/cuenta">Mi cuenta</a
            ><button class="text-link" (click)="logout()">Salir</button>
          } @else {
            <a class="button small" routerLink="/login">Ingresar</a>
          }
        </nav>
      </div>
    </header>
    <main id="main" tabindex="-1">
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
    <footer class="site-footer">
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
      <aside class="consent-banner" aria-label="Preferencias de almacenamiento">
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
