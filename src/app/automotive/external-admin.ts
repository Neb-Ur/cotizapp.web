import { DatePipe } from '@angular/common';
import { Component, inject, signal, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AutoClient, ClientError, errorText } from './client';

@Component({
  selector: 'external-admin',
  imports: [FormsModule, DatePipe, RouterLink],
  styles: [
    `
      :host {
        display: grid;
        gap: 1rem;
      }
      fieldset {
        border: 0;
        padding: 0;
        margin: 0;
        min-width: 0;
        display: grid;
        gap: 1rem;
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
        gap: 1rem;
      }
      .line {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
      .line > label,
      .line > div {
        flex: 1;
        min-width: min(100%, 200px);
      }
      .row {
        padding: 0.9rem 0;
        border-top: 1px solid #dce3e8;
        overflow-wrap: anywhere;
      }
      .panel {
        min-width: 0;
        display: grid;
        gap: 1rem;
      }
      h2,
      p {
        margin: 0;
      }
      input,
      select,
      textarea {
        width: 100%;
        min-width: 0;
      }
      .preview {
        max-height: 20rem;
        overflow: auto;
      }
      a {
        overflow-wrap: anywhere;
      }
    `,
  ],
  template: ` @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="alert success" role="status">{{ message() }}</p>
    }
    @if (busy()) {
      <p role="status">Procesando…</p>
    }
    @if (published()) {
      <a class="button secondary" [routerLink]="['/piezas', published()]"
        >Ver producto publicado</a
      >
    }
    @if (!quick) {<a class="button secondary" routerLink="/admin/visibilidad">Visibilidad, revisiones y exclusiones</a>}
    <fieldset [disabled]="busy()">
      <section class="panel">
        <div class="line">
          <label>Enlace del producto
            <input type="url" placeholder="https://tienda.cl/producto/…"
              [ngModel]="draft.url" (ngModelChange)="resetUrl($event)"
              (paste)="pasteUrl($event)" (keydown.enter)="preview()" />
          </label>
          <button class="button" [disabled]="!draft.url" (click)="preview()">Leer ficha</button>
        </div>
        <small class="muted">Al pegar el enlace se detecta la tienda. Si es nueva se registra oculta, pendiente de revisión. Revisa los campos antes de guardar.</small>
        @if (editing) {<div class="line"><strong>Editando · {{draft.name}}</strong><button class="button secondary" (click)="resetUrl('')">Nuevo producto</button></div>}
      </section>
      <section class="panel">
        <div class="line">
          <label
            >Tienda
            <select [ngModel]="shop.id" (ngModelChange)="choose($event)">
              <option value="">{{quick?'Todas las tiendas':'Nueva tienda'}}</option>
              @for (s of stores; track s.id) {
                <option [value]="s.id" [disabled]="s.excluded_at || s.rights_status==='rejected'">
                  {{ s.name }} · {{ s.total }} fichas
                  {{ s.excluded_at ? '· Excluida' : s.rights_status==='rejected' ? '· Restringida' : s.active ? '' : '· Pausada' }}
                </option>
              }
            </select></label
          >
          <button class="button secondary" (click)="creating=true;choose('')">
            Nueva tienda
          </button>
        </div>
        @if (!quick || (!shop.id && creating)) {
          <div class="fields">
            <label>Nombre<input [(ngModel)]="shop.name" /></label>
            <label
              >Sitio de origen<input
                type="url"
                placeholder="https://www.tienda.cl"
                [disabled]="!!shop.id"
                [(ngModel)]="shop.origin"
            /></label>
          </div>
          <label>Ubicaciones verificadas, una por línea (comuna | ciudad)
            <textarea [(ngModel)]="locations" placeholder="Quinta Normal | Santiago"></textarea>
          </label>
          <div class="line">
            <button class="button" (click)="save(shop.active)">
              Guardar tienda
            </button>
          </div>
        }
      </section>
      <p class="muted">Solo cargas por solicitud. Las tiendas nuevas quedan ocultas.
        <a routerLink="/admin/visibilidad" target="_blank" rel="noopener">Revisar condiciones y visibilidad ↗</a>
      </p>
      @if(shop.id && shop.rights_status!=='authorized'){
        <p>Registra una revisión favorable y vuelve a presionar Leer ficha para continuar con este enlace.</p>
      }
      @if (quick && shop.id && !shop.active) {
        <p class="muted">
          Tienda oculta. Guardar el producto no activa la tienda.
        </p>
      }
      @if (shop.id && shop.rights_status==='authorized') {
        <section class="panel">
          @if (quick) {
            <h2>Ficha del producto</h2>
          } @else {
            <div class="line">
              <button
                class="button"
                [class.secondary]="bulk"
                (click)="bulk = false"
              >
                Por URL
              </button>
              <button
                class="button"
                [class.secondary]="!bulk"
                (click)="bulk = true"
              >
                Importación masiva
              </button>
            </div>
          }
          @if (!bulk) {
            @if(draft.referenceUrl){
              <div class="line"><img width="76" height="76" [src]="draft.referenceUrl" alt="Imagen referencial" /><small>Imagen referencial de Trovio</small></div>
            }
            @if(draft.stock){<p>Disponibilidad · {{unavailable()?'Agotado':draft.stock==='InStock'?'Disponible':draft.stock}}</p>}
            <p class="muted">Completa los datos faltantes. Verifica los años, la referencia y el precio en la ficha original.</p>
            <div class="fields">
              <label
                >Nombre del repuesto<input [(ngModel)]="draft.name"
              /></label>
              <label
                >Precio CLP<input
                  type="number"
                  min="1"
                  [(ngModel)]="draft.price"
              /></label>
              <label
                >SKU de la tienda<input [(ngModel)]="draft.sku" maxlength="100"
              /></label>
              @if (shop.photos_enabled) { <label
                >URL de fotos autorizadas (separa con |)<input
                  [(ngModel)]="draft.imageUrl"
              /></label> } @else { <p class="muted">Fotos desactivadas para esta tienda.</p> }
              <label
                >Referencia o código OEM<input [(ngModel)]="draft.partNumber"
              /></label>
              <label
                >Condición<select [(ngModel)]="draft.condition">
                  <option value="sin_informar">Sin informar</option>
                  <option value="nuevo">Nuevo</option>
                  <option value="buen_estado">Buen estado</option>
                  <option value="con_detalles">Con detalles</option>
                  <option value="para_reparar">Para reparar</option>
                  <option value="en_desarme">En desarme</option>
                </select></label
              >
              <label>Marca del vehículo<input [(ngModel)]="draft.make" /></label
              ><label>Modelos separados por coma<input [(ngModel)]="draft.model" /></label>
              <label>Años o rangos<input placeholder="2014-2018, 2020" [(ngModel)]="draft.years" /></label>
              <label>Marca del repuesto<input [(ngModel)]="draft.partBrand" /></label>
            </div>
          } @else {
            <h2>Importar CSV o JSON</h2>
            <p>
              Hasta 5.000 productos de la tienda seleccionada. Usa las columnas
              de la plantilla o un arreglo JSON con las mismas claves. Incluye
              url y name en cada fila. Precio en pesos enteros. Usa sku para la
              referencia de la tienda. Usa nombres descriptivos y datos verificables.
              No incluyas fotos ni descripciones del vendedor. Cada lote se guarda por separado.
            </p>
            <a
              class="text-link"
              download="trovio-externos.csv"
              href="data:text/csv;charset=utf-8,url,name,price,condition,partNumber,make,model,year,sku,years,partBrand%0A"
              >Descargar plantilla CSV</a
            >
            <label
              >Archivo<input
                type="file"
                accept=".csv,.json"
                (change)="file($event)"
            /></label>
            @if (rows.length) {
              <p>
                {{ rows.length }} filas · Vista previa de las primeras
                {{ rows.slice(0, 20).length }}
              </p>
              <div class="preview">
                @for (row of rows.slice(0, 20); track $index) {
                  <div class="row">
                    <strong>{{ $index + 1 }}. {{ row.name }}</strong> ·
                    {{ row.price || 'Sin precio' }}
                    <p>{{ row.url }}</p>
                  </div>
                }
              </div>
            }
          }
          @if (quick) {
            <p class="muted">
              Completa el nombre y el precio. @if(shop.photos_enabled){ Incluye al menos una foto autorizada del dominio de la tienda. } Solo publica productos disponibles.
            </p>
            @if (draft.name) {
              <div class="row">
                <div class="line">
                  @for (photo of photosForPreview(); track photo) {
                    <img
                      [src]="photo"
                      width="88"
                      height="88"
                      style="object-fit:contain"
                      referrerpolicy="no-referrer"
                      (error)="fallback($event)"
                      alt="Foto del repuesto"
                    />
                  }
                </div>
                <strong>{{ draft.name }}</strong> ·
                {{ draft.price || 'Sin precio' }} CLP · {{ shop.name }}
                @if (draft.stock) {
                  <p>
                    Disponibilidad en origen ·
                    {{
                      unavailable()
                        ? 'Agotado. No se puede publicar.'
                        : draft.stock === 'InStock'
                          ? 'Disponible'
                          : draft.stock
                    }}
                  </p>
                }
              </div>
            }
          } @else {
            <p class="muted">
              @if(shop.photos_enabled){ Al guardar, Trovio buscará hasta seis fotos por ficha. } Mantén esta
              pestaña abierta hasta finalizar la carga.
            </p>
            <p class="muted">
              Las URL existentes se actualizan con los datos enviados, incluidos
              los campos vacíos. Las fichas nuevas se publican si la tienda está
              activa.
            </p>
          }
          <div>
            <button
              class="button"
              [disabled]="
                quick
                  ? unavailable() ||
                    !draft.name?.trim() ||
                    !draft.url ||
                    !(draft.price > 0) ||
                    (shop.photos_enabled && !draft.imageUrl?.trim())
                  : bulk
                    ? !rows.length
                    : !draft.name || !draft.url
              "
              (click)="publish()"
            >
              {{
                bulk
                  ? 'Importar ' + rows.length + ' productos'
                  : editing ? 'Guardar cambios' : quick && shop.active ? 'Publicar producto' : 'Guardar producto'
              }}
            </button>
          </div>
        </section>
      }
      @if (shop.id || quick) {
          <section class="panel">
            <h2>{{quick ? 'Productos indexados' : 'Productos de '+shop.name}}</h2>
            <div class="line"><label>Buscar por nombre, tienda, SKU o referencia<input [(ngModel)]="search" (keydown.enter)="page(0)" type="search" /></label><button class="button secondary" (click)="page(0)">Buscar</button></div>
            @for (p of products.slice(0, 50); track p.id) {
              <div class="line row">
                @if (
                  p.active &&
                  shop.active && shop.photos_enabled &&
                  (p.details.imageUrls?.length || p.details.photos?.length)
                ) {
                  <img
                    width="68"
                    height="68"
                    loading="lazy"
                    style="object-fit:contain"
                    [src]="
                      p.details.imageUrls?.[0] ||
                      '/api/auto/external-photos/' +
                        p.details.photos[0] +
                        '/thumb'
                    "
                    referrerpolicy="no-referrer"
                    (error)="fallback($event)"
                    [alt]="p.name"
                  />
                }
                <div>
                  @if(quick){<p>{{p.shop}}</p>}
                  @if(!p.active){<small>Retirado</small>}
                  @if (p.review) {
                    <p class="pill">{{ p.review }}</p>
                  }
                  @if (p.sold_out) {
                    <p>Agotado en origen</p>
                  }
                  @if (p.checked_at) {
                    <p class="muted">
                      Comprobado el {{ p.checked_at | date: 'dd/MM HH:mm' }}
                    </p>
                  }
                  <strong>{{ p.name }}</strong> · {{ p.price || 'Sin precio'
                  }}<br />
                  <a
                    class="text-link"
                    target="_blank"
                    rel="noopener noreferrer"
                    [href]="p.url"
                    >Ficha original ↗</a>
                  <details (toggle)="hist.open && showHistory(p.id)" #hist>
                    <summary>Historial de precios</summary>
                    @if(history()[p.id]; as rows){
                      @for (r of rows; track $index) {
                        <p>{{r.changed_at | date:'dd/MM/yyyy HH:mm'}} · {{r.old_price ?? '—'}} → {{r.new_price ?? '—'}} CLP
                          @if(r.source_url){ <a [href]="r.source_url" target="_blank" rel="noopener noreferrer">Fuente ↗</a> }
                        </p>
                      } @empty { <p>Sin registros previos.</p> }
                    }
                  </details>
                </div>
                @if (shop.photos_enabled) { @if (p.details.photos?.length) {
                  <button class="button secondary" (click)="convert(p.id)">
                    Verificar y sustituir copias por URL
                  </button>
                }
                <button class="button secondary" (click)="photos(p)">
                  {{
                    p.details.imageUrls?.length || p.details.photos?.length
                      ? 'Actualizar fotos (' +
                        (p.details.imageUrls?.length ||
                          p.details.photos.length) +
                        ')'
                      : 'Buscar fotos'
                  }}
                </button>
                } <button class="button secondary" [disabled]="!editable(p)" (click)="openProduct(p)">
                  Editar
                </button>
                <button class="button secondary" [disabled]="!editable(p)" (click)="toggle(p)">
                  {{ p.active ? 'Retirar' : 'Restaurar' }}
                </button>
              </div>
            } @empty {
              <p class="muted">Todavía no hay productos en esta tienda.</p>
            }
            <div class="line">
              @if (offset) {
                <button class="button secondary" (click)="page(offset - 50)">
                  Anterior
                </button>
              }
              @if (products.length > 50) {
                <button class="button secondary" (click)="page(offset + 50)">
                  Siguiente
                </button>
              }
            </div>
          </section>
      }
    </fieldset>`,
})
export class ExternalAdmin {
  @Input() quick = false;
  search='';
  creating=false;
  editing='';
  editable(p:any){return this.stores.some(shop=>shop.id===p.store_id && !shop.excluded_at && shop.rights_status==='authorized');}
  openProduct(p:any){
    this.run(async()=>{
      await this.select(p.store_id);
      this.edit(p);
      window.scrollTo(0,0);
    });
  }
  published = signal('');
  unavailable() {
    return /^(outofstock|soldout|discontinued)$/i.test(this.draft.stock || '');
  }
  photosForPreview(): string[] {
    if (!this.shop.photos_enabled) return [];
    return [
      ...new Set<string>(
        (this.draft.imageUrl || '').split('|').map((v: string) => v.trim()),
      ),
    ]
      .slice(0, 6)
      .filter((v) => {
        try {
          const u = new URL(v);
          return (
            u.protocol === 'https:' &&
            !u.username &&
            !u.password &&
            u.origin === this.shop.origin
          );
        } catch {
          return false;
        }
      });
  }
  client = inject(AutoClient);
  busy = signal(false);
  error = signal('');
  message = signal('');
  history=signal<Record<string,any[]>>({});
  showHistory(id:string){
    this.run(async()=>{
      const data=await this.api('history',{id});
      this.history.update(all=>({...all,[id]:data}));
    });
  }
  stores: any[] = [];
  products: any[] = [];
  rows: any[] = [];
  shop: any = { id: '', active: false };
  draft: any = { condition: 'sin_informar' };
  bulk = false;
  offset = 0;
  ngOnInit() {
    this.run(() => this.refresh(''));
  }
  api(action: string, data: any = {}) {
    return this.client.request(
      '/admin/external',
      'POST',
      { ...data, action },
      true,
    );
  }
  async run(fn: () => Promise<void>) {
    if (this.busy()) return;
    this.published.set('');
    this.error.set('');
    this.message.set('');
    this.busy.set(true);
    try {
      await fn();
    } catch (e) {
      this.error.set(errorText(e));
      if (this.quick) window.scrollTo(0, 0);
    } finally {
      this.busy.set(false);
    }
  }
  async refresh(id: string) {
    this.stores=await this.api('list');
    await this.select(id);
  }
  locations='';
  async select(id: string) {
    this.editing='';
    this.bulk=false;
    this.shop = {
      ...(this.stores.find((s) => s.id === id) ?? { id: '', active: false }),
    };
    this.locations=(this.shop.locations||[]).map((v:any)=>[v.commune,v.city].join(' | ')).join('\n');
    this.history.set({});
    this.products = [];
    this.rows = [];
    this.draft = { url: '', condition: 'sin_informar' };
    this.offset = 0;
    if (id || this.quick) await this.inventory(0);
  }
  choose(id: string) {
    this.run(() => this.select(id));
  }
  async inventory(offset: number) {
    this.products = await this.api('inventory', {
      storeId: this.quick ? null : this.shop.id, search:this.search,
      offset,
    });
    this.offset = offset;
  }
  page(offset: number) {
    this.run(() => this.inventory(offset));
  }
  save(active: boolean) {
    this.run(async () => {
      const locations=this.locations.split('\n').filter(v=>v.trim()).map(v=>{const [commune,city]=v.split('|').map(t=>t.trim());return {commune,city}});
      const saved = await this.api('store', { ...this.shop, active,locations });
      await this.refresh(saved.id);
      this.message.set('Tienda guardada.');
    });
  }
  resetUrl(url: string) {
    this.editing='';
    this.published.set('');
    this.message.set('');
    this.draft={url:url.trim(),condition:'sin_informar'};
  }
  pasteUrl(event:ClipboardEvent){
    const link=event.clipboardData?.getData('text/plain')?.trim();
    if(!link || this.busy())return;
    event.preventDefault();
    this.resetUrl(link);
    this.preview();
  }
  preview() {
    const input=this.draft.url?.trim();
    if(!input)return;
    this.run(async () => {
      const match=await this.api('resolveUrl',{url:input});
      await this.refresh(match.storeId);
      this.resetUrl(match.url);
      if(this.shop.rights_status!=='authorized'){
        this.message.set((match.created?'Tienda registrada y oculta · ':'Revisión pendiente · ')+this.shop.name);
        return;
      }
      if(match.existing){
        this.edit(match.existing);
        this.message.set('El producto ya existe. Puedes editarlo sin crear un duplicado.');
        return;
      }
      this.draft=await this.api('preview',{storeId:match.storeId,url:match.url});
      this.message.set('Ficha leída · '+this.shop.name+'. Revisa los datos antes de guardar.');
    });
  }
  edit(p: any) {
    this.editing=p.id;
    this.bulk = false;
    this.draft = {
      url: p.url,
      name: p.name,
      price: p.price,
      condition: p.condition,
      make: p.vehicle_make,
      model: p.vehicle_model,
      years: p.details.years?.join(', ') || p.vehicle_year?.toString(),
      partBrand:p.details.partBrand,
      partNumber: p.part_number,
      sku: p.seller_sku,
      imageUrl: p.details.imageUrls?.join('|'),
      description: p.details.description,
    };
  }
  toggle(p: any) {
    this.run(async () => {
      await this.api('visibility', { id: p.id, active: !p.active });
      await this.inventory(this.offset);
    });
  }
  file(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.rows = [];
    this.run(async () => {
      if (file.size > 12_000_000)
        throw new ClientError('El archivo supera los 12 MB.');
      try {
        const body = (await file.text()).replace(/^\uFEFF/, '');
        const rows = file.name.toLowerCase().endsWith('.json')
          ? JSON.parse(body)
          : (await import('csv-parse/browser/esm/sync')).parse(body, {
              columns: true,
              trim: true,
              skip_empty_lines: true,
              delimiter: body.split('\n')[0].includes(';') ? ';' : ',',
            });
        if (
          !Array.isArray(rows) ||
          !rows.length ||
          rows.length > 5000 ||
          rows.some(
            (r) =>
              typeof r?.name !== 'string' ||
              !r.name.trim() ||
              typeof r.url !== 'string' ||
              new URL(r.url).origin !== this.shop.origin,
          )
        )
          throw Error();
        const seen = new Set<string>(),
          skus = new Set<string>();
        for (const [i, r] of rows.entries()) {
          const link = new URL(r.url);
          link.hash = '';
          for (const key of Array.from(link.searchParams.keys()))
            if (/^(utm_.*|fbclid|gclid)$/i.test(key))
              link.searchParams.delete(key);
          const sku = String(r.sku || '')
            .trim()
            .toLowerCase();
          if (seen.has(link.href) || (sku && skus.has(sku)))
            throw new ClientError(
              'Fila ' + (i + 1) + '. URL o SKU repetido en el archivo.',
            );
          seen.add(link.href);
          skus.add(sku);
          const images = r.imageUrl
            ? r.imageUrl.split('|')
            : (r.imageUrls ?? []);
          if (
            !Array.isArray(images) ||
            images.length > 6 ||
            images.some((v) => new URL(v).origin !== this.shop.origin)
          )
            throw Error();
        }
        this.rows = rows;
      } catch (e) {
        if (e instanceof ClientError) throw e;
        throw new ClientError(
          'Revisa el formato, el límite de 5.000 filas y los campos name y url del dominio seleccionado.',
        );
      }
    });
  }
  convert(id: string) {
    this.run(async () => {
      const { links } = await this.api('legacyLinks', { id });
      try {
        await Promise.all(
          links.map(async (link: string) => {
            const image = new Image();
            image.referrerPolicy = 'no-referrer';
            image.src = link;
            await image.decode();
            if (image.naturalWidth < 100 || image.naturalHeight < 100)
              throw Error();
          }),
        );
      } catch {
        throw new ClientError(
          'La tienda no permite cargar todas las fotos. Se mantienen las copias locales.',
        );
      }
      const result = await this.api('convertLinks', { id, links });
      await this.inventory(this.offset);
      this.message.set(
        'Copias sustituidas por enlaces verificados: ' + result.count,
      );
    });
  }
  photos(product: { id: string }) {
    this.run(async () => {
      const result = await this.api('photos', { id: product.id });
      await this.inventory(this.offset);
      this.message.set(
        result.count
          ? 'Fotos guardadas: ' + result.count
          : 'No se encontraron fotos utilizables. Se conservaron las anteriores.',
      );
    });
  }
  fallback(event: Event) {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/assets/externa-sin-foto.svg'))
      img.src = '/assets/externa-sin-foto.svg';
  }
  publish() {
    this.run(async () => {
      if(!this.bulk){
        const action=this.editing?'updateProduct':this.shop.active&&this.quick?'publish':'createProduct';
        const result=await this.api(action,{id:this.editing,storeId:this.shop.id,rows:[this.draft]});
        await this.refresh(this.shop.id);
        if(action==='publish')this.published.set(result.ids[0]);
        this.message.set(action==='updateProduct'?'Cambios guardados.':this.shop.active?'Producto guardado.':'Producto guardado en la tienda oculta.');
        window.scrollTo(0,0);
        return;
      }
      const rows = this.bulk ? this.rows : [this.draft];
      let saved = 0,
        missing = 0;
      while (saved < rows.length) {
        let batch = rows.slice(saved, saved + 100);
        while (
          batch.length > 1 &&
          new Blob([JSON.stringify(batch)]).size > 220000
        )
          batch = batch.slice(0, Math.ceil(batch.length / 2));
        this.message.set(
          'Guardados ' +
            saved +
            ' de ' +
            rows.length +
            '. Procesando desde la fila ' +
            (saved + 1) +
            '.',
        );
        const result = await this.api('import', {
          storeId: this.shop.id,
          rows: batch,
        });
        saved += batch.length;
        for (const [index, id] of result.ids.entries()) {
          if (!this.shop.photos_enabled || batch[index].imageUrl || batch[index].imageUrls?.length) continue;
          this.message.set(
            'Guardados ' +
              saved +
              ' de ' +
              rows.length +
              '. Buscando imágenes de la fila ' +
              (saved - batch.length + index + 1) +
              '.',
          );
          try {
            if (!(await this.api('photos', { id })).count) missing++;
          } catch {
            missing++;
          }
        }
      }
      await this.refresh(this.shop.id);
      this.message.set(
        'Productos guardados: ' +
          saved +
          '.' +
          (missing
            ? ' Sin fotos nuevas: ' +
              missing +
              '. Puedes reintentar desde la lista.'
            : ''),
      );
    });
  }
}

@Component({
  standalone: true,
  imports: [RouterLink, ExternalAdmin],
  template: `<section class="container section">
    <a routerLink="/admin" class="text-link">← Administración</a>
    <h1>Productos indexados</h1>
    <p>
      Agrega un producto por enlace o busca una ficha para editarla, retirarla o restaurarla.
    </p>
    <external-admin [quick]="true" />
  </section>`,
})
export class AdminPublish {}
