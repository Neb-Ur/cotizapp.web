import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LEGAL_IDENTITY } from '../core/config/legal-identity.config';
import { AutoClient, uid } from './client';
import { AsyncPage } from './shared';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `<section class="container section narrow">
    <span class="eyebrow">Trovio · Santiago</span>
    <h1>
      {{
        mode === 'terms'
          ? 'Condiciones de uso y publicación'
          : mode === 'privacy'
            ? 'Privacidad y datos personales'
            : mode === 'contact'
              ? 'Conversemos'
              : 'Ayuda para encontrar y cotizar repuestos'
      }}
    </h1>
    @if (mode === 'terms') {
      <article class="prose">
        <p>Versión auto-2026-12-04 · 4 de diciembre de 2026.</p>
        <h2>Quién opera Trovio</h2>
        <p>
          Trovio es operado por {{ identity.legalName }}. Puedes contactarnos
          mediante el <a routerLink="/contacto">formulario de soporte</a> y el
          canal comercial publicado allí.
        </p>
        <h2>Buscar y consultar repuestos</h2>
        <p>
          La plataforma conecta personas con desarmadurías y tiendas de
          repuestos verificadas de Santiago. Puedes explorar y contactar
          públicamente sin cuenta. Para enviar solicitudes y recibir respuestas
          en Trovio necesitas una cuenta, correo verificado y aceptar estas
          condiciones.
        </p>
        <p>
          Las cotizaciones son respuestas comerciales del negocio. Trovio no
          procesa pagos, confirma pedidos, reserva stock ni organiza transporte.
          El precio, condición, aplicación, plazo, retiro y demás condiciones se
          confirman con el negocio vendedor.
        </p>
        <h2>Información de las piezas</h2>
        <p>
          El vehículo de origen se distingue de la aplicación declarada. El
          vendedor debe informar condición y defectos conocidos, cantidad,
          disponibilidad y precio final o indicar que está por cotizar. Una
          pieza para reparar se identificará expresamente. No se debe atribuir a
          una unidad una foto de otra pieza ni presentar imágenes generadas como
          fotos reales.
        </p>
        <h2>Negocios verificados</h2>
        <p>
          Antes de publicar verificamos la existencia, el contacto comercial y
          la representación del responsable. La insignia no constituye
          certificación mecánica ni de compatibilidad de cada publicación. El
          responsable acepta mantener información comercial y disponibilidad
          correctas y contar con autorización para publicar los textos y
          fotografías que aporta.
        </p>
        <p>
          Cada cuenta administra un negocio en el piloto. Las credenciales son
          personales. La incorporación no tiene cobro ni suscripción durante el
          piloto; cualquier cambio comercial se informará por separado.
        </p>
        <h2>Solicitudes y respuestas</h2>
        <p>
          Una solicitud contiene hasta diez piezas para un vehículo y se entrega
          a los negocios que el comprador selecciona. Los datos de contacto
          indicados se comparten solo con esos destinatarios. Las respuestas
          pueden ser parciales o requerir información adicional. Se distinguen
          precio, aplicación pendiente y vigencia; contactar no equivale a
          aceptar un pedido.
        </p>
        <h2>Moderación y soporte</h2>
        <p>
          Podemos pausar o suspender publicaciones por información incorrecta,
          suplantación, contenido no autorizado o uso abusivo. El responsable
          podrá contactar a soporte para revisar el caso. Se conservan versiones
          de las respuestas para evitar cambios silenciosos y se reciben
          reportes desde las fichas.
        </p>
        <p>
          Estas condiciones describen la operación de Trovio y no sustituyen las
          condiciones que corresponden a la compraventa directa ni los derechos
          que sean aplicables a las personas.
        </p>
      </article>
    } @else if (mode === 'privacy') {
      <article class="prose">
        <p>Versión auto-2026-12-04 · 4 de diciembre de 2026.</p>
        <h2>Responsable y contacto</h2>
        <p>
          {{ identity.dataController }} es responsable del tratamiento de los
          datos en Trovio. Utiliza <a routerLink="/contacto">Contacto</a> para
          consultas, corrección, acceso o eliminación, incluida información
          histórica de la versión anterior.
        </p>
        <h2>Datos necesarios para operar</h2>
        <p>
          Firebase gestiona identidad, correo, contraseña y recuperación. Trovio
          conserva el identificador de la cuenta, nombre o alias, aceptaciones,
          solicitudes, respuestas y los contactos que eliges compartir. No
          pedimos RUT, dirección, patente, VIN ni ubicación del comprador.
        </p>
        <p>
          Para verificar negocios registramos contacto, identificación
          comercial, dirección y evidencia mínima de revisión de forma privada.
          El perfil público contiene nombre comercial, comuna, contacto
          comercial confirmado y dirección solo si el responsable decide
          publicarla.
        </p>
        <h2>Quién ve una solicitud</h2>
        <p>
          Solo su comprador, los negocios destinatarios y administración cuando
          da soporte pueden acceder a la solicitud y sus fotografías. Cada
          negocio ve únicamente su respuesta. El WhatsApp del comprador se
          comparte solo cuando lo agrega y autoriza para esa solicitud. No hay
          un muro público de necesidades.
        </p>
        <h2>Servicios utilizados</h2>
        <p>
          Firebase presta autenticación y alojamiento de la API y aplicación;
          PostgreSQL en Neon conserva los registros; R2 almacena las fotografías
          públicas del inventario. Los adjuntos privados se sirven mediante la
          API con comprobación de acceso. El proveedor de correo transaccional
          entrega avisos con enlaces a la bandeja, sin incluir contactos ni
          fotografías privadas.
        </p>
        <h2>Conservación y eliminación</h2>
        <p>
          La lista sin cuenta se guarda siete días en ese navegador y no se
          sincroniza. Los archivos temporales sin solicitud se eliminan después
          de veinticuatro horas. Las solicitudes terminadas y sus adjuntos se
          conservan noventa días. Las cuentas, verificaciones y registros de
          soporte se conservan mientras son necesarios para operar la cuenta o
          resolver la solicitud correspondiente; su eliminación puede
          gestionarse desde la cuenta o por soporte.
        </p>
        <p>
          El código histórico de la versión anterior se conserva por separado.
          La información privada histórica no se publica como inventario de
          repuestos y mantiene un canal de acceso o exportación mediante
          soporte.
        </p>
        <h2>Preferencias y seguridad</h2>
        <p>
          El almacenamiento de sesión, borradores y controles de seguridad es
          necesario para la operación. La analítica de búsquedas, fichas y
          contacto es opcional y puedes cambiar tu elección en la cuenta. No
          usamos tu selección de negocios como autorización de campañas. Cerrar
          sesión retira los datos privados de la cuenta del dispositivo.
        </p>
      </article>
    } @else if (mode === 'contact') {
      <p>
        Ayudamos con acceso, incorporación de negocios, publicaciones y datos
        históricos.
      </p>
      <div class="contact-panel">
        <p>
          <strong>{{ identity.legalName }}</strong><br />{{
            identity.supportHours
          }}
        </p>
        <a
          class="button whatsapp"
          [href]="identity.whatsappUrl"
          target="_blank"
          rel="noopener"
          >WhatsApp de Trovio</a
        >
      </div>
      @if (error()) {
        <p class="alert error" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="alert success" role="status">{{ notice() }}</p>
      }
      <form class="panel" (ngSubmit)="contact()" #form="ngForm">
        <fieldset [disabled]="busy()">
          <label
            >Tu nombre<input
              name="name"
              required
              maxlength="100"
              [(ngModel)]="value.name" /></label
          ><label
            >Correo para responderte<input
              name="email"
              type="email"
              required
              email
              maxlength="160"
              [(ngModel)]="value.email" /></label
          ><label
            >¿En qué te ayudamos?<textarea
              name="message"
              required
              minlength="10"
              maxlength="1200"
              [(ngModel)]="value.message"
            ></textarea></label
          ><button class="button" [disabled]="busy() || form.invalid">
            Enviar a soporte
          </button>
        </fieldset>
      </form>
      <a routerLink="/publicar-mi-negocio"
        >Solicitar incorporación de mi negocio</a
      >
    } @else {
      <article class="prose">
        <h2>¿Puedo buscar sin cuenta?</h2>
        <p>
          Sí. Busca piezas y autos, revisa perfiles y contacta por teléfono o
          WhatsApp. La cuenta se solicita al enviar una cotización para poder
          entregar las respuestas de forma privada.
        </p>
        <h2>¿Qué pasa si no encuentro la pieza?</h2>
        <p>
          Escríbela en <a routerLink="/mi-lista">tu lista</a>, indica el
          vehículo y selecciona negocios. Pueden responder aunque todavía no la
          tengan publicada.
        </p>
        <h2>¿Cómo se incorpora mi negocio?</h2>
        <p>
          <a routerLink="/publicar-mi-negocio">Solicita la incorporación</a>.
          Revisamos tu contacto y negocio, y enviamos una invitación al
          responsable. Después podrás agregar autos y piezas sin esperar
          aprobación por cada ficha.
        </p>
        <h2>¿Cómo cargo un auto rápido?</h2>
        <p>
          Ingresa marca, modelo y año. Guarda y selecciona las piezas reales
          desde las sugerencias o escribiendo su nombre. También puedes publicar
          el auto con piezas por consultar y completar después. Para una pieza
          suelta, usa Agregar pieza sin crear un auto.
        </p>
        <h2>¿Cómo indico la condición de una pieza?</h2>
        <p>
          Usa Buen estado, Con detalles o Para reparar o repuestos. Describe los
          daños conocidos y agrega fotos reales. Cada pieza física tiene su
          propia publicación. Al venderla, márcala Vendida para retirarla de la
          búsqueda.
        </p>
        <h2>¿Cómo filtro por mi auto?</h2>
        <p>
          Selecciona marca y modelo. En Más filtros puedes indicar año,
          condición, comuna y precio. El año es el del vehículo de referencia;
          confirma compatibilidad con el negocio. Las piezas A cotizar se
          excluyen al usar un rango de precios.
        </p>
        <h2>¿Qué significa izquierda y derecha?</h2>
        <p>
          Se indican desde la posición del conductor. Agrega una foto o
          referencia cuando tengas dudas.
        </p>
        <h2>¿Una respuesta parcial me sirve?</h2>
        <p>
          Sí. Verás qué piezas cubre cada negocio y qué falta. Los subtotales
          parciales y las aplicaciones pendientes aparecen diferenciados.
        </p>
        <h2>¿Trovio vende o reserva?</h2>
        <p>
          La compra, disponibilidad final, retiro y cualquier despacho se
          coordinan directamente con el negocio. Trovio no recibe pagos ni
          reserva unidades.
        </p>
        <h2>¿Qué ocurrió con ferreterías y maestros?</h2>
        <p>
          El nuevo producto se enfoca en repuestos. Tu identidad puede seguir
          usándose como comprador. Para información histórica,
          <a routerLink="/contacto">contacta a soporte</a>.
        </p>
      </article>
    }
  </section>`,
})
export class InfoPage extends AsyncPage implements OnInit {
  client = inject(AutoClient);
  route = inject(ActivatedRoute);
  mode = 'help';
  identity = LEGAL_IDENTITY;
  value = { id: uid(), name: '', email: '', message: '' };
  ngOnInit() {
    this.mode = this.route.snapshot.data['mode'] || 'help';
  }
  async contact() {
    await this.task(async () => {
      const result = await this.client.request('/support', 'POST', this.value);
      this.notice.set('Solicitud recibida. Referencia ' + result.reference);
      this.value = { id: uid(), name: '', email: '', message: '' };
    });
  }
}
