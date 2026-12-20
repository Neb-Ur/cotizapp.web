import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnDestroy,
  AfterViewInit,
  signal,
} from '@angular/core';

type Controller = { unmount(): void };
type SDK = new (
  key: string,
  options: { locale: string },
) => {
  bricks(): {
    create(type: string, id: string, settings: object): Promise<Controller>;
  };
};
type CheckoutWindow = Window & {
  MercadoPago?: SDK;
  MP_DEVICE_SESSION_ID?: string;
};
let loading: Promise<void> | undefined;

async function loadSDK() {
  const host = window as CheckoutWindow;
  if (!host.MercadoPago) {
    loading ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://sdk.mercadopago.com/js/v2';
      script.onload = () => resolve();
      script.onerror = () => {
        loading = undefined;
        reject(new Error('SDK_UNAVAILABLE'));
      };
      document.head.appendChild(script);
    });
    await loading;
  }
  if (!host.MercadoPago) throw new Error('SDK_UNAVAILABLE');
  return host.MercadoPago;
}

@Component({
  standalone: true,
  selector: 'subscription-card',
  template: `
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    } @else if (!ready()) {
      <p role="status">Cargando formulario seguro de Mercado Pago…</p>
    }
    <div id="trovio-subscription-card"></div>
  `,
})
export class SubscriptionCard implements AfterViewInit, OnDestroy {
  @Input({ required: true }) email!: string;
  @Input({ required: true }) publicKey!: string;
  @Input({ required: true }) amount!: number;
  @Output() tokenized = new EventEmitter<{ token: string; device?: string }>();
  ready = signal(false);
  error = signal('');
  private controller?: Controller;
  private disposed = false;
  private submitted = false;
  async ngAfterViewInit() {
    const fail = () =>
      this.error.set(
        'No se pudo validar la tarjeta. Revisa los datos o vuelve a abrir el formulario.',
      );
    try {
      const SDK = await loadSDK();
      if (this.disposed) return;
      const mp = new SDK(this.publicKey, { locale: 'es-CL' });
      const controller = await mp
        .bricks()
        .create('cardPayment', 'trovio-subscription-card', {
          initialization: { amount: this.amount, payer: { email: this.email } },
          customization: { paymentMethods: { maxInstallments: 1 } },
          callbacks: {
            onReady: () => this.ready.set(true),
            onError: fail,
            onSubmit: async ({ token }: { token: string }) => {
              if (this.disposed || this.submitted) return;
              if (!token) {
                fail();
                return;
              }
              this.submitted = true;
              this.tokenized.emit({
                token,
                device: (window as CheckoutWindow).MP_DEVICE_SESSION_ID,
              });
            },
          },
        });
      if (this.disposed) controller.unmount();
      else this.controller = controller;
    } catch {
      fail();
    }
  }
  ngOnDestroy() {
    this.disposed = true;
    this.controller?.unmount();
  }
}
