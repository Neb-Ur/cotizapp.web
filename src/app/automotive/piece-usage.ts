import { Component, input, model } from '@angular/core';

@Component({
  selector: 'piece-usage',
  standalone: true,
  styles: [':host { display: block; min-width: 0; }'],
  template: `
    <label>Historial de uso
      <select #field [value]="usage() || ''" [disabled]="disabled()"
        (change)="usage.set(field.value)">
        <option value="">Sin informar</option>
        <option>Nueva</option>
        <option>Usada</option>
        <option>Refaccionada</option>
      </select>
    </label>
  `,
})
export class PieceUsage {
  usage = model<string>();
  disabled = input(false);
}
