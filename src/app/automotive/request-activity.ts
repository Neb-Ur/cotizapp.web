import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class RequestActivity {
  private nextId = 0;
  private operations = signal<
    { id: number; label: string; priority: number }[]
  >([]);
  readonly pending = computed(() => this.operations().length > 0);
  readonly message = computed(
    () =>
      this.operations().reduce(
        (best, operation) =>
          operation.priority >= best.priority ? operation : best,
        { label: 'Procesando tu solicitud…', priority: -1 },
      ).label,
  );
  begin(label = 'Procesando tu solicitud…', priority = 0) {
    const id = ++this.nextId;
    this.operations.update((items) => [...items, { id, label, priority }]);
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      this.operations.update((items) => items.filter((item) => item.id !== id));
    };
  }
  async run<T>(
    label: string,
    action: () => Promise<T>,
    priority = 1,
  ): Promise<T> {
    const finish = this.begin(label, priority);
    try {
      return await action();
    } finally {
      finish();
    }
  }
}
