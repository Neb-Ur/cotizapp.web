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
        <p>
          Versión de cuenta auto-2026-12-04 · Registro de negocios actualizado
          el 5 de diciembre de 2026.
        </p>
        <h2>Quién opera Trovio</h2>
        <p>
          Trovio es operado por {{ identity.legalName }}. Puedes contactarnos
          mediante el <a routerLink="/contacto">formulario de soporte</a> y el
          canal comercial publicado allí.
        </p>
        <h2>Buscar y consultar repuestos</h2>
        <p>
          La plataforma conecta personas con desarmadurías y tiendas de
          repuestos de Santiago. Puedes explorar y contactar públicamente sin
          cuenta. Para enviar solicitudes y recibir respuestas en Trovio
          necesitas una cuenta, correo verificado y aceptar estas condiciones.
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
        <h2>Registro y responsabilidad de los negocios</h2>
        <p>
          Las desarmadurías y tiendas se registran directamente con nombre y RUT
          del responsable, nombre del negocio, dirección, comuna y teléfono. Un
          sitio web o perfil es opcional. El correo debe verificarse antes de
          administrar y publicar; al verificarlo el negocio queda habilitado sin
          aprobación previa.
        </p>
        <p>
          La confirmación del correo y del formato del RUT no certifica
          identidad, existencia física, condición mecánica ni compatibilidad. El
          responsable debe proporcionar datos verdaderos y mantener sus
          publicaciones correctas. Administración puede bloquear y desbloquear
          negocios; un bloqueo retira sus publicaciones y contacto e impide
          nuevas publicaciones y respuestas. Puede solicitar revisión por
          soporte.
        </p>
        <p>
          Cada cuenta administra un negocio. Las credenciales son personales. El
          registro no tiene cobro ni suscripción durante el piloto.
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
        <p>
          Versión de cuenta auto-2026-12-04 · Registro de negocios actualizado
          el 5 de diciembre de 2026.
        </p>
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
          Para registrar un negocio conservamos nombre y RUT del responsable de
          forma privada, accesibles al titular y administración para operar y
          moderar el negocio. La ficha pública muestra nombre comercial, comuna,
          teléfono, enlace opcional y dirección solo si el responsable elige
          publicarla. La contraseña se gestiona en Firebase; no se guarda en la
          base comercial.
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
      <a routerLink="/publicar-mi-negocio">Crear mi negocio</a>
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
        <h2>¿Cómo creo mi negocio?</h2>
        <p>
          <a routerLink="/publicar-mi-negocio">Crea tu negocio</a> con los datos
          del responsable y del local. Verifica tu correo y empieza a publicar.
          Administración puede bloquear o desbloquear la tienda ante problemas.
          El RUT del responsable no es público.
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
