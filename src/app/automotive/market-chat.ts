import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MobileMarket } from './mobile-market';
import { UiIcon } from './ui-icon';

type Turn = { user: string; reply: string; filters?: Record<string, string> };
const examples: {label:string;text:string;filters:Record<string,string>}[] = [
  {
    label: 'Pastillas de freno',
    text: 'Pastillas para un Kia Rio 2018 por menos de $40.000',
    filters: { q: 'pastillas', make: 'Kia', model: 'Rio', year: '2018', maxPrice: '39999' },
  },
  {
    label: 'Foco delantero',
    text: 'Foco delantero para un Toyota Yaris',
    filters: { q: 'foco', make: 'Toyota', model: 'Yaris' },
  },
  {
    label: 'Filtro de aceite',
    text: 'Filtro de aceite para un Nissan Versa',
    filters: { q: 'filtro de aceite', make: 'Nissan', model: 'Versa' },
  },
];

@Component({
  selector: 'market-chat',
  imports: [FormsModule, RouterLink, UiIcon],
  template: `
    @if (!market.chatting()) {
      <button class="resume" aria-label="Reabrir chat de Trovio" (click)="market.open('ai')">
        <tv-icon name="spark" /> Chat
      </button>
    }
    <dialog
      #drawer
      aria-labelledby="chat-heading"
      (cancel)="$event.preventDefault(); minimize()"
      (click)="$event.target === drawer && minimize()"
    >
      <div class="layout">
        <header>
          <div class="avatar"><tv-icon name="spark" /></div>
          <div>
            <h2 id="chat-heading">Asistente Trovio</h2>
            <small>Búsqueda IA · Demostración</small>
          </div>
          <button aria-label="Minimizar chat" (click)="minimize()"><tv-icon name="close" /></button>
        </header>
        <div #log class="log" role="log" aria-label="Conversación" aria-live="polite">
          <div class="bot">¡Hola! ¿Qué repuesto necesitas?</div>
          <div class="bot">Puedes escribir el nombre o código OEM, o probar uno de estos ejemplos.</div>
          <div class="chips">
            @for (item of examples; track item.label) {
              <button (click)="send(item.text, item.filters)">{{ item.label }}</button>
            }
          </div>
          @for (t of turns(); track t) {
            <div class="user">{{ t.user }}</div>
            <div class="bot">
              {{ t.reply }}
              @if (t.filters) {
                <a routerLink="/buscar" [queryParams]="t.filters" (click)="minimize()"
                  >Buscar en el catálogo <tv-icon name="arrow"
                /></a>
              }
            </div>
          }
        </div>
        <footer>
          <div class="note">
            Demo sin IA real · Respuestas locales
            @if (turns().length) {
              <button (click)="reset()">Borrar chat</button>
            }
          </div>
          <div class="composer">
            <input
              name="message"
              [(ngModel)]="draft"
              placeholder="Escribe tu mensaje…"
              aria-label="Mensaje"
              maxlength="160"
              autocomplete="off"
              enterkeyhint="send"
              (keydown)="handleKey($event)"
            />
            <button type="button" (click)="send(draft)" aria-label="Enviar mensaje" [disabled]="!draft.trim()">
              <tv-icon name="arrow" />
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      position: fixed;
      inset: 0 0 0 auto;
      margin: 0;
      width: min(94vw, 420px);
      height: 100dvh;
      max-width: none;
      max-height: none;
      border: 0;
      padding: 0;
      overflow: hidden;
      color: #102e40;
      background: #f3f7fa;
      border-radius: 20px 0 0 20px;
      box-shadow: -12px 0 35px #09243524;
    }
    dialog::backdrop {
      background: #041c2b77;
    }
    @media (prefers-reduced-motion: no-preference) {
      dialog[open] {
        animation: arrive 0.24s ease-out;
      }
      @keyframes arrive {
        from {
          transform: translateX(100%);
        }
        to {
          transform: translateX(0);
        }
      }
    }
    .layout {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      height: 100%;
      grid-template-columns: minmax(0, 1fr);
    }
    header,
    .note,
    .resume,
    .composer,
    button,
    a,
    .chips {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    header {
      background: linear-gradient(120deg, #102e43, #105253);
      color: white;
      padding: calc(16px + env(safe-area-inset-top)) 14px 16px;
      gap: 11px;
    }
    h2 {
      color: white;
      margin: 0;
      font-size: 18px;
      letter-spacing: -0.4px;
    }
    small {
      font-size: 12px;
      color: #acf0dc;
    }
    button {
      border: none;
      background: none;
      cursor: pointer;
      padding: 0;
      color: inherit;
      font: inherit;
      justify-content: center;
    }
    .avatar,
    header button,
    .composer button {
      display: grid;
      place-items: center;
      width: 42px;
      height: 42px;
      border-radius: 14px;
      background: #50d9b5;
      color: #082f40;
      --icon-size: 23px;
    }
    header button {
      margin-left: auto;
      background: #ffffff18;
      color: white;
    }
    .log {
      padding: 20px 14px;
      overflow: auto;
      overscroll-behavior: contain;
    }
    .bot,
    .user {
      font-size: 15px;
      line-height: 1.45;
      padding: 12px 14px;
      border-radius: 16px 16px 16px 4px;
      margin-bottom: 9px;
      width: fit-content;
      max-width: 90%;
      overflow-wrap: anywhere;
      background: white;
      border: 1px solid #e4eaee;
    }
    .user {
      margin: 20px 0 10px auto;
      border: none;
      border-radius: 16px 16px 4px 16px;
      background: #c4f5e7;
    }
    a {
      color: #066854;
      font-weight: 700;
      margin-top: 12px;
      text-decoration: none;
    }
    .chips {
      flex-wrap: wrap;
    }
    .chips button {
      border: 1px solid #95d8c8;
      background: #effcf9;
      border-radius: 22px;
      padding: 10px 12px;
      font-size: 13px;
      font-weight: 650;
      color: #106451;
    }
    footer {
      background: white;
      padding: 10px 12px calc(12px + env(safe-area-inset-bottom));
      border-top: 1px solid #e0e7eb;
    }
    .note {
      font-size: 11px;
      color: #546976;
      justify-content: space-between;
      margin: 0 2px 8px;
    }
    .note button {
      font-weight: 700;
      color: #086852;
      padding: 6px 0;
    }
    .composer {
      padding: 5px;
      border-radius: 17px;
      background: #f3f7fa;
      border: 1px solid #d4e1e7;
    }
    input {
      min-width: 0;
      flex: 1;
      font-size: 16px;
      border: 0;
      background: none;
      padding: 8px;
    }
    button:disabled {
      opacity: 0.48;
    }
    .resume {
      position: fixed;
      z-index: 28;
      right: 10px;
      bottom: calc(82px + env(safe-area-inset-bottom));
      background: #0b3545;
      color: white;
      border-radius: 32px;
      padding: 12px 15px;
      box-shadow: 0 4px 14px #102f4233;
      font-size: 14px;
      font-weight: 700;
    }
    .resume tv-icon {
      color: #58e5bf;
      --icon-size: 21px;
    }
  `,
})
export class MarketChat {
  market = inject(MobileMarket);
  drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  log = viewChild<ElementRef<HTMLElement>>('log');
  turns = signal<Turn[]>([]);
  examples = examples;
  draft = '';
  constructor() {
    effect((cleanup) => {
      const el = this.drawer()?.nativeElement;
      if (!el) return;
      if (this.market.chatting()) {
        if (!el.open) el.showModal();
        // On mobile, the keyboard can shrink the visual viewport without changing dvh.
        const viewport = window.visualViewport;
        if (viewport) {
          const fit = () => {
            el.style.height = viewport.height + 'px';
            el.style.top = viewport.offsetTop + 'px';
          };
          fit();
          viewport.addEventListener('resize', fit);
          viewport.addEventListener('scroll', fit);
          cleanup(() => {
            viewport.removeEventListener('resize', fit);
            viewport.removeEventListener('scroll', fit);
          });
        }
        this.bottom();
      } else if (el.open) el.close();
    });
  }
  private bottom() {
    setTimeout(() => {
      const log = this.log()?.nativeElement;
      if (log) log.scrollTop = log.scrollHeight;
    });
  }
  handleKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.send(this.draft);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.minimize();
    }
  }
  minimize() {
    this.market.chatting.set(false);
  }
  reset() {
    this.draft = '';
    this.turns.set([]);
  }
  send(text: string, filters?: Record<string, string>) {
    const user = text.trim();
    if (!user) return;
    const greeting = /^¡?(hola|buenas|buenos días|gracias)[!. ]*$/i.test(user);
    const turn: Turn = greeting
      ? { user, reply: '¡Aquí estoy! Dime el nombre de una pieza para buscarla.' }
      : filters
        ? { user, reply: 'Preparé los filtros de este ejemplo. ¿Revisamos las coincidencias?', filters }
        : {
            user,
            reply:
              'Puedo buscar ese texto en el catálogo. Si no encuentras la pieza, prueba con el nombre o código OEM y agrega el vehículo en los filtros.',
            filters: { q: user },
          };
    this.turns.update((list) => [...list.slice(-29), turn]);
    if (!filters) this.draft = '';
    this.bottom();
  }
}
