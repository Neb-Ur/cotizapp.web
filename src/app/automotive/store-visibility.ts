import { Component, inject, signal } from '@angular/core';
import { DecimalPipe, DatePipe } from '@angular/common';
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
  rights_status: 'pending' | 'authorized' | 'rejected';
  photos_enabled: boolean;
  domain_key: string;
  terms_url: string | null;
  reviews: {decision:string;reviewed_at:string;note:string;reviewer:string;terms_url:string|null}[] | null;
  authorization_note: string;
  reviewed_at: string | null;
  excluded_at: string | null;
  exclusion_reason: string;
}

@Component({
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink, UiIcon],
  template: ` <section class="container section narrow-wide">
    <a class="text-link" routerLink="/admin">← Administración</a>
    <h1>Visibilidad de tiendas indexadas</h1>
    <p>
      Oculta todas las fichas de una tienda en Trovio, incluidos sus enlaces
      directos. El cambio se guarda al seleccionar una opción.
    </p>
    <p class="muted">
      Al volver a mostrar la tienda, los productos agotados o despublicados
      seguirán ocultos.
    </p>
    <p class="muted">
      Las tiendas indexadas se muestran sin fotos ni descripciones externas.
      Solo una revisión favorable permite importar. La revisión es interna y no acredita autorización de la tienda. Cambiar a pendiente o restringida oculta las fichas. Para nuevas lecturas y cargas, renueva la revisión cada 24 horas. Esto no cambia la visibilidad de una tienda apta.
    </p>
    <div class="tabs">
      <button [class.active]="!excluded()" (click)="load(0,false)">
        Tiendas ({{ total - blocked }})
      </button>
      <button [class.active]="excluded()" (click)="load(0,true)">
        Exclusión permanente ({{ blocked }})
      </button>
    </div>
    <div class="toolbar">
      <strong
        >{{ total }} tiendas · {{ visible | number }} productos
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
    @if(count>20){
      <div class="toolbar">
        <button [disabled]="!!busy()||!page" (click)="load(page-1)">Anterior</button>
        Página {{page+1}} de {{ceil(count/20)}}
        <button [disabled]="!!busy()||(page+1)*20>=count" (click)="load(page+1)">Siguiente</button>
      </div>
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
          @if (s.excluded_at) {
            <span class="pill">Excluida</span>
            <p class="wide">
              Bloqueada el {{ s.excluded_at | date: 'dd/MM/yyyy' }} ·
              {{ s.exclusion_reason }}
            </p>
          } @else {
            <select
              [attr.aria-label]="'Visibilidad de ' + s.name"
              [value]="s.active ? 'visible' : 'hidden'"
              [disabled]="!!busy() || s.rights_status !== 'authorized'"
              (change)="update(s, $event)"
            >
              <option value="visible">Visible</option>
              <option value="hidden">Oculta</option>
            </select>
            <details class="wide">
              <summary>
                Revisión · {{ labels[s.rights_status] }} · Fotos
                desactivadas
              </summary>
              <fieldset [disabled]="!!busy()">
                @if (policies[s.domain_key]; as review) {
                  <p class="review">
                    {{ review.summary }}
                    <a
                      [href]="review.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      >Ver fuente ↗</a
                    >
                  </p>
                }
                <label
                  >Evaluación de {{ s.name }}
                  <select
                    #status
                    [value]="s.rights_status"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="authorized">Apta para indexar</option>
                    <option value="rejected">Restringida</option>
                  </select>
                </label>
                <label
                  >Fundamento y restricciones de uso
                  <textarea
                    #note
                    maxlength="500"
                    [value]="s.authorization_note"
                    placeholder="Fecha, alcance y referencia del documento o correo"
                  ></textarea>
                </label>
                <label>URL de las condiciones en el mismo dominio
                  <input #termsUrl type="url" [value]="s.terms_url || policies[s.domain_key]?.url || ''" placeholder="https://tienda.cl/terminos" />
                </label>
                <a [href]="s.origin+'/robots.txt'" rel="noopener noreferrer" target="_blank">Revisar robots.txt ↗</a>
                <label class="check"><input #confirmed type="checkbox"/>Revisé las condiciones, el acceso público y los límites de extracción para declarar apta esta tienda.</label>
                @if (s.reviewed_at) {
                  <p class="muted">
                    Última revisión
                    {{ s.reviewed_at | date: 'dd/MM/yyyy HH:mm' }}
                  </p>
                }
                <button
                  class="button"
                  (click)="
                    policy(s, {
                      action: 'storeRights',
                      authorization: status.value, termsUrl: termsUrl.value, reviewConfirmed: confirmed.checked,
                      photos: false,
                      note: note.value,
                    })
                  "
                >
                  Guardar revisión
                </button>
                <details class="danger">
                  <summary>Excluir permanentemente</summary>
                  <p>
                    Oculta las fichas, bloquea fotos e importaciones y excluye
                    el dominio y sus subdominios. No podrás revertirlo desde el
                    panel.
                  </p>
                  <label
                    >Motivo del retiro<input
                      #reason
                      maxlength="500"
                      (input)="(0)"
                  /></label>
                  <label
                    >Escribe {{ s.domain_key }} para confirmar<input
                      #domain
                      autocomplete="off"
                      (input)="(0)"
                  /></label>
                  <button
                    class="button"
                    [disabled]="
                      !reason.value.trim() ||
                      domain.value.trim() !== s.domain_key
                    "
                    (click)="
                      policy(s, {
                        action: 'excludeStore',
                        domain: domain.value,
                        reason: reason.value,
                      })
                    "
                  >
                    Confirmar exclusión permanente
                  </button>
                </details>
              </fieldset>
            </details>
          }
          @if (s.reviews?.length) {
            <details class="wide"><summary>Historial de revisiones</summary>
            @for (r of s.reviews; track $index) {
              <p>{{r.reviewed_at | date:'dd/MM/yyyy HH:mm'}} · {{decisionLabel(r.decision)}} · {{r.reviewer}}<br>{{r.note}}
              @if(r.terms_url){<a [href]="r.terms_url" target="_blank" rel="noopener noreferrer">Condiciones ↗</a>}</p>
            }</details>
          }
          @if (busy() === s.id || changed() === s.id) {
            <small role="status">{{
              busy() === s.id
                ? 'Guardando…'
                : saved()
                  ? 'Revisión guardada.'
                  : s.active
                    ? 'Tienda visible en el catálogo.'
                    : 'Tienda oculta. Las fichas se conservaron.'
            }}</small>
          }
        </article>
      } @empty {
        @if (!busy() && !error()) {
          <p>
            {{
              excluded()
                ? 'No hay dominios excluidos.'
                : 'Aún no hay tiendas registradas.'
            }}
          </p>
        }
      }
    </div>
  </section>`,
  styles: `
    .wide {
      grid-column: 1/-1;
      overflow-wrap: anywhere;
      min-width: 0;
    }
    summary {
      cursor: pointer;
      color: var(--tv-green);
      font-weight: 750;
      font-size: 14px;
      padding: 10px 0;
    }
    fieldset {
      padding: 14px;
      background: var(--surface);
      border-radius: 14px;
    }
    .check {
      display: flex;
      flex-direction: row;
      align-items: center;
      min-height: 44px;
    }
    .danger {
      margin-top: 18px;
      border-top: 1px solid var(--line);
    }
    .danger summary {
      color: var(--danger);
    }
    .danger button {
      background: var(--danger);
      border-color: var(--danger);
    }
    .review {
      font-size: 14px;
    }
    .review a {
      color: var(--tv-green);
      font-weight: 750;
    }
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
    .hidden-store > select:not([multiple]) {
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
  visible=0;total=0;blocked=0;count=0;page=0;ceil=Math.ceil;
  busy = signal('');
  changed = signal('');
  error = signal('');
  labels = {
    pending: 'Pendiente',
    authorized: 'Apta para indexar',
    rejected: 'Restringida',
  };
  decisionLabel(key:string){return key==='excluded'?'Excluida':this.labels[key as keyof typeof this.labels];}
  saved = signal(false);
  excluded = signal(false);
  policies: Record<string, { url: string; summary: string }> = {
    'nycmotors.cl': {
      url: 'https://nycmotors.cl/pages/terminos-y-condiciones',
      summary:
        'Exige autorización previa por escrito para usar o reproducir contenido.',
    },
    'loncorad.cl': {
      url: 'https://www.loncorad.cl/policies/terms-of-service',
      summary:
        'Prohíbe reproducir contenido total o parcialmente sin autorización.',
    },
    'autopartesruta360.cl': {
      url: 'https://autopartesruta360.cl/legal/terminos',
      summary: 'Exige autorización expresa para reproducir contenido.',
    },
    'todoautochile.cl': {
      url: 'https://todoautochile.cl/terminos-y-condiciones/',
      summary:
        'Prohíbe interferir con el sitio. No se encontró una licencia de reutilización.',
    },
    'radiadoresalternativos.cl': {
      url: 'https://www.radiadoresalternativos.cl/terminos-de-servicio/',
      summary:
        'Condiciones de venta y disponibilidad. No se encontró una licencia de reutilización.',
    },
    'sansofrenosysuspension.cl': {
      url: 'https://www.sansofrenosysuspension.cl/terminos-y-condiciones/',
      summary:
        'Política de venta y devolución. No se encontró una licencia de reutilización.',
    },
    'propartschile.cl': {
      url: 'https://propartschile.cl/servicio-cliente/',
      summary:
        'Se revisaron las políticas de atención al cliente. No se encontró una licencia de reutilización.',
    },
  };
  async policy(s: ExternalStore, fields: Record<string, string | boolean>) {
    if (this.busy()) return;
    this.busy.set(s.id);
    this.error.set('');
    this.changed.set('');
    try {
      await this.client.request(
        '/admin/external',
        'POST',
        { id: s.id, ...fields },
        true,
      );
      this.busy.set('');
      await this.load(this.page,fields['action']==='excludeStore'||this.excluded());
      this.saved.set(true);
      this.changed.set(s.id);

    } catch (e) {
      this.error.set(errorText(e));
      window.scrollTo(0, 0);
    } finally {
      this.busy.set('');
    }
  }
  ngOnInit() {
    void this.load();
  }
  async load(page=this.page,excluded=this.excluded()) {
    if (this.busy()) return;
    this.busy.set('list');
    this.changed.set('');
    this.error.set('');
    try {
      const result=await this.client.request('/admin/external','POST',{action:'storePage',page,excluded},true);
      this.stores.set(result.shops);
      this.excluded.set(excluded);
      this.page=result.page;this.total=result.total;this.blocked=result.blocked;
      this.count=result.count;this.visible=result.visible;
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set('');
    }
  }
  async update(s: ExternalStore, event: Event) {
    this.saved.set(false);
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
      this.visible+=(result.active?1:-1)*s.eligible;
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
