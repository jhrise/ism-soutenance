import { ChangeDetectionStrategy, Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';
import { Icon } from './icon';

export interface ConfirmOptions {
  titre: string;
  message: string;
  confirmer: string;
  /** Action irréversible : bouton rouge. */
  danger?: boolean;
}

interface Demande extends ConfirmOptions { resoudre: (ok: boolean) => void; }

/** Confirmation des actions destructrices, via une boîte de dialogue modale unique. */
@Injectable({ providedIn: 'root' })
export class Confirm {
  readonly demande = signal<Demande | null>(null);

  demander(options: ConfirmOptions): Promise<boolean> {
    this.demande()?.resoudre(false);
    return new Promise(resoudre => this.demande.set({ ...options, resoudre }));
  }

  repondre(ok: boolean): void {
    const d = this.demande();
    this.demande.set(null);
    d?.resoudre(ok);
  }
}

@Component({
  selector: 'app-confirm-host',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg class="modal" aria-labelledby="confirm-titre" aria-describedby="confirm-message"
            (cancel)="$event.preventDefault(); confirm.repondre(false)" (click)="clicFond($event)">
      @if (confirm.demande(); as d) {
        <div class="flex gap-3 p-5">
          <span class="grid size-9 flex-none place-items-center rounded-full"
                [class]="d.danger ? 'bg-danger-subtle text-danger' : 'bg-primary-subtle text-primary'">
            <app-icon [name]="d.danger ? 'trash' : 'help'" [size]="17" />
          </span>
          <div class="min-w-0">
            <h2 id="confirm-titre" class="text-md">{{ d.titre }}</h2>
            <p id="confirm-message" class="mt-1 text-sm text-muted">{{ d.message }}</p>
          </div>
        </div>
        <div class="flex justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">
          <button type="button" class="btn" (click)="confirm.repondre(false)" autofocus>Annuler</button>
          <button type="button" class="btn" [class.btn-danger]="d.danger" [class.btn-primary]="!d.danger"
                  (click)="confirm.repondre(true)">{{ d.confirmer }}</button>
        </div>
      }
    </dialog>
  `,
})
export class ConfirmHost {
  confirm = inject(Confirm);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.confirm.demande() && !el.open) el.showModal();
      else if (!this.confirm.demande() && el.open) el.close();
    });
  }

  clicFond(ev: MouseEvent) {
    if (ev.target === this.dlg().nativeElement) this.confirm.repondre(false);
  }
}
