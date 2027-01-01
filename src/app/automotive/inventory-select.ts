import { UiIcon } from './ui-icon';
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
  imports: [UiIcon, OverlayModule],
  template: `<div
    class="inventory-select"
    cdkOverlayOrigin
    #origin="cdkOverlayOrigin"
  >
    <input #field
      [id]="id"
      [attr.name]="inputName"
      [attr.maxlength]="maxLength"
      [attr.enterkeyhint]="searchField ? 'search' : null"
      role="combobox"
      [attr.aria-label]="label"
      aria-autocomplete="list"
      [attr.aria-expanded]="open"
      [attr.aria-controls]="open ? id + '-list' : null"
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
    <tv-icon class="select-chevron" name="down" />
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open"
      [cdkConnectedOverlayWidth]="width()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="open = false"
    >
      <div class="inventory-options">
        @if (inputName === 'q' && value && value.trim()) {
          <button type="button" class="exact-search" tabindex="-1"
            (pointerdown)="$event.preventDefault()"
            (click)="blur(); field.form?.requestSubmit()">
            Buscar «{{ value.trim() }}»
          </button>
        }
      <div
        [id]="id + '-list'"
        role="listbox"
        [attr.aria-label]="label"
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
            {{ labelFor(option) }}
          </button>
        } @empty {
          <p>
            {{
              searchField ? 'Sin sugerencias. Puedes buscar lo que escribiste.' : allowCustom ? 'Puedes escribir una opción nueva.' : 'Sin opciones'
            }}
          </p>
        }
      </div>
      </div>
    </ng-template>
  </div>`,
})
export class InventorySelect {
  @Input() label = '';
  @Input() inputName: string | null = null;
  @Input() maxLength: number | null = null;
  @Input() searchField = false;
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
    {
      originX: 'start' as const,
      originY: 'top' as const,
      overlayX: 'start' as const,
      overlayY: 'bottom' as const,
      offsetY: -4,
    },
  ];
  width() {
    if (this.searchField) return this.element.nativeElement.getBoundingClientRect().width;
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
    return this.labelFor(this.value || '');
  }
  labelFor(value: string) {
    return Object.hasOwn(this.labels, value) ? this.labels[value] : value;
  }
  filtered() {
    const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const query = this.searching ? normalize(this.value || '') : '';
    return query ? this.options.filter(v => normalize(this.labelFor(v)).includes(query)) : this.options;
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
    this.active = -1;
    this.value = value;
    this.valueChange.emit(value);
    this.open = false;
    this.searching = false;
  }
  blur() {
    this.open = false;
    this.active = -1;
  }
  key(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Escape' && this.open) {
      this.active = -1;
      this.open = false;
      event.stopPropagation();
    }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!this.open) this.show();
      if (!this.filtered().length) return;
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
      const option = this.filtered()[this.active];
      if (option || !this.searchField) event.preventDefault();
      if (option) this.choose(option);
      else this.open = false;
    }
  }
}
