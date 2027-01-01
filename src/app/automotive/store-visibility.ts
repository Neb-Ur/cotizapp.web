import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AutoClient, errorText } from './client';
import { UiIcon } from './ui-icon';

interface ExternalStore {
  id: string;
  name: string;
  origin: string;
  active: boolean;
  total: number;
  eligible: number;
}

@Component({
  standalone: true,
  imports: [DecimalPipe, RouterLink, UiIcon],
  template: ` <section class="container section narrow-wide">
    <a class="text-link" routerLink="/admin">← Administración</a>
    <h1>Visibilidad de tiendas externas</h1>
    <p>
      Oculta todas las fichas de una tienda en Trovio, incluidos sus enlaces
      directos. El cambio se guarda al seleccionar una opción.
    </p>
    <p class="muted">
      Al volver a mostrar la tienda, los productos agotados o despublicados
      seguirán ocultos.
    </p>
    <div class="toolbar">
      <strong
        >{{ stores().length }} tiendas · {{ visible() | number }} productos
        visibles</strong
      >
      <button class="button secondary" [disabled]="!!busy()" (click)="load()">
        <tv-icon name="clear" /> Actualizar
      </button>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (busy() === 'list') {
      <p role="status">Consultando tiendas…</p>
    }
    <div class="panel" [attr.aria-busy]="!!busy()">
      @for (s of stores(); track s.id) {
        <article [class.hidden-store]="!s.active">
          <div class="identity">
            <tv-icon name="shop" />
            <div>
              <h2>{{ s.name }}</h2>
              <a [href]="s.origin" target="_blank" rel="noopener noreferrer"
                >{{ s.origin.split('://')[1] }} ↗</a
              >
            </div>
          </div>
          <div class="count">
            <b>{{ (s.active ? s.eligible : 0) | number }}</b> de
            {{ s.total | number }} visibles
          </div>
          <select
            [attr.aria-label]="'Visibilidad de ' + s.name"
            [value]="s.active ? 'visible' : 'hidden'"
            [disabled]="!!busy()"
            (change)="update(s, $event)"
          >
            <option value="visible">Visible</option>
            <option value="hidden">Oculta</option>
          </select>
          @if (busy() === s.id || changed() === s.id) {
            <small role="status">{{
              busy() === s.id
                ? 'Guardando…'
                : s.active
                  ? 'Tienda visible en el catálogo.'
                  : 'Tienda oculta. Las fichas se conservaron.'
            }}</small>
          }
        </article>
      } @empty {
        @if (!busy() && !error()) {
          <p>Aún no hay tiendas registradas.</p>
        }
      }
    </div>
  </section>`,
  styles: `
    h1 {
      margin: 18px 0 12px;
      font-size: clamp(25px, 4vw, 36px);
    }
    .toolbar,
    .identity {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .toolbar {
      justify-content: space-between;
      margin: 22px 0 12px;
      font-size: 14px;
    }
    .panel {
      padding: 0;
      overflow: hidden;
    }
    article {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto 136px;
      gap: 8px 24px;
      align-items: center;
      padding: 18px 22px;
    }
    article + article {
      border-top: 1px solid var(--line);
    }
    .identity,
    .identity div {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .identity tv-icon {
      background: var(--surface);
      border-radius: 13px;
      padding: 12px;
      --icon-size: 21px;
    }
    h2 {
      font-size: 16px;
      letter-spacing: -0.02em;
      margin: 0 0 4px;
    }
    .identity a,
    .count {
      font-size: 13px;
      color: #48616e;
      text-decoration: none;
    }
    .identity a:hover {
      text-decoration: underline;
    }
    .count {
      font-variant-numeric: tabular-nums;
    }
    b {
      font-size: 16px;
      color: var(--ink);
    }
    select:not([multiple]) {
      font-size: 15px;
      font-weight: 750;
      background-color: var(--tv-mint);
      border-color: #afe2d2;
      color: var(--tv-green);
      cursor: pointer;
    }
    .hidden-store select:not([multiple]) {
      background-color: #fff3e3;
      border-color: #efcfa9;
      color: #833d09;
    }
    small {
      grid-column: 1/-1;
      color: var(--tv-green);
    }
    .panel > p {
      padding: 18px;
    }
    @media (max-width: 690px) {
      article {
        grid-template-columns: 1fr 116px;
        gap: 12px;
        padding: 16px;
      }
      .identity {
        grid-column: 1/-1;
      }
      .toolbar {
        font-size: 13px;
      }
      .toolbar button {
        padding: 8px 12px;
      }
      select:not([multiple]) {
        font-size: 16px;
      }
    }
  `,
})
export class StoreVisibility {
  private client = inject(AutoClient);
  stores = signal<ExternalStore[]>([]);
  visible = computed(() =>
    this.stores().reduce((sum, s) => sum + (s.active ? s.eligible : 0), 0),
  );
  busy = signal('');
  changed = signal('');
  error = signal('');
  ngOnInit() {
    void this.load();
  }
  async load() {
    if (this.busy()) return;
    this.busy.set('list');
    this.changed.set('');
    this.error.set('');
    try {
      this.stores.set(
        await this.client.request(
          '/admin/external',
          'POST',
          { action: 'list' },
          true,
        ),
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set('');
    }
  }
  async update(s: ExternalStore, event: Event) {
    const select = event.target as HTMLSelectElement;
    const active = select.value === 'visible';
    select.value = s.active ? 'visible' : 'hidden';
    if (this.busy() || active === s.active) return;
    this.busy.set(s.id);
    this.changed.set('');
    this.error.set('');
    try {
      const result = await this.client.request(
        '/admin/external',
        'POST',
        { action: 'storeVisibility', id: s.id, active },
        true,
      );
      this.stores.update((list) =>
        list.map((row) =>
          row.id === s.id ? { ...row, active: result.active } : row,
        ),
      );
      this.changed.set(s.id);
    } catch (e) {
      this.error.set(errorText(e));
      window.scrollTo(0, 0);
    } finally {
      this.busy.set('');
    }
  }
}
