import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
} from '@angular/core';

@Component({
  selector: 'store-seal',
  imports: [DatePipe],
  standalone: true,
  template: `
    <span class="seal-list" [class.compact]="compact">
      @if(external){
        <span class="seal external"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M13 4h7v7M20 4l-10 10M9 5H4v15h15v-5" /></svg>Tienda indexada</span>
      } @else {
      @if (founder) {
        <span class="seal founder-seal">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="5.5" />
            <path d="m8.5 12.5-2 8 5.5-3 5.5 3-2-8" />
          </svg>
          <span><span class="seal-prefix">Negocio </span><span class="seal-status">fundador</span></span>
        </span>
      }
      <span class="seal verified-seal" [class.unverified]="!verified">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          @if (verified) {
            <path
              d="M12 2 3.5 6v5c0 5 4 9 8.5 11 4.5-2 8.5-6 8.5-11V6Z M8 12l3 3 5-6"
            />
          } @else {
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v6m0 4v-.5" />
          }
        </svg>
        @if (verified) {
          <span><span class="seal-prefix">Negocio </span><span class="seal-status">verificado</span></span>
        } @else {
          <span>Sin verificar</span>
        }
      </span>
    } </span>
    @if (!external && verified && !overlay) {
      <span class="scope">Trovio no garantiza la pieza ni la compra.
        @if (date) { Revisión: {{ date | date:'dd/MM/yyyy' }}. }
        @if (criteria) { <a href="/ayuda#verificacion">Qué revisamos</a> }
      </span>
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        max-width: 100%;
        vertical-align: middle;
      }
      .seal.external {background:#e4faf2;color:#075f51;border:1px solid #c1e8dc}
      .seal-list {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        min-width: 0;
        max-width: 100%;
      }
      .seal {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        min-width: 0;
        padding: 5px 10px;
        border-radius: 7px;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.3;
        overflow-wrap: anywhere;
      }
      .seal > span { min-width: 0; }
      .seal svg { flex-shrink: 0; }
      .founder-seal {
        background: #152b3e;
        color: #fff;
      }
      .founder-seal svg { color: #ff7a00; }
      .verified-seal {
        background: #ddf6ef;
        color: #075d49;
      }
      .unverified {
        background: #fff1d6;
        color: #794209;
      }
      .scope { font-size: 13px; line-height: 1.45; color: #465d69; font-weight: 500; }
      .scope a { color: #056451; font-weight: 700; }
      @media (max-width: 760px) {
        .compact .seal {
          padding: 4px 6px;
          gap: 4px;
          font-size: 11px;
        }
        .compact .seal svg { width: 14px; height: 14px; }
        /* Preserve the full label for assistive technology in small cards. */
        .compact .seal-prefix {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
        .compact .seal-status { text-transform: capitalize; }
      }
    `,
  ],
})
export class StoreSeal {
  @Input() external=false;
  @Input() founder = false;
  @Input() overlay = false;
  @Input() compact = false;
  @Input() date?: string;
  @Input() criteria = false;
  @Input({ required: true }) verified = false;
}

@Component({
  selector: 'whatsapp-notice',
  standalone: true,
  imports: [StoreSeal],
  template: `
    <dialog #notice aria-label="Antes de ir a WhatsApp">
      <h2>Antes de ir a WhatsApp</h2>
      <strong>{{ business.name }}</strong>
      @if (business.branchName && business.branchName !== business.name) {
        · {{ business.branchName }}
      }
      <div><store-seal [verified]="business.verified" [founder]="!!business.founder" /></div>
      @if (!business.verified) {
        <p class="warning">
          Trovio no ha verificado este negocio. Te recomendamos preferir
          vendedores verificados por Trovio.
        </p>
      }
      <p>
        Vas a hablar directamente con el vendedor. Trovio es un catálogo. El
        negocio responde por su oferta, el cobro y la entrega. Trovio no recibe
        tu pago ni garantiza la operación, incluso si el negocio tiene sello.
      </p>
      <p>
        <b>Evita estafas.</b> Comprueba la identidad del vendedor y la pieza
        antes de pagar. Evita anticipos y exige comprobante.
      </p>
      <p>
        Al enviar un mensaje compartes tu número con el vendedor. Al continuar
        aceptas este aviso y conservas tus derechos legales.
        <a
          href="/terminos-condiciones"
          target="_blank"
          rel="noopener noreferrer"
          >Leer términos</a
        >
      </p>
      <div class="buttons">
        <button
          type="button"
          class="button secondary"
          autofocus
          (click)="notice.close()"
        >
          Cancelar
        </button>
        <button
          type="button"
          class="button store-whatsapp"
          (click)="accept(notice)"
        >
          Acepto e ir a WhatsApp
        </button>
      </div>
    </dialog>
  `,
  styles: [
    `
      dialog {
        position: fixed;
        inset: 0;
        margin: auto;
        width: min(470px, calc(100vw - 28px));
        max-height: 90dvh;
        overflow: auto;
        overscroll-behavior: contain;
        box-sizing: border-box;
        padding: clamp(16px, 4vw, 26px);
        border: 0;
        border-radius: 18px;
        color: #132f40;
        background: white;
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      dialog::backdrop {
        background: rgb(12 33 47 / 62%);
      }
      h2 {
        font-size: 1.35rem;
        margin: 0 0 12px;
      }
      store-seal {
        margin-top: 6px;
      }
      p {
        font-size: 0.94rem;
        margin: 12px 0;
      }
      .warning {
        color: #794209;
        background: #fff5df;
        border-radius: 10px;
        padding: 12px;
      }
      .buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 18px;
      }
      .buttons button {
        flex: auto;
        white-space: normal;
      }
    `,
  ],
})
export class WhatsappNotice {
  @Input({ required: true }) business: any;
  @Output() accepted = new EventEmitter<void>();
  private url = '';
  @ViewChild('notice') notice!: ElementRef<HTMLDialogElement>;
  open(url: string) {
    this.url = url;
    this.notice.nativeElement.showModal();
  }
  accept(dialog: HTMLDialogElement) {
    if (!dialog.open || !this.url) return;
    dialog.close();
    window.open(this.url, '_blank', 'noopener,noreferrer');
    this.url = '';
    this.accepted.emit();
  }
}
