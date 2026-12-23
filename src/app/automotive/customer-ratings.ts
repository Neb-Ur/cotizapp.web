import { CommonModule } from '@angular/common';
import { Component, inject, Input, OnChanges, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AutoClient } from './client';
import { AsyncPage } from './shared';

@Component({
  selector: 'customer-ratings',
  imports: [CommonModule, FormsModule, RouterLink],
  styles: `
    :host{display:block;grid-column:1/-1;min-width:0;margin-block:1rem;overflow-wrap:anywhere}
    article,form{display:grid;gap:.75rem;padding-block:1rem;border-top:1px solid #ccd5d6}
    label{display:block} textarea,select,input[type=file]{width:100%;max-width:100%;box-sizing:border-box}
    img{display:block;max-width:100%;max-height:24rem;object-fit:contain}
    .actions{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
    .score{color:#865000;font-weight:700} summary{cursor:pointer;font-weight:600;padding:.75rem 0}
    p,h2{margin:.3rem 0}button{max-width:100%;white-space:normal}
  `,
  template: `
    <h2>{{scope==='mine'?'Mis reseñas':scope==='admin'?'Moderación de reseñas':'Reseñas del negocio'}}</h2>
    @if(scope==='admin') {
      <div class="actions"><button [disabled]="busy()" (click)="load(1,false)">Pendientes y apelaciones</button>
      <button [disabled]="busy()" (click)="load(1,true)">Historial</button></div>
      <h3>{{history?'Historial':'Pendientes y apelaciones'}}</h3>
    }
    @if(scope==='public') {
      @if(result()?.total){<p class="score">★ {{result().average}} / 5 · {{result().total}} reseña(s)</p>}
      @if(!client.user()) {<a routerLink="/login" [queryParams]="{next:router.url}">Ingresar para escribir una reseña</a>}
      @else if(client.profile()?.store?.id!==store) {
        <details #composer><summary>Escribir reseña</summary>
          <form (ngSubmit)="send(composer)">
            <label>Experiencia declarada<select name="type" [(ngModel)]="experience"><option>Atención</option><option>Compra</option></select></label>
            <label>Puntaje<select required name="stars" [(ngModel)]="stars"><option [ngValue]="0">Selecciona tu nota</option>
              @for(score of [5,4,3,2,1];track score){<option [ngValue]="score">{{score}} de 5</option>}
            </select></label>
            <label>Comentario público (30 a 1500 caracteres)<textarea required minlength="30" maxlength="1500" rows="4" name="body" [(ngModel)]="body"></textarea></label>
            <label>Foto obligatoria de tu experiencia<input type="file" required accept="image/jpeg,image/png,image/webp" (change)="selectPhoto($event)" /></label>
            <small>Oculta rostros, patentes y datos personales. Sin foto puedes <a routerLink="/contacto">contactar a soporte</a>.</small>
            @if(photo()){<img [src]="photo()" alt="Vista previa de la evidencia" />
              <label><input type="checkbox" name="consent" [(ngModel)]="consent" /> Autorizo publicar esta foto de la pieza. No contiene documentos ni chats.</label>
              <strong>{{consent?'Foto sujeta a aprobación':'Foto privada para moderación'}}</strong>}
            <label><input required type="checkbox" name="confirmed" [(ngModel)]="confirmed" /> Es mi experiencia y tengo permiso para usar la foto.</label>
            <small>Al aprobarse, reemplazará tu nota anterior para este negocio.</small>
            <button [disabled]="busy() || !confirmed || !stars || !photo() || body.trim().length<30">Enviar a revisión</button>
          </form>
        </details>
      }
    }
    @if(error()){<p class="alert" role="alert">{{error()}}</p><button (click)="load(page)">Actualizar</button>}
    @if(notice()){<p role="status" class="alert success">{{notice()}}</p>}
    @if(result(); as data){
      @for(item of data.items;track item.id){
        <article>
          <strong>{{item.business_name}} · <span class="score">★ {{item.stars}} / 5</span></strong>
          <small>{{item.experience}} declarada · {{item.created_at | date:'dd/MM/yyyy'}} @if(scope!=='public'){ · {{item.state}} · {{item.id.slice(0,8)}} }</small>
          <p>{{item.body}}</p>
          @if(item.photo){<img loading="lazy" [src]="'data:image/jpeg;base64,'+item.photo" alt="Foto de la experiencia" />}
          @if(item.appeal){<p><b>Apelación {{item.resolved_at?'cerrada':'pendiente'}}:</b> {{item.appeal}}</p>}
          @if(item.decision){<p>Decisión: {{item.decision}}</p>}
          @if(scope==='mine' && ['pendiente','publicada'].includes(item.state)){
            <button [disabled]="busy()" (click)="change(item,'withdraw')">Retirar reseña</button>
          }
          @if(scope==='seller' && !item.appeal && item.state==='publicada'){
            <details><summary>Apelar reseña</summary>
              <label>Mensaje privado al administrador<textarea rows="3" maxlength="1000" [(ngModel)]="item.reason"></textarea></label>
              <button [disabled]="busy() || !(item.reason?.trim()?.length>=10)" (click)="change(item,'appeal')">Enviar apelación</button>
            </details>
          }
          @if(scope==='admin' && ['pendiente','publicada'].includes(item.state)){
            @if(item.state==='pendiente'){
              @if(item.consent){<label><input type="checkbox" [(ngModel)]="item.publishPhoto" /> Publicar foto revisada sin datos personales</label>}
              @else {<strong>Solo evidencia privada</strong>}
            }
            <label>Motivo visible para las partes (mínimo 10 caracteres salvo aprobación)<textarea maxlength="1000" [(ngModel)]="item.reason"></textarea></label>
            <div class="actions">
              @if(item.state==='pendiente'){
                <button [disabled]="busy()" (click)="change(item,'approve')">Publicar</button>
                <button [disabled]="busy()" (click)="change(item,'reject')">Rechazar</button>
              }@else{
                @if(item.appeal && !item.resolved_at){<button [disabled]="busy()" (click)="change(item,'keep')">Mantener publicada</button>}
                <button [disabled]="busy()" (click)="change(item,'hide')">Ocultar reseña</button>
              }
            </div>
          }
        </article>
      }@empty{<p>{{scope==='admin'?'No hay casos en esta bandeja.':'Sin reseñas'}}</p>}
      <div class="actions">
        @if(page>1){<button [disabled]="busy()" (click)="load(page-1)">Anterior</button>}
        @if(data.more){<button [disabled]="busy()" (click)="load(page+1)">Siguiente</button>}
      </div>
    }
  `,
})
export class CustomerRatings extends AsyncPage implements OnChanges {
  @Input() scope: 'public'|'admin'|'seller'|'mine' = 'public';
  @Input() store = '';
  client = inject(AutoClient);
  router = inject(Router);
  result = signal<any>(null);
  photo = signal('');
  experience = 'Atención';
  body = '';
  stars = 0;
  confirmed = false;
  consent = false;
  history = false;
  page = 1;
  ngOnChanges(){
    if(typeof window!=='undefined') this.load(1);
  }
  load(page:number,history=this.history){
    return this.task(async()=>{
      const path = {public:'/ratings',mine:'/ratings/mine',seller:'/inventory/ratings',admin:'/admin/ratings'}[this.scope];
      const params = new URLSearchParams({store:this.store,page:String(page),history:history?'1':'0'});
      const data = await this.client.request(path+'?'+params,'GET',undefined,this.scope!=='public');
      this.history = history;
      this.page = page;
      this.result.set(data);
    });
  }
  selectPhoto(event: Event){
    const file = (event.target as HTMLInputElement).files?.[0];
    this.photo.set('');
    this.consent=false;
    if(!file) return;
    return this.task(async()=>{
      if(file.size>10000000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Usa JPG, PNG o WebP de hasta 10 MB.');
      const bitmap=await createImageBitmap(file);
      try {
        const canvas=document.createElement('canvas');
        const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.round(bitmap.width*scale);
        canvas.height=Math.round(bitmap.height*scale);
        canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(const quality of [0.85,0.7,0.55,0.4]){
          const url=canvas.toDataURL('image/jpeg',quality);
          if(url.length<=240000){this.photo.set(url);return;}
        }
        throw new Error('Usa una imagen más pequeña.');
      } finally {bitmap.close();}
    });
  }
  send(composer: HTMLDetailsElement){
    return this.task(async()=>{
      const response=await this.client.request('/ratings','POST',{store:this.store,stars:this.stars,experience:this.experience,
        body:this.body,confirmed:this.confirmed,consent:this.consent,photo:this.photo().split(',')[1]},true);
      this.notice.set(`En revisión · ${response.id.slice(0,8)}. Consulta el estado en Mi cuenta.`);
      this.body='';this.stars=0;this.confirmed=false;this.consent=false;this.photo.set('');
      composer.open=false;
      composer.querySelector('form')?.reset();
    });
  }
  async change(item:any,action:string){
    if(action==='withdraw' && !confirm('¿Retirar tu reseña?')) return;
    await this.task(async()=>{
      await this.client.request((this.scope==='admin'?'/admin':'')+'/ratings/'+item.id,'POST',{
        action,reason:item.reason,publishPhoto:item.publishPhoto},true);
    });
    if(!this.error()){
      await this.load(1);
      this.notice.set(action==='appeal'?'Apelación enviada al administrador.':'Reseña actualizada.');
    }
  }
}