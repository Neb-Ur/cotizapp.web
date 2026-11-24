import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiClientService } from '../../core/services/api-client.service';
import { StoreOnboardingComponent } from '../../shared/components/store-onboarding/store-onboarding.component';
import { AuthService } from '../../core/services/auth.service';
import { AUTO_PART_CONDITIONS, AUTO_PART_SYSTEMS, DONOR_SYSTEMS, FREE_AUTO_PARTS_LIMIT, type AutoDonorInput, type AutoPartInput } from '../../../../functions/src/domain/auto-parts';
import { offerConditionLabel } from '../../../../functions/src/domain/offer-condition';

type InventoryPart = Omit<AutoPartInput, 'price'> & { price: number | null; imageUrl?: string | null };
type InventoryVehicle = Omit<AutoDonorInput, 'parts'> & { parts: InventoryPart[] };
interface Inventory { vehicles: InventoryVehicle[]; limit: number; publicPhone: string; }

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StoreOnboardingComponent],
  templateUrl: './auto-inventory.component.html',
  styleUrl: './auto-inventory.component.scss'
})
export class AutoInventoryComponent {
  private readonly api = inject(ApiClientService);
  private readonly auth = inject(AuthService);
  protected readonly storeId = this.auth.currentUser()?.ferreteriaId;
  protected readonly eligible = this.auth.currentUser()?.businessType === 'desarmaduria' && !!this.storeId;
  private readonly path = '/desarmadurias/' + encodeURIComponent(this.storeId ?? '') + '/inventario';
  protected readonly systems = AUTO_PART_SYSTEMS;
  protected readonly conditions = AUTO_PART_CONDITIONS;
  protected readonly conditionLabel = offerConditionLabel;
  protected readonly lastYear = new Date().getFullYear() + 1;
  protected readonly vehicles = signal<InventoryVehicle[]>([]);
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly needsAgreement = signal(false);
  protected limit = FREE_AUTO_PARTS_LIMIT;
  protected draft: InventoryVehicle | null = null;
  protected phone = '';
  protected system = AUTO_PART_SYSTEMS[0];

  protected onboardingReady = false;

  protected finishOnboarding() {
    if (this.onboardingReady) return;
    this.onboardingReady = true;
    void this.reload();
  }

  protected async reload() {
    this.busy.set(true);
    this.error.set('');
    try {
      this.incorporate(await this.api.get<Inventory>(this.path, true));
      this.ready.set(true);
    } catch (error) { this.showError(error, 'No pudimos cargar el inventario.'); }
    finally { this.busy.set(false); }
  }

  protected get total(): number { return this.vehicles().reduce((sum, vehicle) => sum + vehicle.parts.length, 0); }
  protected get suggestions(): string[] { return DONOR_SYSTEMS[this.system] ?? []; }
  protected hasPartNamed(name: string): boolean { return this.draft?.parts.some(part => part.name === name) ?? false; }
  protected get remaining(): number {
    const saved = this.vehicles().find(vehicle => vehicle.id === this.draft?.id)?.parts.length ?? 0;
    return this.limit - this.total + saved - (this.draft?.parts.length ?? 0);
  }

  protected open(vehicle?: InventoryVehicle) {
    this.notice.set('');
    this.error.set('');
    this.draft = vehicle ? structuredClone(vehicle) : {
      id: crypto.randomUUID(), revision: 0, make: '', model: '', year: new Date().getFullYear(),
      engine: '', internalCode: '', parts: []
    };
  }

  protected add(name = '') {
    if (!this.draft || this.remaining <= 0) return;
    this.draft.parts.push({
      id: crypto.randomUUID(), name, system: this.system, price: null, stock: 1, condition: 'usado',
      partNumber: '', description: '', published: true
    });
  }

  protected remove(part: InventoryPart) {
    if (this.draft) this.draft.parts = this.draft.parts.filter(item => item.id !== part.id);
  }

  protected async save() {
    const draft = this.draft;
    if (!draft || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      this.incorporate(await this.api.put<Inventory>(this.path + '/vehiculos/' + draft.id, draft, true));
      const saved = this.vehicles().find(vehicle => vehicle.id === draft.id);
      this.draft = saved ? structuredClone(saved) : null;
      this.notice.set('Vehículo y repuestos guardados.');
    } catch (error) { this.showError(error, 'No pudimos guardar el vehículo y sus repuestos.'); }
    finally { this.busy.set(false); }
  }

  protected isSaved(part: InventoryPart): boolean {
    return !!this.vehicles().find(vehicle => vehicle.id === this.draft?.id)?.parts.some(item => item.id === part.id);
  }

  protected async changePhoto(part: InventoryPart, event?: Event) {
    const input = event?.target as HTMLInputElement | undefined;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if ((event && !file) || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    const path = this.path + '/piezas/' + part.id + '/foto';
    try {
      const result = file
        ? await this.api.uploadImage<{ imageUrl: string }>(path, file)
        : await this.api.delete<{ imageUrl: null }>(path, true);
      part.imageUrl = result.imageUrl;
      this.vehicles.update(vehicles => vehicles.map(vehicle => ({
        ...vehicle, parts: vehicle.parts.map(item => item.id === part.id ? {...item, imageUrl: result.imageUrl} : item)
      })));
      this.notice.set(file ? 'Foto guardada.' : 'Foto eliminada.');
    } catch (error) { this.showError(error, 'No pudimos actualizar la foto.'); }
    finally { this.busy.set(false); }
  }

  protected async savePhone() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const result = await this.api.patch<{publicPhone: string}>(this.path + '/contacto', {phone: this.phone}, true);
      this.phone = result.publicPhone;
      this.notice.set('Teléfono de contacto guardado.');
    } catch (error) { this.showError(error, 'No pudimos guardar el teléfono.'); }
    finally { this.busy.set(false); }
  }

  private incorporate(inventory: Inventory) {
    this.vehicles.set(inventory.vehicles);
    this.limit = inventory.limit;
    this.phone = inventory.publicPhone;
  }

  private showError(error: unknown, fallback: string) {
    const response = (error as {error?: {error?: {code?: string; message?: string}}})?.error?.error;
    this.needsAgreement.set(response?.code === 'STORE_AGREEMENT_REQUIRED');
    this.error.set(response?.message || fallback);
  }
}
