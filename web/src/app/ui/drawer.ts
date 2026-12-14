import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, input, output, viewChild } from '@angular/core';
import { Icon } from '../core/icon';

/**
 * Panneau latéral modal (dialog natif) : focus piégé dans le panneau, fermeture par Échap,
 * clic sur le fond ou bouton, retour du focus à l'élément d'origine.
 */
@Component({
  selector: 'app-drawer',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg class="drawer" [attr.aria-labelledby]="idTitre" (cancel)="$event.preventDefault(); close.emit()" (click)="clicFond($event)">
      <div class="drawer-header">
        <div class="min-w-0">
          @if (surtitre()) { <div class="eyebrow">{{ surtitre() }}</div> }
          <h2 [id]="idTitre" class="text-lg break-words" [class.font-mono]="titreMono()">{{ titre() }}</h2>
          @if (description()) { <p class="card-sub">{{ description() }}</p> }
        </div>
        <div class="flex flex-none gap-1">
          <ng-content select="[drawer-actions]" />
          <button type="button" class="btn btn-ghost btn-icon" (click)="close.emit()" [attr.aria-label]="'Fermer : ' + titre()">
            <app-icon name="x" />
          </button>
        </div>
      </div>
      <ng-content select="[drawer-progress]" />
      <div class="drawer-body"><ng-content /></div>
    </dialog>
  `,
})
export class Drawer implements AfterViewInit, OnDestroy {
  private static seq = 0;
  titre = input.required<string>();
  surtitre = input('');
  description = input('');
  titreMono = input(false);
  close = output<void>();

  readonly idTitre = `drawer-titre-${++Drawer.seq}`;
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  ngAfterViewInit() { this.dlg().nativeElement.showModal(); }
  ngOnDestroy() { const el = this.dlg().nativeElement; if (el.open) el.close(); }

  clicFond(ev: MouseEvent) {
    if (ev.target === this.dlg().nativeElement) this.close.emit();
  }
}
