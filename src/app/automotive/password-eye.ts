import { Component, Input } from '@angular/core';
@Component({
  standalone: true,
  selector: 'password-eye',
  template: ` <button
    type="button"
    (click)="toggle()"
    [attr.aria-label]="shown ? 'Ocultar contraseña' : 'Mostrar contraseña'"
    [attr.aria-pressed]="shown"
  >
    <svg
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M2 12Q12-3 22 12Q12 27 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      @if (shown) {
        <path d="M3 3l18 18" />
      }
    </svg>
  </button>`,
  styles: [
    `
      :host {
        position: absolute;
        bottom: 0;
        height: var(--password-height);
        display: grid;
        align-items: center;
        right: 4px;
      }
      button {
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        color: #086956;
        background: none;
        border: none;
        border-radius: 8px;
      }
    `,
  ],
})
export class PasswordEye {
  @Input({ required: true }) field!: HTMLInputElement;
  shown = false;
  toggle() {
    this.shown = !this.shown;
    this.field.type = this.shown ? 'text' : 'password';
  }
}
