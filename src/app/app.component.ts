import {MarketChat} from './automotive/market-chat';
import { MobileMarket, MarketNavigation } from './automotive/mobile-market';
import { UiIcon } from './automotive/ui-icon';
import { branchManagementEnabled } from '../../functions/src/automotive/seller-plans';
import { catalogOpening, descriptions } from '../../functions/src/automotive/public-meta';
import { analyticsVersion } from './automotive/traffic-pages';
import { PagePlaceholder } from './automotive/page-placeholder';
import { Component, inject, signal, effect, HostListener } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { ROUTE_TITLES, setPageMeta } from './automotive/seo';
import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  NavigationEnd,
  NavigationError,
} from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { AutoClient, errorText } from './automotive/client';
import { RequestFeedback } from './automotive/request-feedback';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [MarketChat,MarketNavigation,UiIcon,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgTemplateOutlet,
    A11yModule,
    RequestFeedback,
    PagePlaceholder,
  ],
  template: `
    <app-request-feedback
      [initializing]="client.initializing()"
      [suppressed]="opening() || isCatalogRoute() || onMerchantPage()"
    />
    @if (client.publicInfo) {
      <header class="site-header">
        <nav class="container actions" aria-label="Información pública">
          <a href="/">Ingresar a Trovio</a>
          <a routerLink="/terminos-condiciones">Términos</a>
          <a routerLink="/privacidad">Privacidad</a>
          <a routerLink="/contacto">Contacto</a>
        </nav>
      </header>
      <main tabindex="-1"><router-outlet /></main>
    } @else {
    <ng-template #navigationLinks>
      <a
        routerLink="/buscar"
        [class.nav-current]="!opening() && inSearch()"
        [attr.aria-current]="!opening() && inSearch() ? 'page' : null"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M21 21l-5.5-5.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0"
          />
        </svg>
        Buscar repuestos
      </a>
      <a
        routerLink="/negocios"
        routerLinkActive="nav-current"
        ariaCurrentWhenActive="page"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M4 11v10h16V11M3 8l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9 21v-6h6v6"
          />
        </svg>
        Negocios
      </a>
      <a routerLink="/publicidad" routerLinkActive="nav-current"><tv-icon name="spark"/>Publicidad</a>
      <a routerLink="/contacto" routerLinkActive="nav-current" ariaCurrentWhenActive="page"><tv-icon name="support" /> Soporte</a>
      @if (client.user()) {
        @if (client.profile()?.store) {
          <a routerLink="/mi-negocio"><tv-icon name="shop" /> Mi negocio</a>
        }
        @if (branchManagementEnabled && client.profile()?.contexts?.length) {
          <a routerLink="/sucursales"><tv-icon name="shop" /> Sucursales</a>
        }
        @if (client.profile()?.admin) {
          <a routerLink="/admin"><tv-icon name="grid" /> Administración</a>
        }
        <a routerLink="/cuenta">@if (!client.profile()?.avatar) { <tv-icon name="account" /> }@if(client.profile()?.avatar){<img class="store-logo" alt="" [src]="'data:image/webp;base64,'+client.profile().avatar"/>} Mi cuenta</a>
        <button class="text-link" [disabled]="signingOut()" (click)="logout()">
          <tv-icon name="exit" /> {{ signingOut() ? 'Cerrando sesión…' : 'Salir' }}
        </button>
      } @else if (!client.initializing()) {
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
          ><img
            src="/assets/trovio-mark.svg?v=3"
            width="44"
            height="44"
            alt=""
          />Trovio</a
        >
        @if(marketPage()){
          <div class="market-tools">
            <button aria-label="Mis favoritos" (click)="market.open('saved')"><tv-icon name="heart"/>@if(market.saved().length){<i></i>}</button>
            <a [routerLink]="client.user()?'/cuenta':'/login'" aria-label="Mi cuenta"><tv-icon name="account"/></a>
          </div>
        } @else if (!client.user() && !client.initializing()) {
          <a class="quick-login"  routerLink="/login">Ingresar</a>
        }
        <span class="header-location">Repuestos en Chile</span>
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
            ><img
              src="/assets/trovio-mark.svg?v=3"
              width="44"
              height="44"
              alt=""
            />Trovio</a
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
    <div class="session-notice" role="status" aria-live="polite" aria-atomic="true">{{ client.sessionNotice() }}</div>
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
        @if (opening()) {
          @if (initialCatalog) {
            ` + catalogOpening + `
          } @else { <page-placeholder /> }
        } @else if (failedToOpen()) {
          <section class="container section" role="alert">
            <h1>No se pudo abrir esta página</h1>
            <button class="button" (click)="document.location.reload()">Reintentar</button>
          </section>
        }
        <router-outlet />
      }
    </main>
    <footer class="site-footer" [attr.inert]="menu() ? '' : null">
      <div class="container footer-grid">
        <div>
          <a class="wordmark" routerLink="/" aria-label="Trovio, inicio"
            ><img
              src="/assets/trovio-mark.svg?v=3"
              width="44"
              height="44"
              alt=""
          /></a>
          <p>
            Más oportunidades para tu auto.<br />Repuestos, autos donantes y
            negocios de Chile.
          </p>
        </div>
        <nav aria-label="Ayuda y condiciones">
          <a routerLink="/publicidad">Anuncia en Trovio ↗</a>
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
    </footer>
    @if(market.started()){<market-chat [attr.inert]="menu() ? '' : null"/>}
    @if(marketPage()){<market-navigation [attr.inert]="menu() ? '' : null"/>}
    @if (consent() && !opening()) {
      <aside
        class="consent-banner"
        aria-label="Preferencias de almacenamiento"
        [attr.inert]="menu() ? '' : null"
      >
        <div>
          <strong>Tú eliges cómo mejorar Trovio</strong>
          <p>
            Usamos almacenamiento necesario para tu sesión. Puedes permitir
            analítica de visitas, búsquedas, publicidad y contactos. Usamos tu IP para
            estimar visitantes únicos con identificadores temporales.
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
    }
  `,
})
export class AppComponent {
  readonly branchManagementEnabled = branchManagementEnabled;
  client = inject(AutoClient);
  router = inject(Router);
  meta = inject(Meta);
  document = inject(DOCUMENT);
  title = inject(Title);
  market=inject(MobileMarket);
  marketPage(){
    return this.market.mobile() && (this.inSearch() || ['/negocios','/cuenta','/login'].includes(this.router.url.split(/[?#]/)[0]));
  }
  menu = signal(false);
  readonly initialCatalog = ['/', '/buscar', '/repuestos'].includes(this.document.location?.pathname);
  readonly opening = signal(!this.router.navigated);
  readonly failedToOpen = signal(false);
  onMerchantPage() {
    return this.router.url.split(/[?#]/)[0] === '/mi-negocio';
  }
  inSearch() {
    return ['/', '/buscar', '/repuestos'].includes(
      this.router.url.split(/[?#]/)[0],
    );
  }
  isCatalogRoute() {
    const path = this.router.url.split(/[?#]/)[0];
    return this.inSearch() || /^\/(piezas|autos|negocios)\//.test(path);
  }
  consent = signal(false);
  privatePage = signal(false);
  blockedArea = signal(false);
  private lastPage = '';
  constructor() {
    if (typeof localStorage !== 'undefined') {
      try {
        const choice = localStorage.getItem('trovio.analytics');
        this.consent.set(choice !== 'no' && choice !== analyticsVersion);
      } catch {}
    }
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationError) {
        if (typeof window !== 'undefined' && /dynamically imported module|importing a module script|loading chunk|module script failed/i.test(event.error?.message || '')) {
          const target = new URL(event.url, window.location.href);
          if (target.origin === window.location.origin) {
            try {
              const key = 'trovio.bundle-recovery';
              if (Date.now() - Number(sessionStorage.getItem(key) || 0) > 60000) {
                sessionStorage.setItem(key, String(Date.now()));
                window.location.assign(target.href);
                return;
              }
            } catch {
              // Offer a manual retry if session storage is unavailable.
            }
          }
        }
        this.menu.set(false);
        this.opening.set(false);
        this.failedToOpen.set(true);
      }
      if (event instanceof NavigationEnd) {
        this.opening.set(false);
        this.failedToOpen.set(false);
        this.menu.set(false);
        this.blockedArea.set(
          /^\/(sucursales|mi-negocio|admin)(\/|$)/.test(
            event.urlAfterRedirects,
          ),
        );
        const path = event.urlAfterRedirects.split(/[?#]/)[0];
        const canonicalPath = path === '/preguntas-frecuentes' ? '/ayuda' : path;
        const firstDocument = !this.lastPage && this.document.querySelector('meta[name="robots"]')?.getAttribute('content') === 'noindex,follow';
        if (this.lastPage !== path) {
          const schema = this.document.querySelector('script[type="application/ld+json"]');
          if (this.lastPage || schema?.getAttribute('data-page') !== path)
            schema?.remove();
          this.lastPage = path;
          this.client.pageView(path);
        }
        const privatePage =
          /^\/(sucursales|mi-negocio|admin|cuenta|login|registro|recuperar-clave|verificar-correo|invitacion)/.test(
            event.urlAfterRedirects,
          );
        this.privatePage.set(
          /^\/(sucursales|mi-negocio|admin|cuenta)/.test(
            event.urlAfterRedirects,
          ),
        );
        this.meta.updateTag({
          name: 'robots',
          content:
            firstDocument || privatePage ||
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
          canonicalPath,
          ROUTE_TITLES[canonicalPath] || 'Trovio, repuestos para tu auto',
          descriptions[canonicalPath] || 'Encuentra piezas y autos donantes de negocios de Chile.',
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
  signingOut = signal(false);
  async logout() {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    try {
      // Let the inventory guard protect unsaved edits before ending the session.
      if (this.router.url !== '/' && !(await this.router.navigateByUrl('/', { replaceUrl: true }))) return;
      await this.client.logout();
      if (this.router.url !== '/') await this.router.navigateByUrl('/', { replaceUrl: true });
      this.document.defaultView?.scrollTo(0, 0);
    } catch (error) {
      this.client.authError.set(errorText(error));
    } finally {
      this.signingOut.set(false);
    }
  }
  choose(yes: boolean) {
    try {
      const previous = localStorage.getItem('trovio.analytics');
      if(!yes)sessionStorage.removeItem('trovio.adContext');
      localStorage.setItem('trovio.analytics', yes ? analyticsVersion : 'no');
      if (yes && previous !== analyticsVersion) this.client.pageView(this.router.url);
    } catch {}
    this.consent.set(false);
  }
}
