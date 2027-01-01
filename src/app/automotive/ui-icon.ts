import { Component, Input } from '@angular/core';

const paths = {
  tools:'M4 6h16v14H4zM8 6V3h8v3M4 12h16M8 11v3M16 11v3',
  heart:'M12 21 3 12C-3 4 7 0 12 7 17 0 27 4 21 12Z',
  home:'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  spark:'M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 2V8M16 5H22',
  sort:'M7 21V3M3 7L7 3L11 7M17 3V21M13 17L17 21L21 17',
  support:
    'M4 14v-3a8 8 0 0 1 16 0v4a5 5 0 0 1-5 5h-3M4 11h3v6H5a1 1 0 0 1-1-1zM20 11h-3v6h2',
  account: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 6 0 0 1 16 0v1',
  shop: 'M4 11v10h16V11M3 8l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9 21v-6h6v6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  filter:
    'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  down: 'M6 9l6 6 6-6',
  clear: 'M5 5v5h5M5 10a8 8 0 1 1 0 6',
  close: 'M6 6l12 12M6 18 18 6',
  external:
    'M13 4h7v7M20 4l-10 10M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
};
@Component({
  selector: 'tv-icon',
  standalone: true,
  host: { 'aria-hidden': 'true' },
  styles:
    ':host{display:inline-flex;flex:none;align-self:center}svg{width:var(--icon-size,18px);height:var(--icon-size,18px)}',
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.85"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path [attr.d]="paths[name]" />
  </svg>`,
})
export class UiIcon {
  readonly paths = paths;
  @Input({ required: true }) name!: keyof typeof paths;
}
