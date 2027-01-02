import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { CatalogPager } from './catalog-pager';
import { NgTemplateOutlet, DatePipe } from '@angular/common';
import { Component, inject, signal, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AutoClient, ClientError, errorText } from './client';

@Component({
  selector: 'external-admin',
  imports: [NgTemplateOutlet,CatalogPager, FormsModule, DatePipe, RouterLink],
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
      :host,fieldset{min-width:0;gap:.55rem;grid-template-columns:minmax(0,1fr)}
      catalog-pager{margin:0}
      .tools,.lookup{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap}
      @media(min-width:930px){
        fieldset{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)}
        fieldset>*{grid-column:1/-1}fieldset>.tools{grid-column:1}fieldset>.lookup{grid-column:2;grid-row:1}
      }
      .tools select,.lookup input{flex:1;padding:.55rem;min-height:40px}
      .tools a,.tools button,.lookup button,td button{font:inherit;font-size:.82rem;font-weight:650;border:1px solid #d6e2e6;border-radius:9px;background:white;color:#112f42;padding:.5rem;cursor:pointer}
      .lookup button,.tools button:first-of-type{background:#102f42;color:white}
      .forms:not([hidden]){display:grid;gap:.6rem}
      .sheet{border:1px solid #dbe5eb;border-radius:12px;overflow:hidden}
      table{width:100%;table-layout:fixed;background:white;border-collapse:collapse;font-size:.85rem}
      th,td{text-align:left;padding:.45rem;border-bottom:1px solid #e6eef1;overflow-wrap:anywhere}
      th{background:#e8eff3;font-size:.75rem}
      th:nth-child(2),th.review-date{width:18%}
      th:last-child{width:140px}
      td a{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:650;color:#123649}
      td small{display:block;color:#506375}
      td button{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;min-height:36px}
      td button.check{background:#dcf8ef;color:#065946;margin-right:3px}
      button:disabled{opacity:.55;cursor:default}
      .row-options{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;padding:2px 4px}
      td:has(>.row-options){background:#f5fafb}
      td button[aria-expanded=true]{background:#102f42;color:white}
      @media(max-width:620px){
        .tools select{flex-basis:100%}
        th,td{padding:.35rem .2rem;font-size:.76rem}
        th:nth-child(2){width:23%}th:last-child{width:100px}
        td button{padding:.55rem .29rem;font-size:.73rem}
      }
    `,
  ],
  template: ` @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
    @if (message()) {
      <p class="alert success" role="status">{{ message() }}</p>
    }
    @if (busy() && !checking) {
      <p role="status">Procesando…</p>
    }
    @if (published()) {
      <a class="button secondary" [routerLink]="['/piezas', published()]"
        >Ver producto publicado</a
      >
    }
    <fieldset [disabled]="busy()">
      <div class="tools">
        <select aria-label="Tienda indexada" [ngModel]="shop.id" (ngModelChange)="choose($event)">
          <option value="">Todas las tiendas</option>
          @for(s of stores;track s.id){
            <option [value]="s.id">{{s.name}} · {{s.total}}{{s.excluded_at?' · Excluida':s.active?'':' · Oculta'}}</option>
          }
        </select>
        @if(storeCount>20){
          <button [disabled]="!storePage" (click)="shops(storePage-1)" aria-label="Tiendas anteriores">‹</button>
          <small>{{storePage+1}} / {{ceil(storeCount/20)}}</small>
          <button [disabled]="(storePage+1)*20>=storeCount" (click)="shops(storePage+1)" aria-label="Tiendas siguientes">›</button>
        }
        <button (click)="editor=!editor">{{editor?'Cerrar ficha':'+ Producto'}}</button>
        @if(!quick){<button (click)="settings=!settings">{{settings?'Cerrar':shop.id?'Editar tienda':'+ Tienda'}}</button>}
        <a routerLink="/admin/visibilidad">Visibilidad</a>
      </div>
      <div class="forms" [hidden]="!editor">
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
      </div>
      @if(settings){
        <section class="panel">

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
      </section>}
      @if(editor){<p class="muted">Solo cargas por solicitud. Las tiendas nuevas quedan ocultas.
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
              <div class="line">
                <button [disabled]="!previewPage" (click)="previewPage=previewPage-1">Anterior</button>
                {{rows.length}} filas · Página {{previewPage+1}} de {{ceil(rows.length/20)}}
                <button [disabled]="(previewPage+1)*20>=rows.length" (click)="previewPage=previewPage+1">Siguiente</button>
              </div>
              <div class="preview">
                @for (row of rows.slice(previewPage*20, (previewPage+1)*20); track $index) {
                  <div class="row">
                    <strong>{{previewPage*20+$index+1}}. {{ row.name }}</strong> ·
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
      }
      <div class="lookup">
        <input aria-label="Buscar productos" placeholder="Nombre, SKU o referencia" type="search" [(ngModel)]="search" (keydown.enter)="find()" />
        <button (click)="find()">Buscar</button>
      </div>
      @if(shop.id && shop.rights_status!=='authorized'){
        <small>Para revisar fichas, comprueba los permisos en Visibilidad.</small>
      }
      <ng-template #pager let-top>

        <catalog-pager [top]="top" [page]="offset/size+1" [size]="size" [total]="total" [last]="last" [count]="products.length"
          (move)="page(($event-1)*size)" (changeSize)="page(0,$event)" />
      </ng-template>
      <ng-container *ngTemplateOutlet="pager; context: {$implicit:true}"/>
      <div class="sheet">
      <table aria-label="Productos indexados">
        <thead><tr><th>Producto ↗</th><th>Precio</th>@if(!compact()){<th class="review-date">Revisión</th>}<th>Acciones</th></tr></thead>
        <tbody>
        @for(p of products;track p.id){
          <tr>
            <td><a target="_blank" rel="noopener noreferrer" [href]="p.url" [title]="p.name">{{p.name}}</a>
              <small>@if(!shop.id){ {{p.shop}} · }{{p.seller_sku || p.part_number}}</small>
              @if(!p.active){<small>Retirado</small>} @if(p.review){<small>{{p.review}}</small>}
            </td>
            <td>{{p.price?'$'+(+p.price).toLocaleString('es-CL'):'—'}}
              @if(p.sold_out){<small>Agotado</small>}
              @if(compact()){<small>{{p.checked_at | date:'dd/MM HH:mm'}}</small>}
            </td>
            @if(!compact()){<td>{{(p.checked_at | date:'dd/MM HH:mm') || 'Pendiente'}}</td>}
            <td><button class="check" [disabled]="!editable(p)" (click)="review(p)">{{checking===p.id?'Leyendo…':'Revisar'}}</button>
              <button [attr.aria-label]="'Opciones de '+p.name" [attr.aria-expanded]="expanded===p.id" (click)="expanded=expanded===p.id?'':p.id">•••</button>
            </td>
          </tr>
          @if(expanded===p.id){<tr><td [attr.colspan]="compact()?3:4"><div class="row-options">
            <button [disabled]="!editable(p)" (click)="openProduct(p)">Editar</button>
            <button [disabled]="!editable(p)" (click)="toggle(p)">{{p.active?'Retirar':'Restaurar'}}</button>
            @if(shop.photos_enabled){
              <button (click)="photos(p)">Actualizar fotos</button>
              @if(p.details.photos?.length){<button (click)="convert(p.id)">Sustituir copias por URL</button>}
            }
          </div></td></tr>}
          @if(resultId===p.id){<tr><td [attr.colspan]="compact()?3:4" role="status">{{result}}</td></tr>}
        } @empty {<tr><td [attr.colspan]="compact()?3:4">Sin productos para esta búsqueda.</td></tr>}
        </tbody>
      </table></div>
      @if(last>1){<ng-container *ngTemplateOutlet="pager; context: {$implicit:false}"/>}
    </fieldset>`,
})
export class ExternalAdmin {
  // Keep header, product and full-width rows on the same column grid when rotating.
  readonly compact = toSignal(
    inject(BreakpointObserver).observe('(max-width: 620px)').pipe(map(state => state.matches)),
    { initialValue: false },
  );
  @Input() quick = false;
  editor=false;
  settings=false;
  size=20;
  total=0;
  expanded='';
  checking='';
  resultId='';
  result='';
  query='';
  get last(){return Math.max(1,Math.ceil(this.total/this.size));}
  find(){this.query=this.search.trim();this.page(0);}
  review(p:any){
    this.run(async()=>{
      this.checking=p.id;
      this.resultId='';
      try{
        const row=await this.api('reviewProduct',{id:p.id});
        Object.assign(p,row);
        this.result=row.stockVerified?'Precio y disponibilidad revisados.':'Precio actualizado. Disponibilidad sin confirmar.';
      }catch(e){this.result=errorText(e);}
      finally{this.checking='';this.resultId=p.id;}
    });
  }
  search='';
  previewPage=0;
  storePage=0;
  storeCount=0;
  ceil=Math.ceil;
  async readStores(page:number,id:string){
    const result=await this.api('storePage',{page,id,picker:true});
    this.storePage=result.page;
    this.storeCount=result.count;
    this.stores=result.shops;
  }
  shops(page:number){this.run(()=>this.readStores(page,this.shop.id));}
  editing='';
  editable(p:any){return p.editable===true;}
  openProduct(p:any){
    this.run(async()=>{
      await this.refresh(p.store_id);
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
  stores: any[] = [];
  products: any[] = [];
  rows: any[] = [];
  shop: any = { id: '', active: false };
  draft: any = { condition: 'sin_informar' };
  bulk = false;
  offset = 0;
  ngOnInit() {
    this.editor=this.quick;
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
    await this.readStores(this.storePage,id);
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
    this.products = [];
    this.rows = [];
    this.draft = { url: '', condition: 'sin_informar' };
    this.offset = 0;
    this.search=this.query='';
    await this.inventory(0);
  }
  choose(id: string) {
    this.settings=false;this.editor=this.quick;
    this.run(() => this.select(id));
  }
  async inventory(offset:number,size=this.size){
    const data=await this.api('inventoryPage',{storeId:this.shop.id||null,search:this.query,offset,size});
    this.products=data.rows;
    this.total=data.total;
    this.offset=data.offset;
    this.size=size;
    this.expanded=this.resultId='';
  }
  page(offset:number,size=this.size){
    this.run(async()=>{
      await this.inventory(offset,size);
      window.scrollTo(0,0);
    });
  }
  save(active: boolean) {
    this.run(async () => {
      const locations=this.locations.split('\n').filter(v=>v.trim()).map(v=>{const [commune,city]=v.split('|').map(t=>t.trim());return {commune,city}});
      const saved = await this.api('store', { ...this.shop, active,locations });
      this.settings=false;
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
    this.editor=true;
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
    this.previewPage=0;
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
        unchanged = 0;
      while (saved < rows.length) {
        let batch = rows.slice(saved, saved + 1000);
        while (
          batch.length > 1 &&
          new Blob([JSON.stringify(batch)]).size > 950000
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
        unchanged += result.unchanged ?? 0;
      }
      await this.refresh(this.shop.id);
      this.message.set(`Procesados: ${saved}. Guardados: ${saved-unchanged}. Sin cambios: ${unchanged}.`);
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
