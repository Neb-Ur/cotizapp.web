import { storeStatusLabel } from './piece-fields';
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
        <h1>Negocios y moderación</h1>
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
        <button [class.active]="tab === 'stores'" (click)="tab = 'stores'">
          Negocios ({{ d.stores.length }})</button
        ><button [class.active]="tab === 'quotes'" (click)="tab = 'quotes'">
          Solicitudes</button
        ><button [class.active]="tab === 'reports'" (click)="tab = 'reports'">
          Reportes y soporte</button
        ><button [class.active]="tab === 'outbox'" (click)="tab = 'outbox'">
          Avisos
        </button>
      </nav>
      @if (tab === 'stores') {
        @for (s of d.stores; track s.id) {
          <article class="panel">
            <span class="pill">{{ statusLabel(s.auto_status) }}</span>
            <h2>{{ s.business_name }}</h2>
            <p>
              {{ s.business_type }} · {{ s.commune }} · {{ s.public_phone }}
            </p>
            <p>
              Responsable: {{ s.auto_responsible_name || 'No informado' }} ·
              RUT: {{ s.auto_responsible_rut || 'No informado' }}
            </p>
            <p>
              Correo: {{ s.owner_email }} · Dirección:
              {{ s.auto_private.address }}
            </p>
            @if (s.auto_profile.link) {
              <a
                [href]="s.auto_profile.link"
                target="_blank"
                rel="noopener noreferrer"
                >Sitio o perfil del negocio</a
              >
            }
            @if (!s.auto_email_verified_at && !s.auto_verified_at) {
              <p class="alert">
                Pendiente de verificar correo. No está publicado.
              </p>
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
              @if (s.auto_status === 'suspendido') {
                <button
                  class="button secondary"
                  [disabled]="
                    busy() || (!s.auto_email_verified_at && !s.auto_verified_at)
                  "
                  (click)="changeStore(s, 'activo')"
                >
                  Desbloquear tienda
                </button>
                @if (!s.auto_email_verified_at && !s.auto_verified_at) {
                  <button
                    class="button secondary"
                    [disabled]="busy()"
                    (click)="changeStore(s, 'pendiente_activacion')"
                  >
                    Desbloquear y esperar correo
                  </button>
                }
              } @else {
                <button
                  class="button secondary danger"
                  [disabled]="busy()"
                  (click)="changeStore(s, 'suspendido')"
                >
                  Bloquear tienda
                </button>
              }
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
  </section>`,
})
export class AdminPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  data = signal<any>(null);
  tab = 'stores';
  statusLabel = storeStatusLabel;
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
