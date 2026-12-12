import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';

let nextId = 0;
@Component({
  selector: 'app-inventory-select',
  standalone: true,
  imports: [OverlayModule],
  template: `<div
    class="inventory-select"
    cdkOverlayOrigin
    #origin="cdkOverlayOrigin"
  >
    <input
      [id]="id"
      role="combobox"
      [attr.aria-label]="label"
      aria-autocomplete="list"
      [attr.aria-expanded]="open"
      [attr.aria-controls]="id + '-list'"
      [attr.aria-activedescendant]="
        open && active >= 0 ? id + '-' + active : null
      "
      [value]="display()"
      [readOnly]="!allowCustom"
      [disabled]="disabled"
      [placeholder]="placeholder"
      autocomplete="off"
      (click)="show()"
      (input)="type($event)"
      (keydown)="key($event)"
      (blur)="blur()"
    />
    <span class="select-chevron" aria-hidden="true">⌄</span>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open"
      [cdkConnectedOverlayWidth]="width()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="open = false"
    >
      <div
        [id]="id + '-list'"
        role="listbox"
        [attr.aria-label]="label"
        class="inventory-options"
      >
        @for (option of filtered(); track option; let i = $index) {
          <button
            type="button"
            role="option"
            tabindex="-1"
            [id]="id + '-' + i"
            [class.highlighted]="active === i"
            [attr.aria-selected]="value === option"
            (pointerdown)="$event.preventDefault()"
            (click)="choose(option)"
          >
            {{ labels[option] || option }}
          </button>
        } @empty {
          <p>
            {{
              allowCustom ? 'Puedes escribir una opción nueva.' : 'Sin opciones'
            }}
          </p>
        }
      </div>
    </ng-template>
  </div>`,
})
export class InventorySelect {
  @Input() label = '';
  @Input() value = '';
  @Input() options: string[] = [];
  @Input() labels: Record<string, string> = {};
  @Input() allowCustom = true;
  @Input() disabled = false;
  @Input() placeholder = 'Seleccionar';
  @Output() valueChange = new EventEmitter<string>();
  id = 'inventory-select-' + nextId++;
  positions = [
    {
      originX: 'start' as const,
      originY: 'bottom' as const,
      overlayX: 'start' as const,
      overlayY: 'top' as const,
      offsetY: 4,
    },
    {
      originX: 'end' as const,
      originY: 'bottom' as const,
      overlayX: 'end' as const,
      overlayY: 'top' as const,
      offsetY: 4,
    },
  ];
  width() {
    return Math.max(
      220,
      this.element.nativeElement.getBoundingClientRect().width,
    );
  }
  open = false;
  active = -1;
  searching = false;
  private element = inject(ElementRef);
  display() {
    return this.labels[this.value] || this.value || '';
  }
  filtered() {
    return this.searching
      ? this.options.filter((v) =>
          (this.labels[v] || v)
            .toLocaleLowerCase()
            .includes(this.value.toLocaleLowerCase()),
        )
      : this.options;
  }
  show() {
    if (!this.disabled) {
      this.open = true;
      this.searching = false;
      this.active = -1;
    }
  }
  type(event: Event) {
    this.value = (event.target as HTMLInputElement).value;
    this.valueChange.emit(this.value);
    this.open = true;
    this.searching = true;
    this.active = -1;
  }
  choose(value: string) {
    this.value = value;
    this.valueChange.emit(value);
    this.open = false;
    this.searching = false;
  }
  blur() {
    this.open = false;
  }
  key(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.open = false;
      event.stopPropagation();
    }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      this.open = true;
      this.active = Math.max(
        0,
        Math.min(
          this.filtered().length - 1,
          this.active + (event.key === 'ArrowDown' ? 1 : -1),
        ),
      );
      setTimeout(() =>
        document
          .getElementById(this.id + '-' + this.active)
          ?.scrollIntoView({ block: 'nearest' }),
      );
    }
    if (event.key === 'Enter' && this.open) {
      event.preventDefault();
      const option = this.filtered()[this.active];
      if (option) this.choose(option);
      else this.open = false;
    }
  }
}
