import { Component } from '@angular/core';

@Component({
  selector: 'page-placeholder',
  standalone: true,
  template: `
    <div role="status" aria-label="Cargando contenido" class="container">
      <div aria-hidden="true">
        <div class="skeleton-block title"></div>
        <div class="rail"></div>
        <div class="layout">
          @for (rows of [[1, 2], [1, 2, 3, 4]]; track $index) {
            <div class="panel">
              <div class="skeleton-block heading"></div>
              @for (row of rows; track row) {
                <div class="row">
                  <div class="skeleton-block icon"></div>
                  <div class="skeleton-block line"></div>
                </div>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: 100vh;
        min-height: 100dvh;
      }
      .container {
        padding-block: 32px;
      }
      .title {
        height: 23px;
        width: min(64%, 280px);
        margin-bottom: 24px;
      }
      .rail {
        height: 6px;
        border-radius: 6px;
        background: #dfe9ec;
        overflow: hidden;
        margin-bottom: 20px;
      }
      .rail::after {
        content: '';
        display: block;
        width: 34%;
        height: 100%;
        background: #239b83;
        border-radius: inherit;
        animation: slide 1.6s ease-in-out infinite alternate;
      }
      @keyframes slide {
        to {
          transform: translateX(195%);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .rail::after {
          animation: none;
        }
      }
      .layout {
        display: grid;
        grid-template-columns: 2fr 3fr;
        gap: 20px;
        align-items: start;
      }
      .panel {
        margin: 0;
        padding: 20px;
      }
      .heading {
        height: 18px;
        width: 48%;
        margin-bottom: 10px;
      }
      .row {
        display: flex;
        gap: 14px;
        align-items: center;
        padding: 14px 0;
      }
      .row + .row {
        border-top: 1px solid #edf2f4;
      }
      .icon {
        width: 32px;
        height: 32px;
        border-radius: 9px;
      }
      .line {
        height: 13px;
        width: 62%;
      }
      .row:nth-child(odd) .line {
        width: 44%;
      }
      @media (max-width: 819px) {
        .container {
          padding: 24px 14px;
        }
        .layout {
          grid-template-columns: 1fr;
          gap: 12px;
        }
        .panel {
          padding: 16px;
        }
        .row {
          padding: 10px 0;
        }
      }
    `,
  ],
})
export class PagePlaceholder {}
