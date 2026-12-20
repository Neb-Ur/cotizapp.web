import { Component, inject, signal, OnInit } from '@angular/core';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

type Counts = { views: number; whatsapp: number; calls: number };
type Stats = {
  today: string;
  days: number;
  totals: Counts;
  inventory?: { products: number; units: string };
  daily?: (Counts & { ago: number })[];
  parts?: (Counts & { id: string; name: string })[];
};
@Component({
  standalone: true,
  selector: 'seller-statistics',
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      .totals {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
        gap: 10px;
        margin: 16px 0;
      }
      .totals div {
        padding: 16px;
        border-radius: 14px;
        background: #102f40;
        color: white;
        font-size: 14px;
      }
      strong {
        display: block;
        font-size: 1.65rem;
      }
      .bars {
        display: flex;
        gap: 3px;
        overflow-x: auto;
        padding: 8px 0;
      }
      .bars button {
        display: flex;
        flex: 1 0 31px;
        padding: 4px;
        max-width: 66px;
        flex-direction: column;
        gap: 6px;
        align-items: center;
        background: #f4f7f9;
        border: 1px solid transparent;
        border-radius: 6px;
        font-size: 12px;
        cursor: pointer;
        color: var(--ink);
      }
      .bars button[aria-pressed='true'] {
        border-color: #087663;
      }
      .bar {
        display: flex;
        align-items: end;
        gap: 2px;
        height: 120px;
        width: 100%;
        border-bottom: 1px solid #879aa1;
      }
      i {
        flex: 1;
        background: #007963;
        border-radius: 3px 3px 0 0;
      }
      i + i {
        background: #475fc2;
      }
      .parts {
        overflow: auto;
      }
      table {
        width: 100%;
        font-size: 14px;
        border-collapse: collapse;
      }
      td,
      th {
        padding: 10px 5px;
        border-bottom: 1px solid var(--line);
        text-align: right;
      }
      th:first-child,
      td:first-child {
        text-align: left;
        overflow-wrap: anywhere;
      }
      .legend {
        display: flex;
        gap: 20px;
        font-size: 14px;
        color: #007963;
      }
      .legend span + span {
        color: #475fc2;
      }
    `,
  ],
  template: ` <section class="panel">
    <div class="section-heading">
      <h2>Estadísticas de piezas</h2>
      <button class="button secondary" (click)="load()" [disabled]="busy()">
        Actualizar
      </button>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (stats(); as s) {
      <p>Últimos {{ s.days }} días · Hora de Chile</p>
      @if (s.inventory; as inventory) {
        <p>
          {{ inventory.products }} productos distintos ·
          {{ inventory.units }} unidades publicadas
        </p>
        <p>
          Tasa de clics
          {{
            s.totals.views
              ? (
                  ((s.totals.whatsapp + s.totals.calls) * 100) /
                  s.totals.views
                ).toFixed(1) + ' %'
              : 'sin vistas'
          }}. Puede superar el 100 % si hay más de un clic por vista.
        </p>
      }
      <div class="totals">
        <div>
          Visitas<strong>{{ s.totals.views }}</strong>
        </div>
        <div>
          Clics en WhatsApp<strong>{{ s.totals.whatsapp }}</strong>
        </div>
        <div>
          Clics en llamar<strong>{{ s.totals.calls }}</strong>
        </div>
      </div>
      <p class="muted">
        Solo incluye actividad con permiso de analítica en las fichas de tus
        piezas. Los clics indican intención de contacto y no confirman una
        venta.
      </p>
      @if (s.daily; as daily) {
        <h3>Actividad diaria</h3>
        <div class="legend"><span>● Visitas</span><span>● Contactos</span></div>
        @if (daily[selected]; as day) {
          <p aria-live="polite">
            {{ date(day.ago) }} · {{ day.views }} visitas ·
            {{ day.whatsapp }} WhatsApp · {{ day.calls }} llamadas
          </p>
        }
        <div class="bars">
          @for (day of daily; track day.ago) {
            <button
              [attr.aria-label]="
                date(day.ago) +
                ' · ' +
                day.views +
                ' visitas · ' +
                (day.calls + day.whatsapp) +
                ' contactos'
              "
              [attr.aria-pressed]="selected === $index"
              (click)="selected = $index"
            >
              <span class="bar"
                ><i [style.height.%]="(day.views * 100) / max"></i
                ><i
                  [style.height.%]="((day.whatsapp + day.calls) * 100) / max"
                ></i
              ></span>
              {{ date(day.ago) }}
            </button>
          }
        </div>
        <h3>Piezas con actividad</h3>
        @if (s.parts?.length) {
          <div class="parts">
            <table>
              <thead>
                <tr>
                  <th>Pieza</th>
                  <th>Visitas</th>
                  <th>WhatsApp</th>
                  <th>Llamar</th>
                </tr>
              </thead>
              <tbody>
                @for (p of s.parts; track p.id) {
                  <tr>
                    <td>{{ p.name }}</td>
                    <td>{{ p.views }}</td>
                    <td>{{ p.whatsapp }}</td>
                    <td>{{ p.calls }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p>Aún no hay actividad registrada en este período.</p>
        }
      } @else {
        <p>
          Los planes Crecimiento y Profesional incluyen gráficos e información
          por pieza.
        </p>
      }
    }
  </section>`,
})
export class SellerStatistics extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  stats = signal<Stats | null>(null);
  selected = 0;
  max = 1;
  today = 0;
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async load() {
    await this.task(async () => {
      this.stats.set(null);
      const s = await this.client.request<Stats>(
        '/inventory/statistics',
        'GET',
        undefined,
        true,
      );
      this.today = Date.parse(s.today + 'T00:00:00Z');
      s.daily?.reverse();
      this.selected = 0;
      this.max = Math.max(
        1,
        ...(s.daily ?? []).map((d) => Math.max(d.views, d.whatsapp + d.calls)),
      );
      this.stats.set(s);
    });
  }
  date(ago: number) {
    const d = new Date(this.today - ago * 86400000);
    return ago === 0 ? 'Hoy' : d.getUTCDate() + '/' + (d.getUTCMonth() + 1);
  }
}
