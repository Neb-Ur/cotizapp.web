import { Component, inject, OnInit, Input, Output, EventEmitter } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { AutoClient } from './client';
import { AsyncPage } from './shared';
import { roles, methods, states } from './verification';

@Component({
  standalone: true,
  selector: 'review-panel',
  imports: [FormsModule, CommonModule],
  template: ` <section class="panel verification">
    <div class="trust-row">
      <h2>Solicitudes</h2>
      <button class="button secondary" (click)="load()" [disabled]="busy()">
        Actualizar solicitudes
      </button>
    </div>
    <div class="trust-row">
      @for (group of groups; track group.name) {
        <span class="pill">{{ group.name }} · {{ count(group.keys) }}</span>
      }
    </div>
    <div class="trust-row">
      <label
        >Negocio, código, RUT, teléfono, región o comuna<input
          type="search"
          [(ngModel)]="search" (keydown.enter)="load(0)"
      /></label>
      <label
        >Método<select [(ngModel)]="method">
          <option value="">Todos</option>
          @for (m of methods | keyvalue; track m.key) {
            <option [value]="m.key">{{ m.value }}</option>
          }
        </select></label
      >
      <label
        >Estado<select [(ngModel)]="state">
          <option value="">Todos</option>
          @for (m of states | keyvalue; track m.key) {
            @if (m.key !== 'corregir') {
              <option [value]="m.key">{{ m.value }}</option>
            }
          }
        </select></label
      >
      <label>Fecha de solicitud<input type="date" [(ngModel)]="day" /></label>
      <button class="button" [disabled]="busy()" (click)="load(0)">Buscar</button>
    </div>
    @if (error()) {
      <p role="alert" class="alert error">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    @if (selected; as r) {
      @let i = r.identity;
      <button class="text-link" (click)="selected = null">
        ← Todas las solicitudes
      </button>
      <h3>{{ i.name }} · {{ states[r.status] }}</h3>
      <p>
        {{ r.code }} · {{ methods[r.method] }} ·
        {{ r.createdAt | date: 'dd/MM/yyyy HH:mm' }} · {{ r.storeStatus }}
      </p>
      <p>
        {{ i.responsibleName }} · {{ i.responsibleRut }} · {{ r.email }} ·
        {{ i.phone }} {{ i.whatsapp ? '(WhatsApp)' : '' }}
      </p>
      <p>
        {{ i.type }} · {{ i.address }}, {{ i.city }}, {{ i.commune }},
        {{ i.region }}
      </p>
      @if (i.location; as gps) {
        <a
          target="_blank"
          rel="noopener noreferrer"
          [href]="
            'https://maps.google.com/?q=' + gps.latitude + ',' + gps.longitude
          "
          >Google Maps · {{ gps.latitude }}, {{ gps.longitude }}</a
        >
      }
      <p>
        {{ r.profile.description }} {{ r.profile.hours }} {{ r.profile.link }}
        {{ r.profile.social }}
      </p>
      <div class="trust-gallery">
        @for (photo of photos; track photo.id) {
          <figure>
            <button (click)="zoom = photo.preview">
              <img
                [src]="'data:image/webp;base64,' + photo.preview"
                [alt]="roles[photo.kind]"
              />
            </button>
            <figcaption>{{ roles[photo.kind] }}</figcaption>
          </figure>
        }
      </div>
      @if (zoom) {
        <button (click)="zoom = ''" aria-label="Cerrar imagen">
          <img
            style="max-width:100%"
            [src]="'data:image/webp;base64,' + zoom"
            alt="Foto ampliada"
          />
        </button>
      }
      @if (
        !r.superseded &&
        r.storeStatus !== 'suspendido' &&
        ['esperando', 'avisado', 'expirado', 'revision'].includes(r.status)
      ) {
        <label
          >Observaciones privadas<textarea
            maxlength="1200"
            [(ngModel)]="notes"
          ></textarea>
        </label>
        @if (r.status !== 'revision') {
          <label
            >Código observado<input [(ngModel)]="code" placeholder="TRV-000000"
          /></label>
          <label
            >Recepción efectiva de la evidencia<input
              type="datetime-local"
              step="1"
              [(ngModel)]="received"
          /></label>
          <label class="check"
            ><input type="checkbox" [(ngModel)]="sender" />Comprobé el número
            remitente o aclaré la diferencia con el negocio.</label
          >
          <button
            class="button"
            [disabled]="busy() || !sender || !received || !code"
            (click)="decide('revision')"
          >
            Confirmar recepción
          </button>
        } @else {
          <h3>{{ completed() }} de 7 comprobaciones</h3>
          <p>Al aprobar, el negocio y sus productos publicados recibirán el sello «Verificado por Trovio» y prioridad en las recomendaciones. Rechazar la verificación mantiene el negocio sin sello. Para detener sus publicaciones debes suspenderlo.</p>
          @for (item of labels; track item) {
            <label class="check"
              ><input type="checkbox" [(ngModel)]="checks[$index]" />{{
                item
              }}</label
            >
          }
          <label
            >Motivo del rechazo (visible para el negocio)<textarea
              maxlength="600"
              [(ngModel)]="reason"
            ></textarea>
          </label>
          <div class="trust-row">
            <button
              class="button"
              [disabled]="busy() || completed() !== 7"
              (click)="decide('verificado')"
            >
              Aprobar negocio
            </button>
            <button
              class="button secondary"
              [disabled]="busy() || !reason.trim()"
              (click)="decide('rechazado')"
            >
              Rechazar verificación
            </button>
          </div>
        }
      }
      <h3>Historial de solicitudes</h3>
      @if(historyTotal>20){<div class="trust-row">
        <button [disabled]="busy()||!historyPage" (click)="loadHistory(historyPage-1)">Anterior</button>
        Página {{historyPage+1}} de {{ceil(historyTotal/20)}}
        <button [disabled]="busy()||(historyPage+1)*20>=historyTotal" (click)="loadHistory(historyPage+1)">Siguiente</button>
      </div>}
      @for (item of history; track item.id) {
        @if (item.storeId === r.storeId) {
          <p>
            {{ item.createdAt | date: 'short' }} · {{ item.code }} ·
            {{ states[item.status] }} · {{ item.receiver }}
            {{ item.receivedAt | date: 'short' }} · {{ item.reviewer }}
            {{ item.reviewedAt | date: 'short' }} {{ item.notes }}
            {{ item.reason }}
          </p>
        }
      }
      <p>
        Restringe el acceso al teléfono al personal autorizado. Elimina los
        videos de WhatsApp y sus copias bajo control de Trovio en 30 días desde
        el cierre.
      </p>
    } @else {
      @if(total>20){<div class="trust-row">
        <button [disabled]="busy()||!page" (click)="load(page-1)">Anterior</button>
        Página {{page+1}} de {{ceil(total/20)}}
        <button [disabled]="busy()||(page+1)*20>=total" (click)="load(page+1)">Siguiente</button>
      </div>}
      @for (r of items; track r.id) {
        <button type="button" class="review-row" (click)="open(r)">
          <b>{{ r.identity.name }} · {{ r.identity.commune }}</b
          ><span>{{ methods[r.method] }} · {{ r.code }}</span
          ><span
            >{{ states[r.status] }}
            @if (
              r.submittedAt &&
              !r.receivedAt &&
              !r.superseded &&
              ['avisado', 'expirado'].includes(r.status)
            ) {
              · Envío informado el {{ r.submittedAt | date: 'dd/MM HH:mm' }}
            }
            @if (r.superseded) {
              · Código reemplazado
            }
            @if (r.status === 'verificado' && !r.currentApproval) {
              · Histórico
            }
            ·
            {{ r.createdAt | date: 'dd/MM/yyyy' }}</span
          >
        </button>
      } @empty {
        <p>No hay solicitudes para estos filtros.</p>
      }
    }
  </section>`,
  styles: [
    `
      .review-row {
        display: flex;
        width: 100%;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        background: white;
        color: var(--ink);
        text-align: left;
        border: 0;
        border-bottom: 1px solid var(--line);
        padding: 16px 0;
      }
      .review-row:hover {
        color: #087762;
      }
      section {
        overflow-wrap: anywhere;
      }
      button {
        max-width: 100%;
      }
    `,
  ],
})
export class ReviewPanel extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  items: any[] = [];
  selected: any;
  photos: any[] = [];
  roles = roles;
  states = states;
  methods = methods;
  method = '';
  state = '';
  @Input() search = '';
  @Output() updated = new EventEmitter<void>();
  day = '';
  notes = '';
  code = '';
  sender = false;
  reason = '';
  received = '';
  zoom = '';
  checks: boolean[] = [];
  groups = [
    { name: 'Pendientes', keys: ['avisado', 'esperando'] },
    { name: 'En revisión', keys: ['revision'] },
    { name: 'Verificados', keys: ['verificado'] },
    { name: 'Rechazados', keys: ['rechazado'] },
  ];
  labels = [
    'Correo confirmado',
    'Código correcto',
    'Contacto comercial comprobado',
    'Establecimiento físico comprobado',
    'Ubicación coherente',
    'Fachada e interior comprobados',
    'Relación del responsable comprobada',
  ];
  ngOnInit() {
    if (typeof window !== 'undefined') this.load();
  }
  count(keys: string[]) {
    return keys.reduce((sum,k)=>sum+(this.counts[k]||0),0);
  }
  completed() {
    return this.checks.filter(Boolean).length;
  }
  counts:Record<string,number>={};
  page=0;total=0;ceil=Math.ceil;
  history:any[]=[];historyTotal=0;historyPage=0;
  async readHistory(store:string,page:number){
    const data=await this.client.request('/admin/verifications?'+new URLSearchParams({store,page:String(page)}),'GET',undefined,true);
    if(this.selected?.storeId===store){
      this.history=data.items;this.historyTotal=data.total;this.historyPage=page;
    }
  }
  loadHistory(page:number){void this.task(()=>this.readHistory(this.selected.storeId,page));}
  open(r: any) {
    this.history=[];this.historyTotal=0;
    this.selected = r;
    this.photos = [];
    this.zoom = '';
    this.code = this.reason = this.received = '';
    this.sender = false;
    this.notes = r.notes || '';
    this.checks = Array(7).fill(false);
    void this.task(async () => {
      await this.readHistory(r.storeId,0);
      const photos = await this.client.request<any[]>(
        '/admin/profile-images/' + r.storeId,
        'GET',
        undefined,
        true,
      );
      if (this.selected === r) this.photos = photos;
    });
  }
  async read(page=this.page) {
    const params=new URLSearchParams({method:this.method,state:this.state,day:this.day,search:this.search,page:String(page)});
    const data=await this.client.request('/admin/verifications?'+params,'GET',undefined,true);
    this.items=data.items;this.counts=data.counts;this.total=data.total;this.page=page;
  }
  load(page=this.page) {
    this.selected = null;
    void this.task(() => this.read(page));
  }
  decide(action: 'revision' | 'verificado' | 'rechazado') {
    void this.task(async () => {
      await this.client.request(
        '/admin/verifications',
        'POST',
        {
          id: this.selected.id,
          action,
          notes: this.notes,
          reason: action === 'rechazado' ? this.reason : '',
          checks: this.checks,
          senderChecked: this.sender,
          code: this.code,
          receivedAt: this.received
            ? new Date(this.received).toISOString()
            : null,
        },
        true,
      );
      this.selected = null;
      this.updated.emit();
      await this.read();
      this.notice.set('Solicitud actualizada · ' + states[action]);
    });
  }
}
