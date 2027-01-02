import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { it,expect,vi,afterEach } from 'vitest';
import { Campaigns,AdvertisingPage } from './advertising';
import { AdManager } from './ad-manager';
import { AutoClient } from './client';
import { analyticsVersion } from './traffic-pages';

afterEach(()=>{localStorage.removeItem('trovio.analytics');TestBed.resetTestingModule();});

it('keeps the commercial entry available, rotates and batches only consented interactions',async()=>{
  const request=vi.fn().mockResolvedValue({slides:[{id:'house-ads'},{id:'house-parts'}],seconds:6,link:true});
  TestBed.configureTestingModule({imports:[Campaigns],providers:[provideRouter([]),{provide:AutoClient,useValue:{request,profile:()=>null}}]});
  const f=TestBed.createComponent(Campaigns);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  const c=f.componentInstance;
  expect(f.nativeElement.querySelector('.controls a').getAttribute('href')).toBe('/publicidad');
  c.clicked();
  expect(request).toHaveBeenCalledTimes(1);
  c.next(1);
  expect(c.current().id).toBe('house-parts');
  localStorage.setItem('trovio.analytics',analyticsVersion);
  c.clicked();c.clicked();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][2].rows).toEqual([{id:'house-parts',view:true,click:true}]);
});

it('sends prospects to WhatsApp without a payment or sign-up form',()=>{
  TestBed.configureTestingModule({imports:[AdvertisingPage],providers:[provideRouter([])]});
  const f=TestBed.createComponent(AdvertisingPage);
  f.detectChanges();
  expect(f.nativeElement.querySelector('.intro a').href).toMatch(/^https:\/\/wa.me\//);
  expect(f.nativeElement.querySelector('form')).toBeNull();
});

it('renews a paid campaign as a new unpaid draft without copying confirmation',async()=>{
 const request=vi.fn().mockResolvedValue({stats:{today:'2027-01-01'},settings:{},rows:[],own:[],total:0});
 TestBed.configureTestingModule({imports:[AdManager],providers:[provideRouter([]),{provide:AutoClient,useValue:{request}}]});
 const f=TestBed.createComponent(AdManager);
 f.detectChanges();await f.whenStable();f.detectChanges();
 const c=f.componentInstance;
 c.edit({id:'original',confirmed_at:new Date(),enabled:true,data:{company:'Test',payment:'transfer',amount:42000}},true);
 f.detectChanges();
 expect(c.draft.payment).toBe('pending');
 expect(c.draft.enabled).toBe(false);
 expect(c.draft.id).toBeUndefined();
 expect(c.draft.confirmed_at).toBeUndefined();
 expect(c.draft.amount).toBe(42000);
});
