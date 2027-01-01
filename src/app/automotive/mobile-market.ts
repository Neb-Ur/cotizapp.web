import { ViewChild, ElementRef, Component, Injectable, inject, signal, DestroyRef } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { UiIcon } from './ui-icon';
import { slug, AutoClient } from './client';

type Favorite = {id:string;name:string};
const key='trovio.favorites.v1';
@Injectable({providedIn:'root'})
export class MobileMarket {
  readonly mobile=signal(false);
  readonly saved=signal<Favorite[]>([]);
  readonly warning=signal('');
  dialog?:HTMLDialogElement;
  readonly mode=signal<'ai'|'saved'>('ai');
  constructor(){
    const destroy=inject(DestroyRef);
    if(typeof window==='undefined')return;
    const media=window.matchMedia?.('(max-width: 650px)');
    if(media){
      const sync=()=>{this.mobile.set(media.matches);if(!media.matches)this.dialog?.close();};
      sync();
      media.addEventListener?.('change',sync);
      destroy.onDestroy(()=>media.removeEventListener?.('change',sync));
    }
    try{
      const data=JSON.parse(localStorage.getItem(key)||'[]');
      if(Array.isArray(data))this.saved.set(data.filter(v=>typeof v?.id==='string'&&typeof v.name==='string'));
    }catch{}
  }
  has(id:string){return this.saved().some(v=>v.id===id);}
  toggle({id,name}:Favorite){
    const list=this.has(id)?this.saved().filter(v=>v.id!==id):[{id,name},...this.saved()];
    this.saved.set(list);
    try{localStorage.setItem(key,JSON.stringify(list));this.warning.set('');}
    catch{this.warning.set('Solo se guardarán durante esta sesión.');}
  }
  open(mode:'ai'|'saved'){
    this.mode.set(mode);
    this.dialog?.showModal();
  }
}

@Component({
  selector:'market-navigation',
  imports:[UiIcon,RouterLink,RouterLinkActive],
  template:`
    <nav class="market-nav" aria-label="Navegación móvil">
      <a routerLink="/" routerLinkActive="chosen" [routerLinkActiveOptions]="{exact:true}" ariaCurrentWhenActive="page"><tv-icon name="home"/>Inicio</a>
      <a routerLink="/buscar" routerLinkActive="chosen" ariaCurrentWhenActive="page"><tv-icon name="search"/>Buscar</a>
      <button (click)="market.open('ai')"><tv-icon name="spark"/>Asistente</button>
      <a routerLink="/negocios" routerLinkActive="chosen" ariaCurrentWhenActive="page"><tv-icon name="shop"/>Negocios</a>
      <a [routerLink]="client.user()?'/cuenta':'/login'" routerLinkActive="chosen" ariaCurrentWhenActive="page"><tv-icon name="account"/>Cuenta</a>
    </nav>
    <dialog #sheet class="market-sheet" aria-labelledby="market-title" (click)="$event.target===sheet ? sheet.close() : null">
      <div class="sheet-body">
        <div class="market-heading">
          <h2 id="market-title">{{market.mode()==='ai'?'✧ Búsqueda IA':'Mis favoritos'}}</h2>
          <button aria-label="Cerrar" (click)="sheet.close()"><tv-icon name="close"/></button>
        </div>
        @if(market.mode()==='ai'){
          <strong class="demo-tag">Demostración · Próximamente</strong>
          <p>Así podrás describir lo que buscas. Este ejemplo usa filtros predefinidos.</p>
          <blockquote>Busco pastillas de freno para un Kia Rio 2018 por menos de $40.000.</blockquote>
          <div class="demo-chips">@for(tag of ['Pastillas','Kia Rio','2018','Hasta $39.999'];track tag){<span>{{tag}}</span>}</div>
          <a class="button" routerLink="/buscar" [queryParams]="{q:'pastillas',make:'Kia',model:'Rio',year:2018,maxPrice:39999}" (click)="sheet.close()">Probar ejemplo en el catálogo</a>
        }@else{
          <p>{{market.warning()||'Guardados en este navegador.'}}</p>
          @for(p of market.saved();track p.id){
            <div class="saved-row"><a [routerLink]="['/piezas',p.id,slug(p.name)]" (click)="sheet.close()">{{p.name}}</a>
              <button [attr.aria-label]="'Quitar '+p.name" (click)="market.toggle(p)"><tv-icon name="close"/></button>
            </div>
          }@empty{<p>Presiona el corazón de un repuesto para guardarlo aquí.</p>}
        }
      </div>
    </dialog>
  `
})
export class MarketNavigation {
  market=inject(MobileMarket);
  client=inject(AutoClient);
  slug=slug;
  @ViewChild('sheet',{static:true}) sheet!:ElementRef<HTMLDialogElement>;
  ngOnInit(){this.market.dialog=this.sheet.nativeElement;}
  ngOnDestroy(){this.market.dialog=undefined;}
}
