import { BreakpointObserver } from "@angular/cdk/layout";
import { BehaviorSubject } from "rxjs";
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { it, expect, vi } from 'vitest';
import { AutoClient } from './client';
import { ExternalAdmin } from './external-admin';

for (const quick of [true, false]) {
  it(
    'resolves pasted URLs before reading a reviewed store, quick=' + quick,
    async () => {
      const url = 'https://shop.test/filtro';
      const shop = {
        id: '1',
        name: 'Shop',
        active: false,
        rights_status: 'pending',
      };
      const calls: string[] = [];
      const request = async (_: string, method: string, b: any) => {
        calls.push(b.action);
        if (b.action === 'storePage') return {page:0,count:1,shops:[shop]};
        if (b.action === 'inventoryPage') return {rows:[],total:0,offset:0};
        if (b.action === 'resolveUrl') return { url, storeId: '1' };
        if (b.action === 'preview')
          return {
            url,
            name: 'Filtro',
            price: 5000,
            model: 'Yaris',
            images: [],
          };
        throw Error(b.action);
      };
      TestBed.configureTestingModule({
        imports: [ExternalAdmin],
        providers: [
          provideRouter([]),
          { provide: AutoClient, useValue: { request } },
        ],
      });
      const fixture = TestBed.createComponent(ExternalAdmin);
      fixture.componentRef.setInput('quick', quick);
      fixture.detectChanges();
      const page = fixture.componentInstance;
      const idle = async () => {
        await vi.waitFor(() => expect(page.busy()).toBe(false));
        fixture.detectChanges();
      };
      await idle();
      const paste = () => {
        const event = new Event('paste', { cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: () => url },
        });
        fixture.nativeElement
          .querySelector('input[type=url]')
          .dispatchEvent(event);
      };
      paste();
      await idle();
      expect(page.shop.id).toBe(shop.id);
      expect(calls).not.toContain('preview');
      shop.rights_status = 'authorized';
      paste();
      await idle();
      expect(page.draft.model).toBe('Yaris');
      expect(page.draft.price).toBe(5000);
      expect(calls.at(-1)).toBe('preview');
      expect(page.shop.active).toBe(false);
    },
  );
}

it('keeps the selected shop, query and page when reviewing a single row',async()=>{
  const row={id:'p1',store_id:'s1',name:'Filtro',price:1000,active:true,editable:true};
  const request=vi.fn(async (_:string,method:string,b:any)=>{
    if(b.action==='storePage')return {shops:[{id:'s1',name:'Tienda',rights_status:'authorized'}],count:1,page:0};
    if(b.action==='inventoryPage')return {rows:[row],offset:b.offset,total:21};
    if(b.action==='reviewProduct')return {price:1200,stockVerified:true};
    throw Error(b.action);
  });
  TestBed.configureTestingModule({imports:[ExternalAdmin],providers:[provideRouter([]),{provide:AutoClient,useValue:{request}}]});
  const fixture=TestBed.createComponent(ExternalAdmin);
  const panel=fixture.componentInstance;
  const idle=async()=>{await vi.waitFor(()=>expect(panel.busy()).toBe(false));fixture.detectChanges();};
  fixture.detectChanges();
  await idle();
  panel.choose('s1');
  await idle();
  panel.search='Filtro';
  panel.find();
  await idle();
  panel.page(20);
  await idle();
  expect(request.mock.calls.at(-1)?.[2]).toMatchObject({storeId:'s1',search:'Filtro',offset:20,size:20});
  fixture.nativeElement.querySelector('tbody button.check').click();
  await idle();
  expect(request.mock.calls.at(-1)?.[2]).toEqual({action:'reviewProduct',id:'p1'});
  expect(panel.offset).toBe(20);
  expect(panel.products[0].price).toBe(1200);
});

it('keeps the options, review status and empty rows aligned when switching layouts', async () => {
  const viewport = new BehaviorSubject({ matches: true });
  const row = { id: 'p1', name: 'Filtro de aceite', active: true, editable: true, details: {} };
  const request = vi.fn(async (_: string, method: string, b: any) =>
    b.action === 'storePage' ? { shops: [], count: 0, page: 0 } : { rows: [row], total: 1, offset: 0 },
  );
  TestBed.configureTestingModule({
    imports: [ExternalAdmin],
    providers: [
      provideRouter([]),
      { provide: AutoClient, useValue: { request } },
      { provide: BreakpointObserver, useValue: { observe: () => viewport } },
    ],
  });
  const f = TestBed.createComponent(ExternalAdmin);
  f.detectChanges();
  await vi.waitFor(() => expect(f.componentInstance.busy()).toBe(false));
  f.componentInstance.products = [row];
  f.componentInstance.resultId = row.id;
  f.detectChanges();
  const table = f.nativeElement.querySelector('table');
  const button = table.querySelector('button[aria-expanded]');
  const calls = request.mock.calls.length;
  button.click();
  for (const matches of [true, false, true]) {
    viewport.next({ matches });
    f.detectChanges();
    const count = matches ? 3 : 4;
    expect(table.rows[0].cells.length).toBe(count);
    expect(table.rows[1].cells.length).toBe(count);
    expect(table.rows[2].cells[0].colSpan).toBe(count);
    expect(table.rows[3].cells[0].colSpan).toBe(count);
    expect(table.rows[2].textContent).toContain('Editar');
    expect(table.rows[2].textContent).toContain('Retirar');
  }
  button.click();
  f.detectChanges();
  expect(table.querySelector('.row-options')).toBeNull();
  expect(request.mock.calls.length).toBe(calls);
  f.componentInstance.products = [];
  f.detectChanges();
  expect(table.rows[1].cells[0].colSpan).toBe(3);
});
