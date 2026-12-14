import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { Icon } from './icon';

export type ToastKind = 'success' | 'danger' | 'info' | 'warning';
export interface Toast { id: number; kind: ToastKind; titre: string; message?: string; }

@Injectable({ providedIn: 'root' })
export class Notify {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  show(kind: ToastKind, titre: string, message?: string, dureeMs = 5000): void {
    const id = ++this.seq;
    this.toasts.update(t => [...t, { id, kind, titre, message }].slice(-4));
    if (dureeMs > 0) setTimeout(() => this.dismiss(id), dureeMs);
  }
  success(titre: string, message?: string) { this.show('success', titre, message); }
  info(titre: string, message?: string) { this.show('info', titre, message); }
  warning(titre: string, message?: string) { this.show('warning', titre, message, 7000); }
  error(titre: string, message?: string) { this.show('danger', titre, message, 8000); }
  dismiss(id: number) { this.toasts.update(t => t.filter(x => x.id !== id)); }
}

const ICONS: Record<ToastKind, string> = { success: 'check-circle', danger: 'alert-circle', info: 'info', warning: 'alert' };

@Component({
  selector: 'app-toasts',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" role="region" aria-label="Notifications" aria-live="polite">
      @for (t of notify.toasts(); track t.id) {
        <div class="alert alert-{{ t.kind }} bg-surface shadow-lg" role="status">
          <app-icon [name]="icons[t.kind]" [size]="18" />
          <div class="min-w-0 flex-1">
            <div class="alert-title">{{ t.titre }}</div>
            @if (t.message) { <div class="text-body">{{ t.message }}</div> }
          </div>
          <button class="btn btn-ghost btn-icon btn-sm -mt-1 -mr-2" (click)="notify.dismiss(t.id)" aria-label="Fermer la notification">
            <app-icon name="x" [size]="14" />
          </button>
        </div>
      }
    </div>
  `,
})
export class Toasts {
  notify = inject(Notify);
  icons = ICONS;
}
