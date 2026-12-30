import { Component, Input, Output, EventEmitter, signal } from '@angular/core';
export interface BusinessLocation {
  latitude: number;
  longitude: number;
}
export function mapsUrl(
  profile: { location?: BusinessLocation | null; address?: string },
  commune = '',
  city = '',
  region = '',
) {
  const point = profile?.location;
  const gps =
    point &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.latitude) <= 90 &&
    Math.abs(point.longitude) <= 180;
  const query = gps
    ? `${point.latitude},${point.longitude}`
    : profile?.address?.trim()
      ? [profile.address, commune, city, region, 'Chile']
          .filter(Boolean)
          .join(', ')
      : '';
  return query
    ? 'https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent(query)
    : '';
}
@Component({
  selector: 'business-location-input',
  standalone: true,
  template: ` <div class="gps-picker">
    <button
      type="button"
      class="button secondary"
      [disabled]="locating()"
      (click)="capture()"
    >
      <img src="/assets/icons/map-pin.svg" alt="" class="contact-icon" />
      {{ locating() ? 'Obteniendo ubicación…' : 'Usar mi ubicación GPS' }}
    </button>
    <p class="muted">
      Puedes registrarte sin GPS. Para solicitar el sello de negocio verificado,
      captura el punto desde el local. Después del registro, contacta a Trovio para agregar o cambiar el GPS.
      Solo se guarda el punto elegido.
    </p>
    @if (location) {
      <p role="status">Punto GPS seleccionado. @if (accuracy()) {
        Precisión estimada de {{ accuracy() }} m. Revisa el mapa y repite la captura si el punto es incorrecto.
      }</p>
      <div class="actions">
        <a [href]="preview()" target="_blank" rel="noopener noreferrer"
          >Revisar punto en Google Maps</a
        >
        <button type="button" class="text-link" (click)="clear()">
          Quitar ubicación GPS
        </button>
      </div>
    }
    @if (error()) {
      <p class="alert error" role="alert">{{ error() }}</p>
    }
  </div>`,
})
export class BusinessLocationInput {
  @Input() location: BusinessLocation | null = null;
  @Output() locationChange = new EventEmitter<BusinessLocation | null>();
  accuracy = signal<number | null>(null);
  locating = signal(false);
  error = signal('');
  preview() {
    return mapsUrl({ location: this.location });
  }
  clear() {
    this.location = null;
    this.locationChange.emit(null);
    this.error.set('');
  }
  capture() {
    if (this.locating()) return;
    this.error.set('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.error.set(
        'Tu navegador no permite usar GPS. Puedes escribir la dirección y solicitar ayuda a Trovio para agregar el GPS.',
      );
      return;
    }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        this.locating.set(false);
        if (
          !Number.isFinite(p.coords.latitude) ||
          !Number.isFinite(p.coords.longitude) ||
          Math.abs(p.coords.latitude) > 90 ||
          Math.abs(p.coords.longitude) > 180
        ) {
          this.error.set(
            'No se pudo obtener un punto válido. Activa el GPS e inténtalo otra vez en el local.',
          );
          return;
        }
        this.accuracy.set(Number.isFinite(p.coords.accuracy) ? Math.ceil(p.coords.accuracy) : null);
        this.location = {
          latitude: Math.round(p.coords.latitude * 1e6) / 1e6,
          longitude: Math.round(p.coords.longitude * 1e6) / 1e6,
        };
        this.locationChange.emit(this.location);
      },
      (e) => {
        this.locating.set(false);
        this.error.set(
          e.code === 1
            ? 'No diste permiso para usar GPS. Puedes escribir la dirección y solicitar ayuda a Trovio para agregar el GPS.'
            : 'No se pudo obtener tu ubicación. Activa el GPS e inténtalo otra vez en el local.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }
}
