import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AutoClient, ClientError, errorText } from './client';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';

@Component({
  selector: 'seller-ads',
  imports: [FormsModule, RouterLink],
  template: `
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (info(); as i) {
      <fieldset [disabled]="busy()">
        @if (draft; as d) {
          <div class="bar">
            <h2>{{ d.id ? 'Editar anuncio' : d.renew ? 'Renovar anuncio' : 'Crear anuncio' }}</h2>
            <button (click)="close()">Volver</button>
          </div>
          <form class="panel" ngNativeValidate (ngSubmit)="save('submit')">
            <label
              >Nombre de campaña<input name="name" required maxlength="100" [(ngModel)]="d.name"
            /></label>
            <label
              >Inicio solicitado en Chile<input
                name="start"
                type="date"
                [min]="i.today"
                [disabled]="d.payment !== 'pending'"
                [(ngModel)]="d.start"
            /></label>
            <small
              >JPG, PNG o WebP · Máximo 5 MB por archivo. Usa imágenes que tengas permiso de
              publicar.</small
            >
            @for (k of formats; track k) {
              <label
                >{{ k === 'mobile' ? 'Celular · 1080 × 360' : 'Escritorio · 1920 × 320' }}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  (change)="upload(k, $event)"
                />
              </label>
              @if (images[k]) {
                <img [alt]="'Vista previa ' + k" [src]="images[k]" [class.mobile]="k === 'mobile'" />
              }
            }
            <label
              >Al pulsar mi anuncio<select name="target" [(ngModel)]="d.target">
                <option value="whatsapp">Abrir WhatsApp</option>
                <option value="web">Visitar sitio web</option>
                <option value="profile">Ver mi perfil de Trovio</option>
              </select></label
            >
            @if (d.target === 'web') {
              <label
                >Enlace HTTPS<input type="url" name="url" maxlength="1500" [(ngModel)]="d.url"
              /></label>
            }
            @if (d.target === 'whatsapp') {
              <label
                >WhatsApp con código de país<input name="phone" type="tel" [(ngModel)]="d.phone"
              /></label>
              <label
                >Mensaje sugerido<input name="message" maxlength="300" [(ngModel)]="d.message"
              /></label>
            }
            <strong
              >{{ money(d.amount) }} ·
              {{
                d.payment === 'pending'
                  ? 'Pendiente de transferencia'
                  : d.payment === 'transfer'
                    ? 'Pago confirmado'
                    : 'Cortesía'
              }}</strong
            >
            @if (d.id) {
              <small
                >Guardar cambios retira el anuncio de portada hasta una nueva aprobación. Se mantienen
                las fechas de las campañas pagadas.</small
              >
            }
            <div class="bar">
              <button type="button" (click)="save('draft')">Guardar borrador</button
              ><button class="button" type="submit">Enviar a revisión</button>
            </div>
          </form>
        } @else {
          <div class="offer">
            <strong>{{ i.tariff.discount }}% de descuento permanente</strong>
            <span
              ><s>{{ money(i.tariff.price) }}</s> · {{ money(i.tariff.amount) }} por 30 días, también al
              renovar</span
            >
            <a routerLink="/publicidad" fragment="como-funciona">Cómo funciona la publicidad →</a>
          </div>
          <div class="bar">
            <h2>Mis anuncios</h2>
            <button class="button" [disabled]="i.pending >= 3" (click)="edit()">＋ Crear anuncio</button>
          </div>
          <div class="bar">
            <small
              >{{ i.live }} activos · {{ i.pending }} de 3 pendientes de pago · {{ i.total }} en
              total</small
            ><button (click)="load(page)">Actualizar</button>
          </div>
          @for (r of i.rows; track r.id) {
            <article class="panel">
              <div class="bar">
                <strong>{{ r.data.name }}</strong
                ><b>{{ r.status }}</b>
              </div>
              <small
                >{{ r.start || 'Sin fecha' }} · {{ r.finish || 'Por definir' }} ·
                {{ money(r.data.amount) }}</small
              >
              @if (r.reason) {
                <p role="alert">{{ r.reason }}</p>
              }
              @if (r.data.payment === 'pending' && r.stage === 'review') {
                <small
                  >La publicación requiere confirmación de transferencia y aprobación de Trovio.</small
                >
                <a class="button" [href]="contact(r)" target="_blank" rel="noopener"
                  >Coordinar pago por WhatsApp ↗</a
                >
              }
              @if (r.data.payment !== 'pending') {
                <small
                  >{{ r.data.payment === 'transfer' ? 'Pago confirmado' : 'Cortesía' }} ·
                  {{ r.views || 0 }} vistas · {{ r.clicks || 0 }} clics · {{ r.whatsapp || 0 }} a
                  WhatsApp</small
                >
              }
              <div class="bar">
                @if (r.status !== 'Finalizada') {
                  <button (click)="edit(r)">Editar</button>
                }
                @if (r.data.payment === 'pending') {
                  <button (click)="discard(r)">Eliminar</button>
                } @else {
                  <button [disabled]="i.pending >= 3" (click)="edit(r, true)">Renovar</button>
                }
              </div>
            </article>
          } @empty {
            <p>Aún no tienes anuncios en esta página.</p>
          }
          <div class="bar">
            <button [disabled]="!page" (click)="load(page - 1)">Anterior</button> {{ page + 1 }} de
            {{ last()
            }}<button [disabled]="page + 1 >= last()" (click)="load(page + 1)">Siguiente</button>
          </div>
        }
      </fieldset>
    } @else if (!busy()) {
      <button (click)="load(0)">Reintentar</button>
    }
    @if (busy()) {
      <p role="status">Procesando…</p>
    }
  `,
  styles: `
    :host,
    fieldset,
    .panel,
    .offer {
      display: grid;
      gap: 12px;
      min-width: 0;
      grid-template-columns: minmax(0, 1fr);
      overflow-wrap: anywhere;
    }
    fieldset {
      border: 0;
      margin: 0;
      padding: 0;
    }
    .offer {
      background: linear-gradient(110deg, #0b3044, #115654);
      color: white;
      padding: 18px;
      border-radius: 18px;
      gap: 6px;
    }
    .offer a {
      color: #79eed2;
      font-size: 14px;
    }
    .offer strong {
      font-size: 20px;
    }
    .bar {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
    }
    button:not(.button) {
      background: white;
      border: 1px solid #c9d7e1;
      border-radius: 10px;
      padding: 10px;
      color: inherit;
      cursor: pointer;
    }
    button:disabled {
      opacity: 0.5;
    }
    .panel {
      padding: 16px;
      gap: 10px;
    }
    img {
      width: 100%;
      border-radius: 12px;
    }
    .mobile {
      max-width: 390px;
    }
    b {
      background: #e0f6ef;
      padding: 5px 9px;
      font-size: 13px;
      border-radius: 9px;
    }
    small {
      color: #465e6d;
    }
  `,
})
export class SellerAds {
  client = inject(AutoClient);
  busy = signal(false);
  error = signal('');
  notice = signal('');
  info = signal<any>(null);
  page = 0;
  draft: any;
  images: any = {};
  formats = ['mobile', 'desktop'];
  ngOnInit() {
    void this.load(0);
  }
  money(n: number) {
    return '$' + Number(n).toLocaleString('es-CL');
  }
  last() {
    return Math.max(1, Math.ceil(this.info().total / 15));
  }
  api(body: any) {
    return this.client.request('/business/ads', 'POST', body, true);
  }
  contact(r: any) {
    return (
      LEGAL_IDENTITY.whatsappUrl +
      '?text=' +
      encodeURIComponent(
        'Hola, quiero coordinar la transferencia de ' +
          this.money(r.data.amount) +
          ' para ' +
          this.info().store.business_name +
          '. Campaña ' +
          r.data.name +
          ' · ' +
          r.id,
      )
    );
  }
  async run(fn: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
      window.scrollTo(0, 0);
    } finally {
      this.busy.set(false);
    }
  }
  async refresh(page: number) {
    this.info.set(await this.api({ action: 'list', page }));
    this.page = page;
  }
  load(page: number) {
    return this.run(() => this.refresh(page));
  }
  close() {
    this.draft = null;
    this.images = {};
    this.error.set('');
  }
  edit(r?: any, renew = false) {
    return this.run(async () => {
      const i = this.info(),
        data = r?.data;
      const previews = r?.preview ? await this.api({ action: 'images', id: r.id }) : {};
      this.images = {
        mobile: previews.mobile || data?.mobile,
        desktop: previews.desktop || data?.desktop,
      };
      this.draft = {
        target: 'whatsapp',
        phone: i.store.public_phone,
        message: 'Hola, vi tu anuncio en Trovio.',
        ...data,
        version: r?.version,
        id: renew ? undefined : r?.id,
        renew: renew ? r.id : undefined,
        payment: r && !renew ? data.payment : 'pending',
        amount: r && !renew ? data.amount : i.tariff.amount,
        start:
          !renew && r?.start && (r.start >= i.today || data.payment !== 'pending') ? r.start : i.today,
      };
      window.scrollTo(0, 0);
    });
  }
  upload(k: string, event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file) return;
    return this.run(async () => {
      if (file.size > 5242880 || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type))
        throw new ClientError('Usa JPG, PNG o WebP de hasta 5 MB.', 'IMAGE');
      const bitmap = await createImageBitmap(file);
      try {
        const ratio = k === 'mobile' ? 3 : 6;
        if (Math.abs(bitmap.width / bitmap.height - ratio) >= 0.04)
          throw new ClientError('El banner debe tener proporción ' + ratio + ':1.', 'IMAGE');
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(bitmap.width, k === 'mobile' ? 1080 : 1920);
        canvas.height = Math.round(canvas.width / ratio);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const src = canvas.toDataURL('image/webp', 0.92);
        this.images[k] = src;
        this.draft[k + 'File'] = src.split(',')[1];
      } finally {
        bitmap.close();
      }
    });
  }
  save(action: string) {
    return this.run(async () => {
      await this.api({ ...this.draft, quoted: this.draft.amount, action });
      this.close();
      this.notice.set(
        action === 'draft'
          ? 'Borrador guardado.'
          : 'Recibimos tu anuncio. Revisa su estado y coordina la transferencia si está pendiente.',
      );
      window.scrollTo(0, 0);
      await this.refresh(0);
    });
  }
  discard(r: any) {
    if (confirm('¿Eliminar este anuncio pendiente?'))
      void this.run(async () => {
        await this.api({ action: 'discard', id: r.id, version: r.version });
        await this.refresh(0);
      });
  }
}
