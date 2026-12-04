import {
  Component,
  Input,
  OnChanges,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AutoClient, QuoteDraft, errorText, slug } from './client';

@Component({
  selector: 'auto-photo',
  standalone: true,
  template: `@if (url()) {
      <img [src]="url()" [alt]="alt" loading="lazy" />
    } @else {
      <span class="muted">Foto privada</span>
    }`,
})
export class PrivatePhoto implements OnChanges, OnDestroy {
  @Input() id = '';
  @Input() alt = 'Foto de la pieza';
  url = signal('');
  private client = inject(AutoClient);
  private sequence = 0;
  async ngOnChanges() {
    const seq = ++this.sequence;
    const next = await this.client.privatePhoto(this.id).catch(() => '');
    if (seq !== this.sequence) {
      if (next) URL.revokeObjectURL(next);
      return;
    }
    if (this.url()) URL.revokeObjectURL(this.url());
    this.url.set(next);
  }
  ngOnDestroy() {
    this.sequence++;
    if (this.url()) URL.revokeObjectURL(this.url());
  }
}
@Component({
  selector: 'auto-part-card',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: ` <article class="part-card">
    <a class="part-image" [routerLink]="['/piezas', part.id, slug(part.name)]">
      @if (part.media?.[0] || part.legacyPhoto; as photo) {
        <img
          [src]="photo.thumbnail_url || photo.url"
          [alt]="part.name"
          loading="lazy"
          width="480"
          height="320"
        />
      } @else {
        <span class="image-placeholder">Sin foto de esta pieza</span>
      }
      <span class="image-label">{{ condition(part.condition) }}</span></a
    >
    <div class="part-body">
      <span class="eyebrow">{{ part.system }}</span>
      <h3>
        <a [routerLink]="['/piezas', part.id, slug(part.name)]">{{
          part.name
        }}</a>
      </h3>
      @if (part.donor) {
        <p class="muted">
          Origen: {{ part.donor.make }} {{ part.donor.model }}
          {{ part.donor.year }}
        </p>
      } @else if (part.applications?.[0]; as fit) {
        <p class="muted">
          Aplicación declarada: {{ fit.make }} {{ fit.model }}
          {{ fit.year || 'Año por confirmar' }}
        </p>
      } @else {
        <p class="muted">Aplicación por confirmar</p>
      }
      <div class="price">
        {{
          part.price
            ? (part.price | currency: 'CLP' : 'symbol-narrow' : '1.0-0')
            : 'A cotizar'
        }}
      </div>
      <p class="availability">
        {{ availability(part.availability) }} · {{ part.stock }}
        {{ part.stock === 1 ? 'unidad' : 'unidades' }}
      </p>
      <a
        class="store-link"
        [routerLink]="['/negocios', part.store.id, slug(part.store.name)]"
        >{{ part.store.name }} <span>✓ Verificado</span></a
      >
      <p class="muted">{{ part.store.commune }}, Santiago</p>
      <button class="button secondary full" type="button" (click)="add()">
        Agregar a mi cotización
      </button>
      @if (notice()) {
        <p role="status">{{ notice() }}</p>
      }
    </div>
  </article>`,
})
export class PartCard {
  @Input({ required: true }) part: any;
  slug = slug;
  draft = inject(QuoteDraft);
  client = inject(AutoClient);
  notice = signal('');
  condition(v: string) {
    return (
      (
        {
          usado: 'Usado',
          nuevo: 'Nuevo',
          reacondicionado: 'Reacondicionado',
          para_reparar: 'Para reparar',
        } as any
      )[v] || v
    );
  }
  availability(v: string) {
    return (
      (
        {
          lista: 'Lista para entregar',
          desmontar: 'Disponible para desmontar',
          consultar: 'Consultar disponibilidad',
          agotada: 'Agotada',
        } as any
      )[v] || v
    );
  }
  add() {
    try {
      this.draft.add(this.part);
      this.notice.set('Agregada a tu lista');
      this.client.event('list_started', this.part.id);
    } catch (e) {
      this.notice.set(errorText(e));
    }
  }
}
export class AsyncPage {
  busy = signal(false);
  error = signal('');
  notice = signal('');
  async task(fn: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
