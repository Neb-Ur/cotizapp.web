import { A11yModule } from '@angular/cdk/a11y';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, A11yModule],
  template: `<section class="container section">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Administración de Trovio</span>
        <h1>Incorporación y operación</h1>
      </div>
      <button class="button secondary" [disabled]="busy()" (click)="load()">
        Actualizar
      </button>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert success" role="status">{{ notice() }}</p>
    }
    @if (data(); as d) {
      <nav class="tabs">
        <button
          [class.active]="tab === 'applications'"
          (click)="tab = 'applications'"
        >
          Incorporaciones ({{ d.applications.length }})</button
        ><button [class.active]="tab === 'stores'" (click)="tab = 'stores'">
          Negocios ({{ d.stores.length }})</button
        ><button [class.active]="tab === 'quotes'" (click)="tab = 'quotes'">
          Solicitudes</button
        ><button [class.active]="tab === 'reports'" (click)="tab = 'reports'">
          Reportes y soporte</button
        ><button [class.active]="tab === 'outbox'" (click)="tab = 'outbox'">
          Avisos
        </button>
      </nav>
      @if (tab === 'applications') {
        @for (application of d.applications; track application.id) {
          <article class="panel">
            <div class="section-heading">
              <div>
                <span class="pill">{{ application.state }}</span>
                <h2>{{ application.data.name }}</h2>
                <p>
                  {{ application.data.type }} · {{ application.data.commune }}
                </p>
                <p>
                  {{ application.data.contactName }} · {{ application.email }} ·
                  {{ application.data.phone }}
                </p>
                <p>{{ application.data.link }} {{ application.data.brands }}</p>
                <p class="muted">
                  {{ application.created_at | date: 'dd/MM/yyyy HH:mm' }}
                </p>
              </div>
              <button class="button secondary" (click)="open(application)">
                Revisar solicitud
              </button>
            </div>
            <p>{{ application.notes }}</p>
            @if (application.invitationUrl) {
              <label
                >Invitación para el responsable verificado<input
                  readonly
                  [value]="application.invitationUrl" /></label
              ><button
                class="button secondary"
                (click)="copyInvitation(application.invitationUrl)"
              >
                Copiar invitación</button
              ><small
                >Compártela solo con el contacto aprobado. Vence a los siete
                días.</small
              >
            }
          </article>
        } @empty {
          <p class="empty">No hay solicitudes de incorporación.</p>
        }
      }
      @if (tab === 'stores') {
        @for (s of d.stores; track s.id) {
          <article class="panel">
            <span class="pill">{{ s.auto_status }}</span>
            <h2>{{ s.business_name }}</h2>
            <p>
              {{ s.business_type }} · {{ s.commune }} · {{ s.public_phone }}
            </p>
            @if (!s.auto_verified_at) {
              <p class="alert">
                Debe completar verificación y condiciones automotrices.
              </p>
              <button class="button secondary" (click)="verifyExisting(s)">
                Preparar verificación del negocio existente
              </button>
            }
            @if (s.auto_private.pendingPhone) {
              <p class="alert">
                Solicitó cambiar el número a {{ s.auto_private.pendingPhone }}
              </p>
              <button
                class="button secondary"
                (click)="changeStore(s, s.auto_status, true)"
              >
                Confirmé el nuevo teléfono
              </button>
            }
            <div class="actions">
              <button
                class="button secondary"
                (click)="changeStore(s, 'activo')"
              >
                Activar</button
              ><button
                class="button secondary"
                (click)="changeStore(s, 'pausado')"
              >
                Pausar</button
              ><button
                class="button secondary danger"
                (click)="changeStore(s, 'suspendido')"
              >
                Suspender</button
              ><a routerLink="/contacto">Ayuda y cambio de responsable</a>
            </div>
          </article>
        } @empty {
          <p class="empty">Todavía no hay negocios incorporados.</p>
        }
      }
      @if (tab === 'quotes') {
        <p>
          Se destacan consultas abiertas sin respuesta después de veinticuatro
          horas. El acceso de soporte a una solicitud queda registrado.
        </p>
        @for (q of d.quotes; track q.id) {
          <article
            class="panel request-row"
            [class.warning-border]="overdue(q)"
          >
            <div>
              <span class="pill"
                >{{ q.state }} · {{ q.responses }} respuestas</span
              >
              <h3>
                {{ q.vehicle.make }} {{ q.vehicle.model }}
                {{ q.vehicle.year || '' }}
              </h3>
              <p>{{ q.created_at | date: 'dd/MM/yyyy HH:mm' }}</p>
              @if (overdue(q)) {
                <strong>Sin respuestas después de 24 horas</strong>
              }
            </div>
            <a [routerLink]="['/admin/solicitudes', q.id]">Ver en soporte →</a>
          </article>
        }
      }
      @if (tab === 'reports') {
        @for (report of d.reports; track report.id) {
          <article class="panel">
            <span class="pill">{{ report.state }}</span>
            <h3>{{ report.data.resource || 'Soporte' }}</h3>
            <p>{{ report.data.message }}</p>
            <p>
              {{ report.data.email }} ·
              {{ report.created_at | date: 'dd/MM/yyyy HH:mm' }}
            </p>
            @if (report.state !== 'resuelto') {
              <button class="button secondary" (click)="resolve(report.id)">
                Marcar resuelto
              </button>
            }
          </article>
        } @empty {
          <p class="empty">Sin reportes pendientes.</p>
        }
      }
      @if (tab === 'outbox') {
        <section class="panel">
          <h2>Entrega de avisos</h2>
          <p>
            Las solicitudes se conservan aunque el proveedor de correo falle.
            Los reintentos no duplican la operación.
          </p>
          <p>
            Proveedor configurado:
            {{
              client.config()?.mail.configured
                ? 'Sí'
                : 'TODO: correos transaccionales diferidos por el propietario'
            }}
          </p>
          <button
            class="button secondary"
            [disabled]="busy() || !client.config()?.mail.configured"
            (click)="retry()"
          >
            Reintentar avisos fallidos
          </button>
        </section>
        @for (n of d.outbox; track n.id) {
          <article class="inventory-row">
            <strong>{{ n.state }}</strong><span>{{ n.event_key }}</span
            ><span>{{ n.attempts }} intentos · {{ n.last_error }}</span>
          </article>
        }
      }
    }
    @if (review; as r) {
      <div class="editor-overlay">
        <section
          class="editor-dialog"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-title"
        >
          <div class="section-heading">
            <h2 id="review-title">Revisar {{ r.data.name }}</h2>
            <button class="text-link" (click)="review = null">Cerrar</button>
          </div>
          @if (error()) {
            <p class="alert error" role="alert">{{ error() }}</p>
          }
          <p>
            Comprueba la existencia del negocio, su ubicación, contacto
            comercial y representación.
          </p>
          <form (ngSubmit)="saveReview()">
            <fieldset [disabled]="busy()">
              <label
                >Estado<select name="state" [(ngModel)]="reviewForm.state">
                  <option value="en_revision">En revisión</option>
                  <option value="informacion_pendiente">
                    Solicitar información
                  </option>
                  <option value="aprobada">Aprobar e invitar</option>
                  <option value="rechazada">Rechazar</option>
                </select></label
              ><label
                >Identificación comercial o RUT <small>Privado</small
                ><input
                  name="taxId"
                  maxlength="30"
                  [(ngModel)]="reviewForm.taxId" /></label
              ><label
                >Evidencia mínima de verificación <small>Privada</small
                ><textarea
                  name="evidence"
                  maxlength="1200"
                  [(ngModel)]="reviewForm.evidence"
                  placeholder="Canal comercial comprobado, dirección revisada y representación"
                ></textarea></label
              ><label
                >Mensaje para el solicitante<textarea
                  name="notes"
                  maxlength="1200"
                  [(ngModel)]="reviewForm.notes"
                ></textarea>
              </label>
              @if (r.state === 'aprobada') {
                <label class="check"
                  ><input
                    name="reinvite"
                    type="checkbox"
                    [(ngModel)]="reviewForm.reinvite"
                  />Reemitir invitación y revocar la anterior</label
                >
              }
              <button class="button full">Guardar revisión</button>
            </fieldset>
          </form>
        </section>
      </div>
    }
  </section>`,
})
export class AdminPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  data = signal<any>(null);
  tab = 'applications';
  review: any = null;
  reviewForm: any = {};
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async refresh() {
    await this.client.loadConfig();
    this.data.set(await this.client.request('/admin', 'GET', undefined, true));
  }
  async load() {
    await this.task(() => this.refresh());
  }
  open(application: any) {
    this.error.set('');
    this.review = application;
    this.reviewForm = {
      state:
        application.state === 'recibida' ? 'en_revision' : application.state,
      taxId: application.tax_id || '',
      evidence: application.evidence || '',
      notes: application.notes || '',
      reinvite: false,
    };
  }
  async saveReview() {
    await this.task(async () => {
      await this.client.request(
        '/admin/applications/' + this.review.id,
        'PUT',
        this.reviewForm,
        true,
      );
      this.review = null;
      await this.refresh();
      this.notice.set(
        'Revisión guardada. Puedes copiar la invitación y compartirla con el responsable verificado.',
      );
    });
  }
  async copyInvitation(url: string) {
    await this.task(async () => {
      await navigator.clipboard.writeText(url);
      this.notice.set(
        'Invitación copiada. Compártela solo con el contacto aprobado.',
      );
    });
  }
  async changeStore(s: any, state: string, approvePhone = false) {
    const reason = prompt(
      approvePhone
        ? 'Describe cómo verificaste el nuevo teléfono:'
        : 'Motivo del cambio de estado:',
    );
    if (!reason) return;
    await this.task(async () => {
      await this.client.request(
        '/admin/stores/' + s.id,
        'PUT',
        { state, reason, approvePhone },
        true,
      );
      await this.refresh();
      this.notice.set('Negocio actualizado y acción registrada.');
    });
  }
  async verifyExisting(s: any) {
    await this.task(async () => {
      await this.client.request(
        '/admin/stores/' + s.id + '/verification',
        'POST',
        {},
        true,
      );
      await this.refresh();
      this.tab = 'applications';
      this.notice.set(
        'Solicitud preparada. Registra la verificación y emite la invitación para su responsable actual.',
      );
    });
  }
  async resolve(id: string) {
    await this.task(async () => {
      await this.client.request('/admin/reports/' + id, 'PATCH', {}, true);
      await this.refresh();
    });
  }
  overdue(q: any) {
    return (
      q.state === 'abierta' &&
      q.responses === 0 &&
      Date.now() - new Date(q.created_at).getTime() > 86400000
    );
  }
  async retry() {
    await this.task(async () => {
      const result = await this.client.request(
        '/admin/outbox/retry',
        'POST',
        {},
        true,
      );
      await this.refresh();
      this.notice.set(
        `${result.sent} avisos entregados; ${result.failed} pendientes de reintento.`,
      );
    });
  }
}
