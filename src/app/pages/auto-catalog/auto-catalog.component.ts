import { isPlatformBrowser, CurrencyPipe } from '@angular/common';
import { Component, inject, OnInit, PLATFORM_ID, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientService } from '../../core/services/api-client.service';
import { AUTO_PART_SYSTEMS } from '../../../../functions/src/domain/auto-parts';
import { offerConditionLabel } from '../../../../functions/src/domain/offer-condition';

interface CatalogPart {
  id: string;
  name: string;
  partNumber: string;
  description: string;
  price: number;
  stock: number;
  condition: string;
  imageUrl: string | null;
  photoUrl: string | null;
  make: string;
  model: string;
  year: number;
  engine: string;
  storeName: string;
  commune: string | null;
  city: string | null;
  phone: string | null;
}

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, CurrencyPipe],
  templateUrl: './auto-catalog.component.html',
  styleUrl: './auto-catalog.component.scss'
})
export class AutoCatalogComponent implements OnInit {
  private readonly api = inject(ApiClientService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platform = inject(PLATFORM_ID);
  protected readonly systems = AUTO_PART_SYSTEMS;
  protected readonly conditionLabel = offerConditionLabel;
  protected readonly items = signal<CatalogPart[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly hasMore = signal(false);
  protected q = '';
  protected system = '';
  protected year: number | null = null;
  protected page = 1;
  protected readonly lastYear = new Date().getFullYear() + 1;
  private requestId = 0;

  ngOnInit() {
    if (!isPlatformBrowser(this.platform)) return;
    this.route.queryParamMap.subscribe(params => {
      this.q = params.get('q') ?? '';
      this.system = params.get('system') ?? '';
      this.year = params.has('year') ? Number(params.get('year')) : null;
      this.page = Number(params.get('page') ?? 1);
      void this.load();
    });
  }

  protected search(page = 1) {
    return this.router.navigate(['/repuestos'], {queryParams: {
      q: this.q.trim() || null, year: this.year, system: this.system || null, page: page === 1 ? null : page
    }});
  }

  protected async load() {
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.api.get<{items: CatalogPart[]; hasMore: boolean}>('/repuestos/catalogo', false, {
        q: this.q, system: this.system, year: this.year ?? undefined, page: this.page
      });
      if (requestId !== this.requestId) return;
      this.items.set(result.items);
      this.hasMore.set(result.hasMore);
    } catch {
      if (requestId === this.requestId) this.failed.set(true);
    } finally {
      if (requestId === this.requestId) this.loading.set(false);
    }
  }

  protected phoneLink(phone: string | null) {
    const digits = phone?.trim().replace(/[^+\d]/g, '');
    return digits && /^\+?\d{8,15}$/.test(digits) ? 'tel:' + digits : null;
  }
}
