import { Component, Input, Output, EventEmitter } from '@angular/core';

@Component({
  selector: 'catalog-quantity',
  standalone: true,
  styleUrl: './catalog-pager.scss',
  template: ` <button
      class="quantity"
      aria-haspopup="dialog"
      [attr.aria-label]="'Productos por página, ' + size"
      (click)="options.showModal()"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
      </svg>
      {{ size }} por página
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
    <dialog
      #options
      aria-labelledby="quantity-title"
      (click)="dismiss($event, options)"
    >
      <section>
        <header>
          <h3 id="quantity-title">Productos por página</h3>
          <button aria-label="Cerrar" (click)="options.close()">
            <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <div class="choices">
          @for (n of [12, 24, 48, 96]; track n) {
            <button
              [attr.aria-pressed]="size === n"
              (click)="options.close(); size !== n && changeSize.emit(n)"
            >
              {{ n }}
            </button>
          }
        </div>
      </section>
    </dialog>`,
})
export class CatalogQuantity {
  @Input() size = 24;
  @Output() changeSize = new EventEmitter<number>();
  dismiss(e: MouseEvent, dialog: HTMLDialogElement) {
    if (e.target === dialog) dialog.close();
  }
}

@Component({
  selector: 'catalog-pager',
  standalone: true,
  styleUrl: './catalog-pager.scss',
  template: ` <nav aria-label="Páginas de repuestos">
      <button
        class="arrow back"
        aria-label="Página anterior"
        [disabled]="page <= 1"
        (click)="move.emit(page - 1)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 12H4m7-7-7 7 7 7" /></svg
        ><span>Anterior</span>
      </button>
      <div class="numbers">
        @for (n of numbers(); track $index) {
          @if (n) {
            <button
              class="page-number"
              [class.current]="page === n"
              [attr.aria-current]="page === n ? 'page' : null"
              [attr.aria-label]="'Página ' + n"
              (click)="page !== n && move.emit(n)"
            >
              {{ n }}
            </button>
          } @else {
            <span aria-hidden="true">…</span>
          }
        }
      </div>
      <button
        class="picker"
        aria-haspopup="dialog"
        [attr.aria-label]="'Elegir página, ' + page + ' de ' + last"
        (click)="jump.value = ''; chooser.showModal(); jump.focus()"
      >
        <span
          >Página <b>{{ page }}</b> de {{ last }}</span
        >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <button
        class="arrow next"
        aria-label="Página siguiente"
        [disabled]="page >= last"
        (click)="move.emit(page + 1)"
      >
        <span>Siguiente</span
        ><svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 12h16m-7-7 7 7-7 7" />
        </svg>
      </button>
    </nav>
    <dialog
      #chooser
      aria-labelledby="page-title"
      (click)="$event.target === chooser && chooser.close()"
    >
      <section>
        <header>
          <h3 id="page-title">Ir a una página</h3>
          <button aria-label="Cerrar" (click)="chooser.close()">
            <svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <div class="jump">
          <input
            #jump
            (keydown.enter)="
              $event.preventDefault();
              jump.reportValidity() && choose(jump.valueAsNumber, chooser)
            "
            type="number"
            inputmode="numeric"
            aria-label="Número de página"
            [placeholder]="'1 a ' + last"
            min="1"
            [max]="last"
            required
          />
          <button
            class="submit"
            type="button"
            (click)="
              jump.reportValidity() && choose(jump.valueAsNumber, chooser)
            "
          >
            Ir <svg viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
          </button>
        </div>
        <div class="choices">
          @for (n of shortcuts(); track n) {
            <button
              [attr.aria-label]="'Página ' + n"
              [attr.aria-current]="page === n ? 'page' : null"
              (click)="choose(n, chooser)"
            >
              {{ n }}
            </button>
          }
        </div>
      </section>
    </dialog>`,
})
export class CatalogPager {
  @Input() page = 1;
  @Input() last = 1;
  @Output() move = new EventEmitter<number>();
  numbers() {
    if (this.last <= 7)
      return Array.from({ length: this.last }, (_, i) => i + 1);
    if (this.page <= 4) return [1, 2, 3, 4, 5, 0, this.last];
    if (this.page >= this.last - 3)
      return [
        1,
        0,
        this.last - 4,
        this.last - 3,
        this.last - 2,
        this.last - 1,
        this.last,
      ];
    return [1, 0, this.page - 1, this.page, this.page + 1, 0, this.last];
  }
  shortcuts() {
    return this.numbers().filter(Boolean);
  }
  choose(n: number, dialog: HTMLDialogElement) {
    if (!Number.isInteger(n) || n < 1 || n > this.last) return;
    dialog.close();
    if (n !== this.page) this.move.emit(n);
  }
}
