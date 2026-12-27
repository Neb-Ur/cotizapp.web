import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

@Component({
  selector: 'fraud-report',
  standalone: true,
  styles: [
    `
      dialog {
        width: min(92vw, 490px);
        max-height: 88dvh;
        border: 0;
        border-radius: 18px;
        color: #153447;
        padding: 24px;
      }
      dialog::backdrop {
        background: #08223299;
      }
      form,
      label {
        display: grid;
        gap: 10px;
      }
      form {
        gap: 16px;
      }
      p,
      h2 {
        margin: 0;
      }
      input[type='file'],
      textarea {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        padding: 10px;
        border: 1px solid #b6cac8;
        border-radius: 10px;
        font: inherit;
      }
      label {
        min-width: 0;
      }
      .consent {
        display: flex;
        align-items: start;
        font-size: 0.9rem;
      }
      .actions {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
      }
      .text-link {
        color: #992e23;
        margin: 18px 0;
      }
    `,
  ],
  template: `
    <button class="text-link" (click)="open(panel)">
      <img src="/assets/icons/flag.svg" alt="" class="contact-icon" />
      Denunciar {{ target() === 'negocios' ? 'negocio' : 'publicación' }} por
      posible estafa
    </button>
    @if (notice()) {
      <p role="status" class="alert success">{{ notice() }}</p>
    }
    <dialog
      #panel
      aria-labelledby="fraud-title"
      (cancel)="busy() && $event.preventDefault()"
      (close)="form.reset(); error.set('')"
    >
      <form
        #form
        (submit)="
          $event.preventDefault(); send(panel, description.value, images.files)
        "
      >
        <h2 id="fraud-title">Denunciar posible estafa</h2>
        <p>{{ title() }}</p>
        <label
          >¿Qué sucedió?
          <textarea
            #description
            required
            minlength="10"
            maxlength="1200"
            rows="4"
            placeholder="Describe lo ocurrido, cuándo fue y qué te hizo sospechar."
          ></textarea>
        </label>
        <label
          >Fotos o capturas opcionales
          <input
            #images
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
          />
          <small
            >Hasta 3 imágenes JPG, PNG o WebP de 8 MB cada una. Oculta datos
            personales, claves y datos bancarios.</small
          >
        </label>
        <p>
          Solo administración verá la denuncia, tus fotos y tu correo. Si
          sospechas una estafa, evita transferir y conserva los originales.
        </p>
        <label class="consent"
          ><input type="checkbox" required />Confirmo que relato hechos reales y
          autorizo a Trovio a revisar estos antecedentes.</label
        >
        @if (error()) {
          <p role="alert" class="alert error">{{ error() }}</p>
        }
        <div class="actions">
          <button class="button" [disabled]="busy()">
            {{ busy() ? 'Enviando…' : 'Enviar denuncia' }}
          </button>
          <button
            type="button"
            class="button secondary"
            [disabled]="busy()"
            (click)="panel.close()"
          >
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class FraudReport extends AsyncPage {
  target = input.required<string>();
  targetId = input.required<string>();
  title = input.required<string>();
  client = inject(AutoClient);
  router = inject(Router);
  async open(panel: HTMLDialogElement) {
    await this.client.ready();
    if (!this.client.user()) {
      void this.router.navigate(['/login'], {
        queryParams: { next: location.pathname },
      });
      return;
    }
    this.notice.set('');
    panel.showModal();
  }
  send(panel: HTMLDialogElement, message: string, files: FileList | null) {
    return this.task(async () => {
      const list = Array.from(files || []);
      if (message.trim().length < 10)
        return this.error.set(
          'Describe el problema con al menos 10 caracteres.',
        );
      if (list.length > 3)
        return this.error.set('Selecciona hasta tres fotos.');
      const photos: string[] = [];
      try {
        for (const file of list) {
          if (
            file.size > 8 * 1024 * 1024 ||
            !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
          )
            throw Error();
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          const scale = Math.min(
            1,
            1600 / Math.max(bitmap.width, bitmap.height),
          );
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext('2d')!;
          context.fillStyle = 'white';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          let image = canvas.toDataURL('image/jpeg', 0.84);
          if (image.length > 1250000)
            image = canvas.toDataURL('image/jpeg', 0.55);
          if (image.length > 1250000) throw Error();
          photos.push(image);
        }
      } catch {
        return this.error.set(
          'No pudimos preparar las fotos. Usa JPG, PNG o WebP de hasta 8 MB o prueba con una imagen más pequeña.',
        );
      }
      await this.client.request(
        '/reports',
        'POST',
        {
          kind: 'fraud',
          target: this.target(),
          targetId: this.targetId(),
          message,
          photos,
          consent: true,
        },
        true,
      );
      panel.close();
      this.notice.set(
        'Denuncia recibida. Administración revisará los antecedentes.',
      );
    });
  }
}
