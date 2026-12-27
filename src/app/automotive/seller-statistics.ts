import { Component, inject, signal, OnInit } from '@angular/core';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

type Counts = {
  appearances: number;
  positions: number;
  sponsored: number;
  views: number;
  whatsapp: number;
  calls: number;
};
type Stats = {
  today: string;
  days: number;
  totals: Counts;
  inventory?: { products: number; units: string };
  daily?: (Counts & { ago: number })[];
  parts?: (Counts & { id: string; name: string })[];
};
import { UpcomingAction } from './seller-plans';
@Component({
  standalone: true,
  selector: 'seller-statistics',
  imports: [UpcomingAction],
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        scroll-margin-top: 96px;
        container-type: inline-size;
      }
      .panel {
        padding: clamp(14px, 4cqw, 32px);
      }
      header,
      .week,
      .legend {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      h2 {
        margin: 0;
        font-size: clamp(17px, 5cqw, 25px);
        letter-spacing: -0.025em;
      }
      h3 {
        margin: 0;
        font-size: 17px;
      }
      header p,
      .muted {
        margin: 5px 0 0;
        font-size: 13px;
        line-height: 1.5;
        color: #536978;
      }
      button {
        cursor: pointer;
      }
      .refresh,
      .week button {
        display: inline-flex;
        gap: 8px;
        align-items: center;
        justify-content: center;
        background: white;
        border: 1px solid var(--line);
        border-radius: 12px;
        color: #096b5b;
        min-height: 44px;
        min-width: 44px;
        font-weight: 700;
      }
      .refresh {
        padding: 0 14px;
      }
      button:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .totals {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: clamp(5px, 2cqw, 16px);
        margin: 14px 0;
      }
      .totals div {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        padding: clamp(7px, 2.4cqw, 22px);
        border-radius: 13px;
        background: #edf6fa;
        color: #184966;
        font-size: clamp(11px, 3.6cqw, 15px);
        font-weight: 650;
      }
      .totals div:nth-child(2) {
        background: #e5f7f1;
        color: #006452;
      }
      .totals div:last-child {
        grid-column: 1 / -1;
      }
      .totals svg {
        width: 21px;
        height: 21px;
        margin: 0 0 6px;
      }
      strong {
        font-size: clamp(21px, 6cqw, 32px);
        font-variant-numeric: tabular-nums;
        line-height: 1.25;
        max-width: 100%;
        overflow-wrap: anywhere;
      }
      .empty {
        text-align: center;
        background: #f6f9fb;
        border-radius: 14px;
        padding: 15px 12px;
      }
      .empty svg {
        color: #087562;
        margin-bottom: 10px;
      }
      .legend {
        flex-wrap: wrap;
        margin-bottom: 16px;
      }
      .legend div {
        display: flex;
        gap: 16px;
        font-size: 13px;
      }
      .legend span {
        color: #007963;
      }
      .legend span + span {
        color: #475fc2;
      }
      .week {
        font-weight: 700;
        font-size: 14px;
      }
      .week button {
        font-size: 23px;
      }
      .bars {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 3px;
        margin: 12px 0;
      }
      .bars button {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 6px 0;
        min-width: 0;
        background: transparent;
        border: 1px solid transparent;
        color: var(--ink);
        border-radius: 8px;
        font-size: 12px;
        white-space: nowrap;
      }
      .bars button[aria-pressed='true'] {
        border-color: #087663;
        background: #ecfaf6;
        font-weight: 700;
      }
      .bar {
        display: flex;
        align-items: end;
        justify-content: center;
        gap: 3px;
        height: 125px;
        width: 100%;
        border-bottom: 1px solid #bdcdd4;
        background: repeating-linear-gradient(
          to bottom,
          #dce6ec 0 1px,
          transparent 1px 25%
        );
      }
      i {
        width: 24%;
        max-width: 23px;
        background: #007963;
        border-radius: 4px 4px 0 0;
      }
      i + i {
        background: #475fc2;
      }
      .reading {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 14px;
        background: #f4f7fa;
        font-size: 13px;
        padding: 12px;
        border-radius: 10px;
        margin-bottom: 26px;
      }
      table {
        width: 100%;
        font-size: 14px;
        border-collapse: collapse;
        margin: 10px 0 20px;
      }
      td,
      th {
        padding: 12px 6px;
        border-bottom: 1px solid var(--line);
        text-align: right;
      }
      th:first-child,
      td:first-child {
        text-align: left;
        overflow-wrap: anywhere;
      }
      .metric-help summary {
        color: #086b59;
        font-size: 13px;
        cursor: pointer;
        padding: 10px 0;
      }
      .metric-help {
        border-top: 1px solid var(--line);
        padding: 0;
        margin: 10px 0 0;
      }
      @container (max-width:520px) {
        .refresh {
          padding: 0;
        }
        .refresh span,
        thead {
          display: none;
        }
        table,
        tbody {
          display: block;
        }
        tr {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          border-bottom: 1px solid var(--line);
          padding: 10px 0;
        }
        td {
          display: block;
          text-align: left;
          border: none;
          padding: 3px 0;
        }
        td:first-child {
          grid-column: 1/-1;
          font-weight: 700;
        }
        td[data-label]::before {
          content: attr(data-label);
          display: block;
          font-size: 12px;
          color: #536978;
        }
      }
    `,
  ],
  template: ` <section class="panel">
    <header>
      <div>
        <h2>Estadísticas de piezas</h2>
        @if (stats(); as s) {
          <p>Últimos {{ s.days }} días · Hora de Chile</p>
        }
      </div>
      <button
        class="refresh"
        aria-label="Actualizar estadísticas"
        (click)="load()"
        [disabled]="busy()"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path
            d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1"
          />
        </svg>
        <span>Actualizar</span>
      </button>
    </header>
    @if (busy()) {
      <p role="status">Actualizando estadísticas…</p>
    }
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (stats(); as s) {
      @if (s.inventory; as inventory) {
        <p>
          {{ inventory.products }} productos distintos ·
          {{ inventory.units }} unidades publicadas
        </p>
        <p>
          Tasa de clics en WhatsApp
          {{
            s.totals.views
              ? ((s.totals.whatsapp * 100) / s.totals.views).toFixed(1) + ' %'
              : 'sin vistas'
          }}. Puede superar el 100 % si hay más de un clic por vista.
        </p>
      }
      <div class="totals">
        <div>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          >
            <path
              d="M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"
            /></svg
          >Visitas<strong>{{ s.totals.views }}</strong>
        </div>
        <div>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
          >
            <path d="M3 21l1-5a9 9 0 1 1 4 4ZM8 10h8M8 14h5" /></svg
          >WhatsApp<strong>{{ s.totals.whatsapp }}</strong>
        </div>
        <div>
          Apariciones en búsquedas<strong>{{
            s.totals.appearances || 0
          }}</strong>
        </div>
        <div>
          Posición promedio<strong>{{ average(s.totals) }}</strong>
        </div>
        <div>
          Apariciones patrocinadas<strong>{{ s.totals.sponsored || 0 }}</strong>
        </div>
      </div>
      @if (!s.totals.views && !s.totals.whatsapp && !s.totals.appearances) {
        <div class="empty">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M3 3v18h18M8 16v-4M13 16V6M18 16V9" />
          </svg>
          <h3>Sin actividad en este período</h3>
          <p class="muted">
            Aquí verás las visitas y los clics en WhatsApp que reciban tus
            piezas.
          </p>
        </div>
      } @else if (s.daily; as daily) {
        <div class="legend">
          <h3>Actividad diaria</h3>
          <div><span>● Visitas</span><span>● WhatsApp</span></div>
        </div>
        @let week = daily.slice(offset, offset + 7).reverse();
        @if (week.length) {
          <div class="week">
            <button
              aria-label="Días anteriores"
              [disabled]="offset + 7 >= daily.length"
              (click)="show(offset + 7)"
            >
              ‹
            </button>
            <span
              >{{ date(week[0].ago) }} –
              {{ date(week[week.length - 1].ago) }}</span
            >
            <button
              aria-label="Días posteriores"
              [disabled]="!offset"
              (click)="show(offset - 7)"
            >
              ›
            </button>
          </div>
          <div class="bars">
            @for (day of week; track day.ago) {
              <button
                [attr.aria-label]="
                  date(day.ago) +
                  ' · ' +
                  day.views +
                  ' visitas · ' +
                  day.whatsapp +
                  ' clics en WhatsApp'
                "
                [attr.aria-pressed]="selected === day.ago"
                (click)="selected = day.ago"
              >
                <span class="bar"
                  ><i [style.height.%]="(day.views * 100) / max"></i
                  ><i [style.height.%]="(day.whatsapp * 100) / max"></i
                ></span>
                {{ day.ago ? date(day.ago).split('/')[0] : 'Hoy' }}
              </button>
            }
          </div>
          @if (daily[selected]; as day) {
            <div class="reading" aria-live="polite">
              <b>{{ date(day.ago) }}</b><span>{{ day.views }} visitas</span
              ><span>{{ day.whatsapp }} WhatsApp</span>
            </div>
          }
        }
        <h3>Piezas con actividad</h3>
        @if (s.parts?.length) {
          <div class="parts">
            <table>
              <thead>
                <tr>
                  <th>Pieza</th>
                  <th>Apariciones</th>
                  <th>Posición media</th>
                  <th>Patrocinadas</th>
                  <th>Visitas</th>
                  <th>WhatsApp</th>
                </tr>
              </thead>
              <tbody>
                @for (p of s.parts; track p.id) {
                  <tr>
                    <td>{{ p.name }}</td>
                    <td data-label="Apariciones">{{ p.appearances || 0 }}</td>
                    <td data-label="Posición media">{{ average(p) }}</td>
                    <td data-label="Patrocinadas">{{ p.sponsored || 0 }}</td>
                    <td data-label="Visitas">{{ p.views }}</td>
                    <td data-label="WhatsApp">{{ p.whatsapp }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p>Aún no hay actividad registrada en este período.</p>
        }
      } @else {
        <upcoming-action label="Gráficos y estadísticas por pieza" />
      }
      <details class="metric-help">
        <summary>Cómo se miden las apariciones, visitas y clics</summary>
        <p class="muted">
          Solo se incluye actividad con permiso de analítica. Una aparición se
          cuenta cuando la pieza se entrega en una página de búsqueda, aunque el
          usuario no se desplace hasta ella. La posición se cuenta desde 1 e
          incluye páginas anteriores. Las patrocinadas son apariciones en
          espacios reservados para destacados. Un clic en WhatsApp no confirma
          una venta.
        </p>
      </details>
    }
  </section>`,
})
export class SellerStatistics extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  stats = signal<Stats | null>(null);
  offset = 0;
  selected = 0;
  show(offset: number) {
    this.offset = this.selected = offset;
  }
  max = 1;
  today = 0;
  ngOnInit() {
    if (typeof window !== 'undefined') void this.load();
  }
  async load() {
    await this.task(async () => {
      const s = await this.client.request<Stats>(
        '/inventory/statistics',
        'GET',
        undefined,
        true,
      );
      this.today = Date.parse(s.today + 'T00:00:00Z');
      s.daily?.sort((a, b) => a.ago - b.ago);
      this.show(0);
      this.max = Math.max(
        1,
        ...(s.daily ?? []).map((d) => Math.max(d.views, d.whatsapp)),
      );
      s.parts = s.parts?.filter((p) => p.views || p.whatsapp || p.appearances);
      this.stats.set(s);
    });
  }
  average(counts: Counts) {
    return counts.appearances
      ? (counts.positions / counts.appearances).toLocaleString('es-CL', {
          maximumFractionDigits: 1,
        })
      : '—';
  }
  date(ago: number) {
    const d = new Date(this.today - ago * 86400000);
    return ago === 0 ? 'Hoy' : d.getUTCDate() + '/' + (d.getUTCMonth() + 1);
  }
}
