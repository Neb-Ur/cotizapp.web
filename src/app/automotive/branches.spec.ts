import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { AutoClient } from './client';
import { BranchPage } from './branches';

it('shows a shared card at zero and only saves units to the selected branch', async () => {
  const context = { id: 'store', branch_id: 'south', role: 'vendedor', name: 'Sur' };
  const request = vi.fn(async (path: string) => {
    if (path === '/inventory/contexts') return [context];
    if (path.startsWith('/inventory/branches?'))
      return [{ id: 'south', name: 'Sur', status: 'active' }];
    if (path.startsWith('/inventory/stock?'))
      return [{ id: 'part', name: 'Radiador', origin_branch: 'north', revision: 1, offers: null }];
    if (path === '/inventory/parts/part/offers') return { saved: true };
    throw new Error(path);
  });
  TestBed.configureTestingModule({
    imports: [BranchPage],
    providers: [{ provide: AutoClient, useValue: {
      user: () => ({ uid: 'worker' }), loadConfig: async () => {}, request,
    }}],
  });
  const fixture = TestBed.createComponent(BranchPage);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('0 unidades');
    expect(fixture.nativeElement.textContent).not.toContain('Editar ficha');
    const [card] = page.parts;
    expect(card.rows).toMatchObject([{branchId:'south',stock:0,enabled:false}]);
    await page.save(card);
    expect(confirm).not.toHaveBeenCalled();
    Object.assign(card.rows[0], {enabled:true,stock:3});
    await page.save(card);
    expect(request).toHaveBeenCalledWith('/inventory/parts/part/offers','PATCH',
      expect.objectContaining({ offers: [expect.objectContaining({
        branchId:'south',revision:0,stock:3,
      })] }),true);
  } finally {
    confirm.mockRestore();
    localStorage.removeItem('trovio.sede.worker');
  }
});
