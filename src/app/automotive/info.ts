import { indexTopic, supportTopics } from '../../../functions/src/automotive/support-topics';
import { terms } from '../../../functions/src/automotive/terms';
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
    <span class="eyebrow">Trovio · Chile</span>
    <h1>
      {{
        mode === 'terms'
          ? 'Condiciones de uso y publicación'
          : mode === 'privacy'
            ? 'Privacidad y datos personales'
            : mode === 'contact'
              ? 'Soporte de Trovio'
              : 'Ayuda para encontrar repuestos'
      }}
    </h1>
    @if (mode === 'terms') {
      <article class="prose">
        <p>
          Versión {{ identity.termsVersion }} · {{ identity.termsLastUpdated }}
        </p>
        <button type="button" class="text-link" (click)="print()">
          Imprimir o guardar como PDF
        </button>
        @for (section of terms; track section[0]) {
          <h2>{{ section[0] }}</h2>
          <p>{{ section[1] }}</p>
        }
        <p>
          <a routerLink="/contacto" [queryParams]="{motivo:'indexacion'}">Corregir o retirar una ficha indexada</a> ·
          <a routerLink="/contacto"
            >Solicitar ayuda o presentar un reclamo</a
          >
          · <a routerLink="/privacidad">Política de privacidad</a> ·
          <a href="https://www.sernac.cl/">SERNAC</a>
        </p>
      </article>
    } @else if (mode === 'privacy') {
      <article class="prose">
        <p>
          Versión {{ identity.privacyPolicyVersion }} ·
          {{ identity.privacyLastUpdated }}
        </p>
        <button type="button" class="text-link" (click)="print()">
          Imprimir o guardar como PDF
        </button>
        <h2>Responsable y contacto</h2>
        <p>
          {{ identity.dataController }} es responsable del tratamiento de los
          datos en Trovio. Utiliza <a routerLink="/contacto">Contacto</a> para
          ejercer gratuitamente tus derechos de acceso, rectificación, oposición, portabilidad, bloqueo o
          eliminación cuando proceda, o revocar tu autorización para el futuro.
          También puedes escribir al WhatsApp {{ identity.whatsappLabel }}.
          Indica el correo vinculado y el alcance de tu solicitud. Podemos
          comprobar tu identidad sin pedirte la contraseña. Desde Mi cuenta
          puedes descargar tus datos o solicitar la eliminación de la cuenta.
          Al solicitarla restringimos la cuenta, pausamos las publicaciones
          y revisamos qué datos deben eliminarse o conservarse por obligación legal.
          Recibir una solicitud no significa que ya se hayan borrado los datos.
          Puedes reclamar ante la Agencia de Protección de Datos Personales cuando corresponda.
        </p>
        <h2>Datos necesarios para operar</h2>
        <p>
          Para verificar el local, el equipo revisa la evidencia enviada por
          WhatsApp. Trovio no almacena videos en su plataforma. El equipo debe
          borrar los videos y sus copias bajo su control dentro de 30 días tras
          el cierre. Evita mostrar documentos o terceros. Las fotos comerciales
          serán públicas una vez aprobado el negocio. Firebase gestiona
          identidad, correo, contraseña y recuperación. Trovio conserva el
          identificador de la cuenta, el nombre o alias, las aceptaciones y los
          datos que envías a soporte. No pedimos RUT, dirección, patente, VIN ni
          ubicación del comprador.
        </p>
        <p>
          Para registrar un negocio conservamos nombre y RUT del responsable de
          forma privada, accesibles al titular y administración para operar y
          moderar el negocio. La ficha pública muestra nombre comercial, región,
          ciudad, comuna, teléfono, enlace opcional y dirección solo si el
          responsable elige publicarla. La contraseña se gestiona en Firebase;
          no se guarda en la base comercial.
        </p>
        <h2>Finalidad y opciones</h2>
        <p>
          Los datos provienen de ti, de los negocios y personas que envían
          reseñas o reportes, y de registros técnicos generados al usar Trovio.
          Usamos los datos que autorizas al registrarte para gestionar la
          cuenta, el inventario, la revisión del local y la publicación. Sin los
          datos obligatorios no podemos completar el registro o la revisión. El
          enlace y la publicación de la dirección y coordenadas son opcionales.
          Para verificar el negocio se exige la dirección y un punto GPS del
          local. Solo se captura cuando lo solicitas. No seguimos tus
          desplazamientos. Quienes integren un equipo acceden a las funciones de
          sus sucursales según su rol. Gestionamos solicitudes de soporte,
          prevenimos abusos y conservamos las evidencias necesarias para atender
          reclamos y cumplir obligaciones legales.
        </p>
        <h2>Reseñas y seguridad</h2>
        <p>
          Las reseñas publicadas pueden mostrar tu alias, valoración, comentario y fotos.
          Evita imágenes con rostros, documentos, patentes o datos de contacto.
          Administración revisa reportes y reclamos. Puedes solicitar revisión humana
          por Contacto. No tomamos decisiones exclusivamente automatizadas con
          efectos jurídicos sobre ti.
        </p>
        <p>
          Tratamos lo necesario para prestar el servicio que solicitas, cumplir
          obligaciones legales y proteger las cuentas frente a abusos.
          Pedimos autorización para la analítica opcional. Puedes rechazarla
          sin perder acceso al catálogo. Si hay una vulneración de seguridad,
          evaluaremos su riesgo, la documentaremos y notificaremos a la autoridad
          y a las personas afectadas cuando corresponda.
        </p>
        <h2>Servicios utilizados</h2>
        <p>
          Firebase presta autenticación y alojamiento de la API y aplicación;
          PostgreSQL en Neon conserva los registros y R2 almacena las imágenes
          del inventario y del negocio. Resend entrega correos de servicio. Al
          abrir WhatsApp se aplican también las condiciones de ese proveedor. Al
          contactar a un vendedor, este recibe los datos que le comuniques y es
          responsable del uso que haga de ellos. Algunos proveedores pueden
          procesar datos fuera de Chile, incluido Brasil para la base de datos.
          Puedes consultar por Contacto los destinos y las garantías aplicables. Los registros técnicos de seguridad de
          los proveedores pueden incluir la IP.
        </p>
        <h2>Conservación y eliminación</h2>
        <p>
          Las cuentas y los registros de soporte se conservan mientras sean
          necesarios para operar el servicio; su eliminación puede gestionarse
          desde la cuenta o por soporte. Podemos conservar antecedentes de
          aceptaciones y auditoría durante los plazos legales aplicables
          o mientras sean necesarios para resolver controversias.
        </p>
        <p>
          Las consultas históricas cerradas y sus adjuntos se conservan noventa
          días. Puedes acceder a tus datos desde tu cuenta o por soporte.
        </p>
        <h2>Tiendas indexadas y sitios externos</h2>
        <p>
          Al abrir la ficha original sales de Trovio. El navegador se conecta
          con la tienda y le comunica datos técnicos como tu dirección IP.
          El enlace se abre sin enviar la dirección de la página de origen.
          Revisa las condiciones, cookies y política de privacidad de la tienda
          antes de entregar tus datos o pagar.
        </p>
        <p>
          Si pides una corrección o exclusión, usamos tu nombre, correo y mensaje
          para revisar el caso y responderte. Podemos conservar el dominio excluido
          para evitar nuevas importaciones. No adjuntes documentos ni datos bancarios.
          <a routerLink="/contacto" [queryParams]="{motivo:'indexacion'}">Enviar una solicitud</a>
        </p>
        <h2>Cookies, preferencias y seguridad</h2>
        <p>
          El almacenamiento de sesión, borradores y controles de seguridad es
          necesario para la operación. La analítica de visitas, búsquedas,
          fichas y contactos es opcional. Puedes retirar tu permiso en
          Preferencias de analítica al pie de la página o desde tu cuenta.
        </p>
        <p>
          Con tu permiso, Trovio cuenta las páginas públicas vistas y los
          repuestos más consultados. Para estimar visitantes únicos, el servidor
          transforma la dirección IP en identificadores separados por día,
          semana y mes. Se eliminan en la limpieza posterior al cierre de cada
          período. La base de analítica de visitas no guarda la IP original ni
          vincula esos identificadores a páginas o cuentas. Solo administración
          consulta los resultados agregados, que se conservan durante 90 días.
        </p>
        <p>
          Los eventos opcionales de búsqueda, visitas y contacto se conservan
          hasta 90 días. Los negocios ven estadísticas agregadas, sin la IP de
          visitantes. Los totales diarios por sucursal y pieza se conservan hasta 365 días.
          Con tu permiso contamos apariciones y posiciones al devolver
          resultados. Usamos los totales de los últimos siete días completos para ajustar la rotación.
          Estos contadores no guardan el texto de la búsqueda ni identifican al visitante. La analítica no autoriza campañas publicitarias.
        </p>
      </article>
    } @else if (mode === 'contact') {
      <p>
        Tu mensaje llega directamente al equipo administrador. No necesitas una cuenta.
        Puedes denunciar contenido, solicitar ayuda con la verificación o ejercer
        tus derechos sobre datos personales. Nunca envíes claves ni
        datos de tarjeta. Te responderemos al correo indicado.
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
          >WhatsApp de Trovio · {{ identity.whatsappLabel }}</a
        >
      </div>
      @if (error()) {
        <p class="alert error" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="alert success" role="status">{{ notice() }}</p>
      }
      @if (value.topic === indexTopic) {
        <p>Incluye la URL de la ficha o el dominio, el motivo y si solicitas corregir datos, retirar una pieza o excluir toda la tienda.</p>
      }
      <form class="panel support-form"  ngNativeValidate (ngSubmit)="contact()" #form="ngForm">
        <fieldset [disabled]="busy()">
          <p>Todos los campos y la autorización son obligatorios.</p>
          <label
            >Tu nombre<input autocomplete="name" #sender="ngModel" pattern=".*\\S.*"
              name="name"
              required
              maxlength="100"
              [(ngModel)]="value.name" /></label>
          @if (sender.touched && sender.invalid) { <p role="alert" class="field-error">Escribe tu nombre.</p> }
          <label
            >Correo para responderte<input autocomplete="email" #reply="ngModel"
              name="email"
              type="email"
              required
              email
              maxlength="160"
              [(ngModel)]="value.email" /></label>
          @if (reply.touched && reply.invalid) { <p role="alert" class="field-error">Revisa el correo. Ejemplo: nombre@dominio.cl</p> }
          <label
            >Motivo de la consulta
            <select name="topic" required [(ngModel)]="value.topic">
              @for (topic of topics; track topic) {
                <option [value]="topic">{{ topic }}</option>
              }
            </select>
          </label>
          <label>¿En qué te ayudamos? (10 a 1200 caracteres)<textarea #message="ngModel"
              name="message"
              required
              minlength="10"
              maxlength="1200"
              [(ngModel)]="value.message"
            ></textarea>
          </label>
          @if (message.touched && value.message.trim().length < 10) {
            <p class="field-error" role="alert">Escribe al menos 10 caracteres sin contar espacios al inicio o al final.</p>
          }
          <label class="check">
            <input
              type="checkbox"
              name="supportConsent"
              required
              [(ngModel)]="supportConsent"
            />
            <span>Autorizo el uso de estos datos para responder mi solicitud según la
            <a routerLink="/privacidad" target="_blank" rel="noopener"
              >política de privacidad</a
            >.</span>
          </label>
          <button class="button" [disabled]="busy()">
            {{ busy() ? "Enviando…" : "Enviar a soporte" }}
          </button>
        </fieldset>
      </form>
      @if (!client.publicInfo) {
        <p><a href="/ayuda#verificacion">Verificación de negocios y prevención de estafas</a></p>
      }
    } @else {
      <a class="button secondary" routerLink="/contacto">Escribir a soporte</a>
      <article class="prose">
        <h2>¿Puedo buscar sin cuenta?</h2>
        <p>
          Sí. Busca piezas y autos, revisa perfiles y contacta por teléfono o
          WhatsApp.
        </p>
        <h2>¿Qué pasa si no encuentro la pieza?</h2>
        <p>
          Busca en el <a routerLink="/negocios">directorio de negocios</a> y
          pregunta por teléfono o WhatsApp.
        </p>
        <h2>¿Cómo creo mi negocio?</h2>
        <p>
          <a routerLink="/publicar-mi-negocio">Crea tu negocio</a> con los datos
          del responsable y del local. Confirma tu correo, completa el perfil y
          publica con la etiqueta «Sin verificar». Para obtener el sello, solicita la revisión gratuita desde Mi negocio y envía los antecedentes por WhatsApp a Trovio. Administración
          puede bloquear o desbloquear la tienda ante problemas. El RUT del
          responsable no es público.
        </p>
        <h2>¿Necesito pagar para verificarme?</h2>
        <p>
          No. El registro y la verificación son gratuitos. Puedes preparar
          borradores y mantener hasta 100 piezas sueltas activas y 5 autos en desarme activos. Las piezas vinculadas a esos autos no consumen el cupo de piezas sueltas. Puedes agregar una foto por pieza y consultar estadísticas de los últimos 7 días.
        </p>
        <h2>¿Qué es el plan Fundador?</h2>
        <p>Beneficio gratuito por invitación de Trovio para negocios fundadores: 200 piezas sueltas y 10 autos activos, piezas vinculadas sin consumir cupos y acceso anticipado a todas las funcionalidades.</p>
        <h2 id="verificacion">¿Qué revisa Trovio?</h2>
        <p>Para otorgar el sello comprobamos el establecimiento, su ubicación, el contacto y la relación del responsable con el negocio. Confirma el estado, la compatibilidad y la entrega directamente con el vendedor.</p>
        <h2>¿Cómo evito estafas?</h2>
        <p>Prefiere negocios verificados por Trovio. El sello indica que revisamos al negocio, no la pieza ni la transacción. Evita anticipos, confirma la identidad del vendedor y pide un comprobante. Si sospechas fraude, conserva la evidencia e ingresa a tu cuenta para denunciar desde la publicación o el perfil del negocio. Si ya no está disponible, <a routerLink="/contacto">avísanos por soporte</a>.</p>
        <h2>¿Cómo cargo un auto rápido?</h2>
        <p>
          Ingresa marca, modelo y año. Guarda y selecciona las piezas reales
          desde las sugerencias o escribiendo su nombre. También puedes publicar
          el auto con piezas por consultar y completar después. Para una pieza
          suelta, usa Agregar pieza suelta.
        </p>
        <h2>¿Cómo indico la condición de una pieza?</h2>
        <p>
          Usa Buen estado, Con detalles o Para reparar o repuestos. Describe los
          daños conocidos y agrega fotos reales. Puedes agrupar unidades con el
          mismo precio y condición indicando su cantidad. Actualiza la cantidad
          al vender y marca Vendida cuando no queden unidades.
        </p>
        <h2>¿Cómo filtro por mi auto?</h2>
        <p>
          Selecciona marca y modelo. En Más filtros puedes indicar año,
          condición, comuna y precio. El año es el del vehículo de referencia;
          confirma compatibilidad con el negocio. Las piezas sin precio
          publicado se excluyen al usar un rango de precios.
        </p>
        <h2>¿Qué significa izquierda y derecha?</h2>
        <p>
          Se indican desde la posición del conductor. Agrega una foto o
          referencia cuando tengas dudas.
        </p>
        <h2>¿Trovio vende o reserva?</h2>
        <p>
          La compra, disponibilidad final, retiro y cualquier despacho se
          coordinan directamente con el negocio. Trovio no recibe pagos por repuestos ni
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
  terms = terms;
  supportConsent = false;
  print() {
    window.print();
  }
  readonly indexTopic = indexTopic;
  readonly topics = supportTopics;
  value = this.emptyForm();
  private emptyForm() {
    return { id: uid(), name: '', email: '', topic: String(supportTopics[0]), message: '' };
  }
  ngOnInit() {
    if (this.route.snapshot.queryParamMap.get('motivo') === 'indexacion') {
      this.value.topic = indexTopic;
    }
    this.mode = this.route.snapshot.data['mode'] || 'help';
  }
  async contact() {
    if (!this.supportConsent || !this.value.name.trim() || this.value.message.trim().length < 10) {
      this.error.set('Completa tu nombre, el mensaje de al menos 10 caracteres y la autorización.');
      return;
    }
    await this.task(async () => {
      const result = await this.client.request('/support', 'POST', {
        ...this.value,
        consentVersion: this.identity.privacyPolicyVersion,
      });
      this.supportConsent = false;
      this.notice.set('Mensaje recibido por administración. Referencia ' + result.reference + '. Guárdala para consultar el estado de tu solicitud.');
      this.value = this.emptyForm();
    });
  }
}
