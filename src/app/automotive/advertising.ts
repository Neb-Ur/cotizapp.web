import { Component, ElementRef, inject, signal, HostListener } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AutoClient } from './client';
import { analyticsVersion } from './traffic-pages';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';

export const placements: Record<string, { title: string; action: string; path: string; image: string }> =
  {
    'house-ads': {
      title: 'Tu negocio podría estar aquí',
      action: 'Anúnciate en Trovio',
      path: '/publicidad',
      image: 'alternador',
    },
    'house-business': {
      title: '¿Tienes una desarmaduría?',
      action: 'Publica tu negocio gratis',
      path: '/publicar-mi-negocio',
      image: 'optico',
    },
    'house-parts': {
      title: '¿Vendes repuestos?',
      action: 'Únete a Trovio',
      path: '/publicar-mi-negocio',
      image: 'disco',
    },
  };
export function adConsent() {
  try {
    return localStorage.getItem('trovio.analytics') === analyticsVersion;
  } catch {
    return false;
  }
}

@Component({
  selector: 'tv-campaigns',
  imports: [RouterLink],
  host: { 'aria-label': 'Publicidad de portada', role: 'region', 'aria-roledescription': 'carrusel' },
  template: ` @if (current(); as ad) {
      <div
        class="frame"
        (touchstart)="start = $event.touches[0].clientX"
        (touchend)="swipe($event)"
        (pointerenter)="hover = $event.pointerType === 'mouse'"
        (pointerleave)="hover = false"
      >
        @if (house[ad.id]; as own) {
          <a [routerLink]="own.path" [class]="'creative ' + ad.id" (click)="clicked()">
            <div>
              <small>TROVIO</small><strong>{{ own.title }}</strong
              ><b>{{ own.action }} →</b>
            </div>
            <img [src]="'/assets/referencias/' + own.image + '.webp'" alt="" />
          </a>
        } @else {
          <a [href]="ad.href" rel="noopener noreferrer sponsored" target="_blank" (click)="clicked()">
            <picture
              ><source media="(max-width: 650px)" [srcset]="ad.mobile" />
              <img
                [src]="ad.desktop"
                [alt]="'Publicidad de ' + ad.company"
                (load)="loaded(ad.id)"
                (error)="broken(ad.id)"
              />
            </picture>
          </a>
        }
      </div>
    }
    @if (current() || link()) {
      <div class="controls">
        @if (current()) {
          <span>Publicidad</span>
        }
        @if (slides.length > 1) {
          <div class="dots">
            @for (ad of slides; track ad.id) {
              <button
                [attr.aria-label]="'Banner ' + ($index + 1)"
                [attr.aria-pressed]="current()?.id === ad.id"
                (click)="select($index)"
              ></button>
            }
            <button
              class="pause"
              [attr.aria-label]="paused() ? 'Reanudar rotación' : 'Pausar rotación'"
              (click)="paused.set(!paused())"
            >
              {{ paused() ? '▶' : 'Ⅱ' }}
            </button>
          </div>
        }
        @if (link()) {
          <a routerLink="/publicidad">Anúnciate aquí ↗</a>
        }
      </div>
    }`,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .frame {
      container-type: inline-size;
      aspect-ratio: 6/1;
      overflow: hidden;
      position: relative;
      border-radius: 18px;
      background: #eef4f6;
      touch-action: pan-y pinch-zoom;
    }
    .frame a,
    picture,
    picture img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
      text-decoration: none;
    }
    .frame a:focus-visible {
      outline-offset: -4px;
    }
    .frame .creative {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 6%;
      background: linear-gradient(115deg, #092a3d 56%, #125059 56% 61%, #74e6c5 61%);
      color: white;
    }
    .frame .house-business {
      background: linear-gradient(115deg, #06483e 56%, #0a6756 56% 61%, #bceee3 61%);
    }
    .frame .house-parts {
      background: linear-gradient(115deg, #172d51 56%, #23506f 56% 61%, #b1def7 61%);
    }
    .creative img {
      width: 31%;
      height: 94%;
      object-fit: contain;
      mix-blend-mode: multiply;
      transform: rotate(-10deg);
    }
    .creative small {
      font-weight: 800;
      color: #8bf4d7;
      letter-spacing: 0.2em;
      font-size: 1.1cqw;
    }
    .creative strong {
      display: block;
      font-size: 3.2cqw;
      line-height: 1.1;
      letter-spacing: -0.045em;
      margin: 0.25em 0 0.45em;
      font-weight: 800;
    }
    .creative b {
      font-size: 1.3cqw;
      background: #54dfb8;
      color: #0a2c40;
      padding: 0.48em 0.95em;
      border-radius: 8px;
      display: inline-block;
    }
    .controls,
    .dots {
      display: flex;
      gap: 3px;
      align-items: center;
    }
    .controls {
      justify-content: space-between;
      min-height: 35px;
      color: #516675;
      font-size: 12px;
    }
    .controls a {
      font-weight: 750;
      color: #006452;
      margin-left: auto;
      text-decoration: none;
      white-space: nowrap;
      padding-block: 7px;
    }
    .dots {
      margin-left: auto;
      gap: 0;
    }
    button {
      display: grid;
      place-content: center;
      background: none;
      border: 0;
      width: 25px;
      height: 34px;
      cursor: pointer;
      color: #315164;
      font-size: 12px;
    }
    button:not(.pause)::before {
      content: '';
      background: #b0c6d0;
      border-radius: 12px;
      width: 7px;
      height: 7px;
    }
    button[aria-pressed='true']::before {
      width: 21px;
      background: #00816c;
    }
    @media (max-width: 650px) {
      .frame {
        aspect-ratio: 3/1;
        border-radius: 14px;
        margin-top: 14px;
      }
      .frame .creative {
        padding: 0 4%;
      }
      .creative div {
        max-width: 57%;
        line-height: 1;
      }
      .creative small {
        font-size: 2.3cqw;
      }
      .creative strong {
        font-size: 4.85cqw;
        margin: 0.28em 0 0.48em;
      }
      .creative b {
        font-size: 3.05cqw;
        padding: 0.6em 0.85em;
      }
      .creative img {
        width: 34%;
        height: 84%;
      }
      .controls {
        font-size: 11px;
      }
    }
    @media (max-width: 360px) {
      .controls span {
        font-size: 10px;
      }
      .dots button {
        width: 21px;
      }
      .controls a {
        font-size: 10px;
      }
    }
  `,
})
export class Campaigns {
  private client = inject(AutoClient);
  private host = inject(ElementRef);
  house = placements;
  slides: any[] = [];
  current = signal<any>(null);
  link = signal(false);
  paused = signal(false);
  hover = false;
  start = 0;
  private visible = false;
  private lastDay = '';
  private dayAt = 0;
  private ready = false;
  private observer?: IntersectionObserver;
  private timer?: number;
  private elapsed = 0;
  private seconds = 6;
  private disposed = false;
  private seen = new Set<string>();
  private clicks = new Set<string>();
  private events = new Map<string, { id: string; view: boolean; click: boolean }>();
  async ngOnInit() {
    if (typeof window === 'undefined') return;
    let context = '';
    try {
      if (adConsent()) context = sessionStorage.getItem('trovio.adContext') || '';
    } catch {}
    try {
      const data = await this.client.request('/ads' + (context ? '?' + context : ''));
      if (this.disposed || !Array.isArray(data.slides)) return;
      this.link.set(data.link);
      this.slides = data.slides;
      this.seconds = data.seconds;
      this.paused.set(!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      this.select(0);
      if (!this.slides.length) return;
      this.observer = new IntersectionObserver(
        ([e]) => {
          this.visible = e.intersectionRatio >= 0.5;
        },
        { threshold: [0, 0.5] },
      );
      this.observer.observe(this.host.nativeElement);
      this.timer = window.setInterval(() => this.tick(), 1000);
    } catch {
      /* Advertising must never block the catalog. */
    }
  }
  loaded(id: string) {
    if (this.current()?.id === id) this.ready = true;
  }
  broken(id: string) {
    if (this.current()?.id !== id) return;
    this.slides = this.slides.filter((s) => s.id !== id);
    this.select(0);
  }
  select(i: number) {
    this.elapsed = 0;
    const item = this.slides[i] || null;
    if (item === this.current()) return;
    this.ready = !!this.house[item?.id];
    this.current.set(item);
  }
  swipe(e: TouchEvent) {
    const delta = this.start - e.changedTouches[0].clientX;
    if (Math.abs(delta) > 45) this.next(delta > 0 ? 1 : -1);
  }
  next(step: number) {
    this.select((this.slides.indexOf(this.current()) + step + this.slides.length) % this.slides.length);
  }
  private tick() {
    const ad = this.current();
    if (!ad || !this.visible || document.hidden) return;
    if (ad.finish && Date.now() - this.dayAt > 1000) {
      this.lastDay = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
      this.dayAt = Date.now();
    }
    if (ad.finish && ad.finish < this.lastDay) {
      this.broken(ad.id);
      return;
    }
    if (this.ready) this.record(false);
    if (
      this.slides.length > 1 &&
      !this.paused() &&
      !this.hover &&
      !this.host.nativeElement.querySelector(':focus-visible') &&
      ++this.elapsed >= this.seconds
    )
      this.next(1);
  }
  private record(click: boolean) {
    const id = this.current()?.id;
    if (!id || !adConsent() || this.client.profile()?.admin || (click ? this.clicks : this.seen).has(id))
      return;
    const row = this.events.get(id) || { id, view: false, click: false };
    if (!this.seen.has(id)) {
      this.seen.add(id);
      row.view = true;
    }
    if (click) {
      this.clicks.add(id);
      row.click = true;
    }
    this.events.set(id, row);
  }
  clicked() {
    this.record(true);
    this.flush();
  }
  @HostListener('document:visibilitychange') visibility() {
    if (document.hidden) this.flush();
  }
  @HostListener('window:pagehide') flush() {
    const rows = Array.from(this.events.values());
    this.events.clear();
    if (rows.length && adConsent())
      void this.client
        .request('/ads/metrics', 'POST', { rows, consent: analyticsVersion })
        .catch(() => {});
  }
  ngOnDestroy() {
    this.disposed = true;
    this.observer?.disconnect();
    if (this.timer) window.clearInterval(this.timer);
    this.flush();
  }
}

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `<section class="container section">
    <div class="intro">
      @if (prices(); as t) {
        <span class="eyebrow">Publicidad · Beneficio permanente</span>
        <h1>
          {{ client.profile()?.store ? 'Tienes' : 'Regístrate gratis y obtén' }} {{ t.discount }}% de
          descuento para siempre
        </h1>
        <p>
          Promociona tu negocio en la portada de Trovio. El descuento se aplica sobre la tarifa vigente
          cada vez que renueves.
        </p>
        <div class="ad-price">
          <s>{{ money(t.price) }}</s> <strong>{{ money(t.amount) }}</strong><span>/ 30 días</span>
        </div>
        @if (client.profile()?.store) {
          <a class="button" routerLink="/mi-negocio" [queryParams]="{ tab: 'ads' }"
            >Gestionar mis anuncios →</a
          >
        } @else {
          <a class="button" routerLink="/registro" [queryParams]="{ from: 'ads' }"
            >Registrarme gratis y ahorrar {{ t.discount }}%</a
          >
          <a routerLink="/login" [queryParams]="{ next: '/mi-negocio?tab=ads' }"
            >Ya tengo cuenta · Iniciar sesión</a
          >
          <a [href]="contact" target="_blank" rel="noopener noreferrer"
            >Continuar sin registro por {{ money(t.price) }} ↗</a
          >
        }
      } @else {
        <h1>Publicidad en Trovio</h1>
        <a [href]="contact" target="_blank" rel="noopener noreferrer"
          >Consultar tarifas por WhatsApp ↗</a
        >
      }
    </div>
    <a
      class="guide"
      href="/publicidad#como-funciona"
      (click)="$event.preventDefault(); guide.scrollIntoView()"
      >¿Cómo funciona la publicidad? ↓</a
    >
    <h2 #guide id="como-funciona" style="scroll-margin-top:100px">Cómo anunciar en Trovio</h2>
    <p>
      Tu banner comparte el carrusel con otros negocios y mensajes de Trovio. La selección puede variar
      según las búsquedas consentidas, la prioridad y las fechas de cada campaña. El visitante puede
      pausar la rotación o cambiar de anuncio.
    </p>
    <div class="steps">
      <article class="panel">
        <h2>01 · Prepara tu anuncio</h2>
        <p>
          En Mi negocio → Mis anuncios puedes guardar un borrador y enviarlo a revisión. Sin registro,
          coordina todo directamente por WhatsApp.
        </p>
      </article>
      <article class="panel">
        <h2>02 · Envía tus banners</h2>
        <p>
          Prepara una versión móvil de 1080 × 360 y otra de escritorio de 1920 × 320 píxeles. JPG, PNG o
          WebP, hasta 5 MB por imagen. Usa contenido que tengas derecho a publicar.
        </p>
      </article>
      <article class="panel">
        <h2>03 · Confirma tu campaña</h2>
        <p>
          Revisa la propuesta y realiza la transferencia a Trovio según lo acordado. Nuestro equipo
          confirma la recepción y programa la campaña. Sin cobros automáticos.
        </p>
      </article>
    </div>
    <h2>Así se verá en portada</h2>
    <p>
      La campaña dura 30 días desde el inicio acordado. Solo publicamos tras validar el pago o la
      cortesía y aprobar el contenido. Cada renovación se coordina por separado.
    </p>
    <div class="example">
      <div>
        {{ example() ? 'Desarmaduría del Sur' : 'Repuestos para tu auto' }}<br /><b
          >{{ example() ? 'Cotiza por WhatsApp' : 'Visita nuestra tienda' }} →</b
        >
      </div>
      <img
        [src]="example() ? '/assets/referencias/disco.webp' : '/assets/referencias/optico.webp'"
        alt=""
      />
    </div>
    <button class="button secondary" (click)="example.set(!example())">Ver otro ejemplo →</button>
    <p>
      Ejemplo ilustrativo. Todo el banner puede abrir tu WhatsApp con un mensaje preparado o llevar a tu
      sitio web o perfil de Trovio.
    </p>
    <p>
      Los espacios rotan junto con otros anunciantes y mensajes de Trovio. Podemos compartir
      visualizaciones y clics medidos con consentimiento. No se garantizan visitas ni ventas.
    </p>
    <a class="button" [href]="contact" target="_blank" rel="noopener">Consultar por WhatsApp ↗</a>
    <a class="guide" routerLink="/">← Volver a la portada</a>
  </section>`,
  styles: `
    .intro {
      display: grid;
      justify-items: start;
      gap: 14px;
    }
    .intro h1,
    .intro p {
      margin: 0 !important;
    }
    .intro a:not(.button) {
      color: white;
      text-decoration: underline;
    }
    .ad-price {
      display: flex;
      gap: 9px;
      align-items: baseline;
      flex-wrap: wrap;
      font-size: 14px;
    }
    .ad-price strong {
      font-size: clamp(22px, 6vw, 32px);
    }
    .ad-price s {
      color: #d0e3e8;
      font-size: 16px;
    }
    .intro .button {
      justify-content: center;
      text-align: center;
    }
    .guide {
      display: block;
      font-weight: 700;
      margin: 20px 0;
    }
    .example {
      margin-bottom: 10px;
    }
    section {
      max-width: 1080px;
    }
    .intro {
      background: linear-gradient(120deg, #0a3144, #125451);
      color: white;
      border-radius: 22px;
      padding: clamp(22px, 5vw, 54px);
    }
    .intro h1 {
      font-size: clamp(30px, 5vw, 50px);
      max-width: 750px;
      line-height: 1.1;
      margin: 15px 0;
    }
    .intro p {
      max-width: 660px;
    }
    .intro .button {
      background: #56e3bd;
      color: #0c3440;
    }
    .intro .eyebrow {
      color: #91f5d6;
    }
    .steps {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: 14px;
      margin: 22px 0;
    }
    h2 {
      font-size: 20px;
    }
    .example {
      aspect-ratio: 6/1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #cff4eb;
      padding: 0 5%;
      border-radius: 15px;
      font-size: clamp(15px, 3vw, 32px);
      font-weight: 800;
    }
    .example b {
      font-size: 0.65em;
      color: #066958;
    }
    .example img {
      width: 30%;
      height: 90%;
      object-fit: contain;
      mix-blend-mode: multiply;
    }
    @media (max-width: 650px) {
      .example {
        aspect-ratio: 3/1;
      }
    }
  `,
})
export class AdvertisingPage {
  client = inject(AutoClient);
  prices = signal<any>(null);
  example = signal(false);
  ngOnInit() {
    if (typeof window !== 'undefined') {
      void this.client
        .adPrices()
        .then((p) => this.prices.set(p))
        .catch(() => {});
      if (location.hash === '#como-funciona')
        setTimeout(() => document.getElementById('como-funciona')?.scrollIntoView(), 200);
    }
  }
  money(n: number) {
    return '$' + Number(n).toLocaleString('es-CL');
  }
  get contact() {
    const p = this.prices();
    return (
      LEGAL_IDENTITY.whatsappUrl +
      '?text=' +
      encodeURIComponent(
        'Hola, quiero anunciar mi negocio en Trovio' +
          (p
            ? ' por ' +
              this.money(this.client.profile()?.store ? p.amount : p.price) +
              ' durante 30 días'
            : '') +
          '. ¿Qué fechas tienen disponibles?',
      )
    );
  }
}
