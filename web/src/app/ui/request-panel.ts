import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Icon } from '../core/icon';
import { RequestLog } from '../core/request-log';
import { Confirm } from '../core/confirm';
import { Drawer } from './drawer';

/** Journal des échanges avec l'API pendant la session (sans le contenu des réponses). */
@Component({
  selector: 'app-request-panel',
  imports: [Icon, DatePipe, Drawer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titre="Journal des échanges" (close)="close.emit()"
                description="Requêtes envoyées au serveur d'analyse pendant cette session. Chaque ligne porte une référence à transmettre au support en cas de problème.">
      <div class="flex items-center justify-between text-sm">
        <span class="text-muted">{{ log.entries().length }} requête(s) · {{ log.nbErreurs() }} en erreur</span>
        <button class="btn btn-sm" (click)="vider()" [disabled]="!log.entries().length"><app-icon name="trash" [size]="14" /> Vider</button>
      </div>
      @if (!log.entries().length) {
        <div class="state py-6">
          <div class="state-icon"><app-icon name="activity" [size]="20" /></div>
          <p>Aucune requête pour le moment. Les échanges apparaîtront ici au fil de la navigation.</p>
        </div>
      }
      <ul class="flex flex-col gap-2">
        @for (e of log.entries(); track e.id) {
          <li class="flex flex-col gap-1 rounded-md border border-line px-3 py-2.5" [class.border-danger-line]="e.ok === false">
            <div class="flex items-center gap-2">
              @if (e.statut === null) { <span class="spinner size-3 text-primary"></span> }
              @else { <span class="dot" [class.dot-success]="e.ok" [class.dot-danger]="!e.ok"></span> }
              <span class="flex-1 text-sm font-semibold text-ink">{{ e.operation }}</span>
              <span class="badge" [class.badge-success]="e.ok" [class.badge-danger]="e.ok === false">
                {{ e.statut === null ? 'en cours' : e.statut === 0 ? 'sans réponse' : e.statut }}
              </span>
            </div>
            <div class="font-mono text-2xs break-all text-muted">{{ e.methode }} {{ e.url }}</div>
            <div class="flex flex-wrap gap-x-3 text-2xs text-subtle">
              <span>{{ e.date | date: 'HH:mm:ss' }}</span>
              @if (e.dureeMs !== null) { <span>{{ e.dureeMs }} ms{{ e.dureeServeurMs !== null ? ' (serveur ' + e.dureeServeurMs + ' ms)' : '' }}</span> }
              <span class="font-mono">réf. {{ e.id }}</span>
            </div>
            @if (e.message) { <div class="text-xs font-medium text-danger">{{ e.message }}</div> }
          </li>
        }
      </ul>
    </app-drawer>
  `,
})
export class RequestPanel {
  log = inject(RequestLog);
  private confirm = inject(Confirm);
  close = output<void>();

  async vider() {
    const ok = await this.confirm.demander({
      titre: 'Vider le journal ?',
      message: 'Les références des requêtes passées ne seront plus consultables. Les requêtes en cours sont conservées.',
      confirmer: 'Vider le journal', danger: true,
    });
    if (ok) this.log.clear();
  }
}
