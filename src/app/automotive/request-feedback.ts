import { Component, Input, inject } from '@angular/core';
import { RequestActivity } from './request-activity';

@Component({
  selector: 'app-request-feedback',
  standalone: true,
  template: `@if (!suppressed && (activity.pending() || initializing)) {
    <div
      class="request-feedback"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span class="request-spinner" aria-hidden="true"></span>
      <span>{{
        activity.pending() ? activity.message() : 'Preparando sesión…'
      }}</span>
    </div>
    <div class="request-progress" aria-hidden="true"></div>
  }`,
})
export class RequestFeedback {
  @Input() initializing = false;
  @Input() suppressed = false;
  activity = inject(RequestActivity);
}
