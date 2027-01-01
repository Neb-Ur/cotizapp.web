import { Component, Input, Output, EventEmitter } from '@angular/core';
import { DecimalPipe } from '@angular/common';

export const catalogSizes = [10, 12, 20, 24, 48, 50, 96, 100];

@Component({
  selector: 'catalog-pager',
  standalone: true,
  imports: [DecimalPipe],
  styleUrl: './catalog-pager.scss',
  template: ` <nav
    [attr.aria-label]="top ? 'Paginación superior' : 'Paginación inferior'"
  >
    <div class="summary">
      <label
        >Por página
        <select
          [attr.aria-label]="label('Productos por página')"
          (change)="changeSize.emit(+$any($event.target).value)"
        >
          @for (n of sizes; track n) {
            <option [value]="n" [selected]="size === n">{{ n }}</option>
          }
        </select>
      </label>
      <div class="range" role="status">
        @if (count) {
          <strong>{{ start | number }}–{{ start + count - 1 | number }}</strong>
          de <strong>{{ total | number }}</strong>
        } @else {
          {{ total | number }} productos
        }
      </div>
    </div>
    <div class="controls">
      <button
        [attr.aria-label]="label('Primera página')"
        [disabled]="page === 1"
        (click)="move.emit(1)"
      >
        <svg viewBox="0 0 24 24"><path d="M6 5v14M18 6l-6 6 6 6" /></svg>
      </button>
      <button
        [attr.aria-label]="label('Página anterior')"
        [disabled]="page === 1"
        (click)="move.emit(page - 1)"
      >
        <svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6" /></svg>
      </button>
      <label class="picker"
        >Página
        @if (last <= 200) {
          <select
            [attr.aria-label]="label('Seleccionar página')"
            (change)="move.emit(+$any($event.target).value)"
          >
            @for (n of pages; track n) {
              <option [value]="n" [selected]="page === n">{{ n }}</option>
            }
          </select>
        } @else {
          <input
            #jump
            type="number"
            inputmode="numeric"
            [attr.aria-label]="label('Seleccionar página')"
            min="1"
            [max]="last"
            required
            [value]="page"
            (keydown.enter)="jump.blur()"
            (change)="
              jump.checkValidity()
                ? move.emit(jump.valueAsNumber)
                : (jump.value = page.toString())
            "
          />
        }
        de <b>{{ last }}</b>
      </label>
      <button
        class="next"
        [attr.aria-label]="label('Página siguiente')"
        [disabled]="page >= last"
        (click)="move.emit(page + 1)"
      >
        <svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></svg>
      </button>
      <button
        [attr.aria-label]="label('Última página')"
        [disabled]="page >= last"
        (click)="move.emit(last)"
      >
        <svg viewBox="0 0 24 24"><path d="M18 5v14M6 6l6 6-6 6" /></svg>
      </button>
    </div>
  </nav>`,
})
export class CatalogPager {
  readonly sizes = catalogSizes;
  @Input() top = false;
  @Input() page = 1;
  @Input() size = 24;
  @Input() total = 0;
  @Input() count = 0;
  @Input() last = 1;
  @Output() move = new EventEmitter<number>();
  @Output() changeSize = new EventEmitter<number>();
  get start() {
    return (this.page - 1) * this.size + 1;
  }
  get pages() {
    return Array.from({ length: Math.min(200, this.last) }, (_, i) => i + 1);
  }
  label(s: string) {
    return this.top ? s + ' arriba' : s;
  }
}
