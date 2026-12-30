import {
  Component,
  inject,
  Input,
  Output,
  EventEmitter,
  OnInit,
  signal,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AutoClient } from './client';
import { AsyncPage } from './shared';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';

export const methods: Record<string, string> = {
  video: 'Video grabado',
  videollamada: 'Videollamada',
  visita: 'Visita presencial',
};
export const states: Record<string, string> = {
  incompleto: 'Registro incompleto',
  sin_verificar: 'Sin verificar',
  suspendido: 'Suspendido',
  esperando: 'Esperando evidencia',
  avisado: 'Pendiente de revisión',
  revision: 'En revisión',
  verificado: 'Verificado',
  corregir: 'Requiere correcciones',
  rechazado: 'Rechazado',
  expirado: 'Código expirado',
  invalidado: 'Solicitud invalidada',
};
export const roles: Record<string, string> = {
  avatar: 'Imagen de cuenta',
  logo: 'Logotipo',
  fachada: 'Fachada',
  interior: 'Interior',
  portada: 'Portada',
  adicional: 'Adicional',
};
@Component({
  standalone: true,
  selector: 'profile-images',
  imports: [FormsModule],
  template: `
    @if (!avatar) {
      <h3>Imágenes públicas opcionales · {{ images.length }}/10</h3>
      <p>
        Puedes agregar un logo, una portada o imágenes comerciales. Evita
        rostros y datos personales.
      </p>
    }
    <div class="trust-gallery">
      @for (image of images; track image.id) {
        <figure>
          <img
            [src]="'data:image/webp;base64,' + image.preview"
            [alt]="roles[image.kind]"
          />
          <figcaption>{{ roles[image.kind] }}</figcaption>
          <button
            class="text-link"
            type="button"
            [disabled]="busy()"
            (click)="remove(image)"
          >
            Quitar
          </button>
        </figure>
      }
    </div>
    <div class="trust-row">
      @if (!avatar) {
        <label
          >Tipo de foto<select [(ngModel)]="kind" [disabled]="busy()">
            @for (k of kinds; track k) {
              <option [value]="k">
                {{ roles[k] }}</option>
            }
          </select></label
        >
      }
      <label class="button secondary"
        >{{
          busy()
            ? 'Procesando…'
            : avatar
              ? 'Subir imagen o logo'
              : 'Subir foto'
        }}<input
          type="file"
          accept="image/jpeg,image/webp,image/png,image/avif"
          [disabled]="busy()"
          (change)="upload($any($event.target))"
      /></label>
    </div>
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      label.button {
        position: relative;
        overflow: hidden;
        cursor: pointer;
      }
      label.button:focus-within {
        outline: 3px solid #087763;
      }
      input[type='file'] {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
      }
      p {
        font-size: 13px;
      }
    `,
  ],
})
export class ProfileImages extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  @Input() avatar = false;
  @Output() changed = new EventEmitter<void>();
  images: any[] = [];
  roles = roles;
  kinds = ['logo', 'portada', 'adicional'];
  kind = 'logo';
  ngOnInit() {
    if (typeof window !== 'undefined') void this.task(() => this.load());
  }
  async load() {
    this.images = (
      await this.client.request<any[]>(
        '/profile-images',
        'GET',
        undefined,
        true,
      )
    ).filter((i) => (i.kind === 'avatar') === this.avatar);
    this.kind = this.avatar
      ? 'avatar'
      : this.kinds.find((k) => !this.images.some((i) => i.kind === k)) ||
        'adicional';
  }
  upload(el: HTMLInputElement) {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    void this.task(async () => {
      await this.client.upload('profile', this.kind, file);
      await this.load();
      this.changed.emit();
    });
  }
  remove(i: any) {
    if (confirm('¿Quitar esta foto?'))
      void this.task(async () => {
        await this.client.request(
          '/profile-images/' + i.kind + '/' + i.id,
          'DELETE',
          undefined,
          true,
        );
        await this.load();
        this.changed.emit();
      });
  }
}
@Component({
  standalone: true,
  selector: 'store-verification',
  imports: [FormsModule, CommonModule, ProfileImages],
  template: ` <section class="panel verification">
    <div class="trust-row">
      <h2>Verifica tu negocio</h2>
      <span class="pill">Verificación gratuita</span>
    </div>
    @if (store.verified) {
      <p role="status">
        ✓ Tu negocio ha sido verificado. Tus publicaciones muestran el sello de Trovio.
      </p>
    } @else {
      <p>
        Con el correo confirmado y el negocio activo puedes publicar sin sello.
        La verificación es opcional y da prioridad a tus productos en las recomendaciones.
      </p>
    }
    @if (store.private.pendingIdentity) {
      <p class="alert">
        Hay cambios pendientes de aprobación. Revisa los datos propuestos en
        Editar perfil.
      </p>
    }
    @if (store.verified) {
      <profile-images (changed)="refresh()" />
    } @else {
      <p>
        Genera tu código y abre WhatsApp. Adjunta en el chat una foto de la
        fachada y otra del interior del local. Evita rostros y datos personales.
      </p>
    }
    @if (error()) {
      <p class="alert error" role="alert">
        {{ error() }}
        <button class="text-link" (click)="load()">Reintentar</button>
      </p>
    }
    @if (!store.verified && result(); as data) {
      @let r = data.items[0];
      @if (
        data.verificationStatus === 'incompleto' ||
        data.verificationStatus === 'sin_verificar'
      ) {
        <h3>{{ states[data.verificationStatus] }}</h3>
      } @else if (r && r.status !== 'verificado') {
        <h3>{{ expired(r) ? 'Código expirado' : states[r.status] }}</h3>
        @if (r.reason) {
          <p role="status">{{ r.reason }}</p>
        }
      }
      @if (!data.ready) {
        <p>
          Para solicitar la revisión, completa los datos del responsable. Si falta la dirección comercial o el GPS, <a href="/contacto">contacta a Trovio</a>.
        </p>
      } @else if (
        !r ||
        expired(r) ||
        !['esperando', 'avisado', 'revision'].includes(r.status)
      ) {
        <label
          >Método de verificación<select [(ngModel)]="method">
            <option value="video">Video grabado · Recomendado</option>
            <option value="videollamada">Videollamada</option>
            <option value="visita">Visita presencial</option>
          </select></label
        >
        <p>
          {{
            method === 'video'
              ? 'Graba en tu local cuando quieras, sin agendar.'
              : method === 'visita'
                ? 'Sujeta a disponibilidad en tu comuna.'
                : 'Coordina un horario con Trovio.'
          }}
        </p>
        <button class="button" [disabled]="busy()" (click)="send({ method })">
          Generar código de verificación
        </button>
      } @else if (r.status === 'revision') {
        <p>
          El equipo confirmó la recepción de la evidencia. Te avisaremos aquí
          cuando haya una decisión.
        </p>
      } @else {
        <div class="trust-code">
          <b>{{ r.code }}</b><button class="text-link" (click)="copy(r.code)">
            Copiar código
          </button>
        </div>
        @if (notice()) {
          <p role="status">{{ notice() }}</p>
        }
        <p>
          {{ methods[r.method] }} · Válido por 24 horas, hasta
          {{ r.expiresAt | date: 'dd/MM/yyyy HH:mm' }}.
        </p>
        @if (r.status === 'avisado') {
          <p>
            Recibimos tu aviso. Trovio aún debe confirmar la recepción y revisar
            el establecimiento.
          </p>
        } @else {
          @if (r.method === 'video') {
            <p>
              Graba un video continuo de 30 a 90 segundos. Adjunta el video
              manualmente en WhatsApp.
            </p>
          } @else {
            <p>
              Coordina la {{ methods[r.method].toLowerCase() }} por WhatsApp.
            </p>
          }
          <ol>
            <li>Muestra el código escrito en papel.</li>
            <li>Muestra la fachada, letrero y dirección o referencias.</li>
            <li>Entra al local y muestra el interior.</li>
            <li>Explica en voz alta tu relación con el negocio.</li>
          </ol>
          <p>
            No necesitas mostrar inventario, precios ni documentos de vehículos.
            Usamos la evidencia solo para verificar el local y tu relación con
            él. Evita documentos personales y terceros. Trovio no guarda videos
            en su plataforma. El equipo debe eliminar el video de WhatsApp y las
            copias bajo su control en 30 días tras el cierre.
          </p>
          <div class="trust-row">
            <a
              class="button"
              [href]="link(r)"
              target="_blank"
              rel="noopener noreferrer"
              >Enviar fotos por WhatsApp</a
            ><button
              class="button secondary"
              [disabled]="busy()"
              (click)="send({ action: 'sent', id: r.id })"
            >
              {{
                r.method === 'video'
                  ? 'Ya envié las fotos y el video'
                  : 'Ya envié las fotos'
              }}
            </button>
          </div>
        }
      }
      <button class="text-link" (click)="load()" [disabled]="busy()">
        Actualizar estado
      </button>
    }
    @if (result()?.items?.length) {
      <details>
        <summary>Historial de verificación</summary>
        @for (item of result().items; track item.id) {
          <p>
            {{ item.createdAt | date: 'dd/MM/yyyy HH:mm' }} ·
            {{ methods[item.method] }} · {{ states[item.status] }}
            @if (item.reason) {
              · {{ item.reason }}
            }
            @if (item.reviewedAt) {
              · {{ item.reviewedAt | date: 'dd/MM/yyyy HH:mm' }}
            }
          </p>
        }
      </details>
    }
  </section>`,
})
export class StoreVerification extends AsyncPage implements OnInit, OnDestroy {
  @Input() store: any;
  @Output() changed = new EventEmitter<void>();
  client = inject(AutoClient);
  result = signal<any>(null);
  states = states;
  methods = methods;
  method = 'video';
  clock = signal(Date.now());
  timer?: number;
  ngOnInit() {
    if (typeof window !== 'undefined') {
      this.load();
      this.timer = window.setInterval(() => this.clock.set(Date.now()), 15000);
    }
  }
  ngOnDestroy() {
    if (this.timer) window.clearInterval(this.timer);
  }
  expired(r: any) {
    return (
      ['avisado', 'esperando', 'expirado'].includes(r.status) &&
      Date.parse(r.expiresAt) <= this.clock()
    );
  }
  refresh() {
    this.changed.emit();
    this.load();
  }
  load() {
    void this.task(() => this.read());
  }
  async read() {
    this.result.set(
      await this.client.request(
        '/inventory/verification',
        'GET',
        undefined,
        true,
      ),
    );
    this.clock.set(Date.now());
    if (
      !this.store.verified &&
      this.result().items[0]?.status === 'verificado' &&
      this.result().verified
    )
      this.changed.emit();
  }
  send(value: any) {
    void this.task(async () => {
      await this.client.request('/inventory/verification', 'POST', value, true);
      await this.read();
    });
  }
  async copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      this.notice.set('Código copiado.');
    } catch {
      this.notice.set('Selecciona el código para copiarlo.');
    }
  }
  link(r: any) {
    const pending = this.store.private.pendingIdentity;
    const responsible = pending?.responsibleName || this.store.private.responsibleName;
    const business = pending?.name || this.store.name;
    return (
      LEGAL_IDENTITY.whatsappUrl +
      '?text=' +
      encodeURIComponent(
        [
          `Hola, soy ${responsible}, responsable de ${business}.`,
          'Quiero verificar mi negocio en Trovio. Envío las fotos de la fachada y del interior.',
          'Código: ' + r.code,
          'Método: ' + methods[r.method],
          r.method === 'video'
            ? 'Adjunto mi video de verificación.'
            : 'Quiero coordinar una fecha.',
        ].join('\n'),
      )
    );
  }
}
