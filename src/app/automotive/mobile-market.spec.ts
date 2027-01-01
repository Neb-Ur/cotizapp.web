import {TestBed} from '@angular/core/testing';
import {provideRouter,ActivatedRoute,Router} from '@angular/router';
import {of} from 'rxjs';
import {expect,it,vi} from 'vitest';
import {MobileMarket,MarketNavigation} from './mobile-market';
import {CatalogPage} from './catalog';
import {AutoClient} from './client';

it('bookmarks links locally without storing mutable prices or photos',()=>{
  const market=TestBed.inject(MobileMarket);
  const part={id:'piece-1',name:'Alternador',price:45000,media:['photo']};
  market.toggle(part);
  expect(market.has(part.id)).toBe(true);
  expect(market.saved()[0]).toEqual({id:part.id,name:part.name});
  market.toggle(part);
  expect(market.has(part.id)).toBe(false);
});

it('keeps the assistant a static example with a link to the normal search',()=>{
  const request=vi.fn();
  TestBed.configureTestingModule({imports:[MarketNavigation],providers:[
    provideRouter([]),{provide:AutoClient,useValue:{request,user:()=>null}}
  ]});
  const fixture=TestBed.createComponent(MarketNavigation);
  fixture.detectChanges();
  const root=fixture.nativeElement;
  root.querySelector('dialog').showModal=vi.fn();
  root.querySelector('nav button').click();
  fixture.detectChanges();
  expect(root.querySelector('dialog').textContent).toContain('Demostración');
  expect(root.querySelector('dialog a').href).toContain('maxPrice=39999');
  expect(request).not.toHaveBeenCalled();
});

it('opens the mobile vehicle panel and submits its filters with the selected category',async()=>{
  const api={
    config:()=>({makes:['Toyota'],vehicles:[{make:'Toyota',model:'Yaris'}]}),
    ready:async()=>{},profile:()=>null,user:()=>null,loadConfig:async()=>{},event:vi.fn(),
    request:vi.fn().mockResolvedValue({items:[],donors:[],total:0,totalPages:0})
  };
  TestBed.configureTestingModule({imports:[CatalogPage],providers:[
    provideRouter([]),{provide:AutoClient,useValue:api},
    {provide:ActivatedRoute,useValue:{snapshot:{routeConfig:{path:'buscar'}},queryParams:of({category:'Frenos'})}}
  ]});
  TestBed.inject(MobileMarket).mobile.set(true);
  const navigate=vi.spyOn(TestBed.inject(Router),'navigate').mockResolvedValue(true);
  const fixture=TestBed.createComponent(CatalogPage);
  fixture.detectChanges();
  await fixture.whenStable();
  const root=fixture.nativeElement;
  const panel=root.querySelector('dialog');
  panel.showModal=vi.fn();
  panel.close=vi.fn();
  root.querySelector('.market-filters button:nth-child(2)').click();
  fixture.detectChanges();
  fixture.componentInstance.setMake('Toyota');
  fixture.componentInstance.filters.model='Yaris';
  fixture.detectChanges();
  root.querySelector('.sheet-actions .button').click();
  expect(navigate).toHaveBeenCalledWith(['/buscar'],expect.objectContaining({
    queryParams:expect.objectContaining({make:'Toyota',model:'Yaris',category:'Frenos',page:1})
  }));
});
