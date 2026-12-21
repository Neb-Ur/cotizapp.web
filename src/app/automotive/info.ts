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
              ? 'Conversemos'
              : 'Ayuda para encontrar repuestos'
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
          repuestos de Chile. Puedes explorar y contactar públicamente sin
          cuenta. Trovio no procesa pagos, confirma pedidos, reserva stock ni
          organiza transporte. El precio, condición, aplicación, plazo, retiro y
          demás condiciones se confirman con el negocio vendedor.
        </p>
        <h2>Información de las piezas</h2>
        <p>
          El vehículo de origen se distingue de la aplicación declarada. El
          vendedor debe informar condición y defectos conocidos, cantidad,
          disponibilidad y precio final cuando esté informado. Una pieza para
          reparar se identificará expresamente. No se debe atribuir a una unidad
          una foto de otra pieza ni presentar imágenes generadas como fotos
          reales.
        </p>
        <h2>Registro y responsabilidad de los negocios</h2>
        <p>
          Las desarmadurías y tiendas se registran directamente con nombre y RUT
          del responsable, nombre del negocio, dirección, comuna y teléfono. Un
          sitio web o perfil es opcional. El correo debe verificarse antes de
          administrar borradores. Para publicar se exige una revisión gratuita del local por Trovio, independiente del plan.
        </p>
        <p>
          La confirmación del correo y del formato del RUT no certifica
          identidad, existencia física, condición mecánica ni compatibilidad. El
          responsable debe proporcionar datos verdaderos y mantener sus
          publicaciones correctas. Administración puede bloquear y desbloquear
          negocios; un bloqueo retira sus publicaciones y contacto e impide
          nuevas publicaciones. Puede solicitar revisión por soporte.
        </p>
        <p>
          Cada cuenta administra un negocio. Las credenciales son personales. El
          registro es gratuito. Los planes pagados se contratan voluntariamente
          mediante Mercado Pago y tienen renovación mensual hasta su
          cancelación. El cupo pagado se activa después de confirmar el cobro.
        </p>
        <h2>Moderación y soporte</h2>
        <p>
          Podemos pausar o suspender publicaciones por información incorrecta,
          suplantación, contenido no autorizado o uso abusivo. El responsable
          podrá contactar a soporte para revisar el caso. Se reciben reportes
          desde las fichas.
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
          Para verificar el local, el equipo revisa la evidencia enviada por WhatsApp. Trovio no almacena videos en su plataforma. El equipo debe borrar los videos y sus copias bajo su control dentro de 30 días tras el cierre. Evita mostrar documentos o terceros. Las fotos comerciales serán públicas una vez aprobado el negocio. Firebase gestiona identidad, correo, contraseña y recuperación. Trovio
          conserva el identificador de la cuenta, el nombre o alias, las
          aceptaciones y los datos que envías a soporte. No pedimos RUT,
          dirección, patente, VIN ni ubicación del comprador.
        </p>
        <p>
          Para registrar un negocio conservamos nombre y RUT del responsable de
          forma privada, accesibles al titular y administración para operar y
          moderar el negocio. La ficha pública muestra nombre comercial, comuna,
          teléfono, enlace opcional y dirección solo si el responsable elige
          publicarla. La contraseña se gestiona en Firebase; no se guarda en la
          base comercial.
        </p>
        <h2>Servicios utilizados</h2>
        <p>
          Firebase presta autenticación y alojamiento de la API y aplicación;
          PostgreSQL en Neon conserva los registros y R2 almacena las
          fotografías públicas del inventario.
        </p>
        <h2>Conservación y eliminación</h2>
        <p>
          Las cuentas y los registros de soporte se conservan mientras sean
          necesarios para operar el servicio; su eliminación puede gestionarse
          desde la cuenta o por soporte.
        </p>
        <p>
          Las consultas históricas cerradas y sus adjuntos se conservan noventa
          días. Puedes acceder a tus datos desde tu cuenta o por soporte.
        </p>
        <h2>Preferencias y seguridad</h2>
        <p>
          El almacenamiento de sesión, borradores y controles de seguridad es
          necesario para la operación. La analítica de visitas, búsquedas, fichas y
          contactos es opcional. Puedes retirar tu permiso en Preferencias de
          analítica al pie de la página o desde tu cuenta.
        </p>
        <p>
          Con tu permiso, Trovio cuenta las páginas públicas vistas y los repuestos
          más consultados. Para estimar visitantes únicos, el servidor transforma
          la dirección IP en identificadores separados por día, semana y mes.
          Se eliminan en la limpieza posterior al cierre de cada período.
          La base de analítica de visitas no guarda la IP original ni vincula
          esos identificadores a páginas o cuentas. Solo administración consulta
          los resultados agregados, que se conservan durante 90 días.
        </p>
        <p>
          Los
          negocios ven recuentos agregados de visitas y clics en sus piezas
          durante un máximo de 90 días, sin identificar a los visitantes. No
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
          del responsable y del local. Confirma tu correo, completa el perfil y solicita la verificación gratuita antes de publicar.
          Administración puede bloquear o desbloquear la tienda ante problemas.
          El RUT del responsable no es público.
        </p>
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
