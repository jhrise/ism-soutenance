import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Icon } from '../core/icon';
import { ApiError } from '../core/api-error';

/** État d'erreur : message compréhensible, action corrective, détails techniques filtrés repliés. */
@Component({
  selector: 'app-error-state',
  imports: [Icon, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state" role="alert">
      <div class="state-icon danger"><app-icon name="alert-circle" [size]="22" /></div>
      <div class="state-title">{{ e()?.titre ?? 'Une erreur est survenue' }}</div>
      <p>{{ e()?.message ?? "L'opération n'a pas pu aboutir. Réessayez dans quelques instants." }}</p>
      @if (e()?.reessayable !== false) {
        <div class="state-actions">
          <button class="btn btn-primary btn-sm" (click)="retry.emit()"><app-icon name="refresh" [size]="14" /> Réessayer</button>
        </div>
      }
      @if (e(); as err) {
        <details class="details">
          <summary>Détails techniques (pour le support)</summary>
          <dl>
            <dt>Opération</dt><dd>{{ err.details.operation }}</dd>
            <dt>Statut HTTP</dt><dd>{{ err.details.statut || 'aucune réponse' }}</dd>
            <dt>Référence</dt><dd>{{ err.details.requestId }}</dd>
            <dt>Date</dt><dd>{{ err.details.date | date: 'dd/MM/yyyy HH:mm:ss' }}</dd>
            <dt>Durée</dt><dd>{{ err.details.dureeMs }} ms</dd>
            @if (err.details.messageTechnique) { <dt>Message</dt><dd>{{ err.details.messageTechnique }}</dd> }
          </dl>
        </details>
      }
    </div>
  `,
})
export class ErrorState {
  error = input<unknown>(null);
  retry = output<void>();
  e = computed(() => (this.error() instanceof ApiError ? (this.error() as ApiError) : null));
}

/** Absence de données : on dit pourquoi, et comment poursuivre (actions projetées). */
@Component({
  selector: 'app-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state">
      <div class="state-icon"><app-icon [name]="icon()" [size]="22" /></div>
      <div class="state-title">{{ titre() }}</div>
      @if (message()) { <p>{{ message() }}</p> }
      <div class="state-actions"><ng-content /></div>
    </div>
  `,
})
export class EmptyState {
  icon = input('info');
  titre = input.required<string>();
  message = input<string>('');
}

/** Squelette de chargement : conserve la structure du contenu attendu. */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', class: 'flex flex-col gap-2.5' },
  template: `@for (l of lignes(); track $index) { <div class="skeleton" [style.height.px]="hauteur()" [style.width]="l"></div> }`,
})
export class Skeleton {
  nb = input(3);
  hauteur = input(14);
  lignes = computed(() => Array.from({ length: this.nb() }, (_, i) => (i === this.nb() - 1 ? '60%' : '100%')));
}

/** Squelette d'une carte KPI (libellé, valeur, méta, note). */
@Component({
  selector: 'app-kpi-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', class: 'card kpi' },
  template: `
    <div class="skeleton h-3 w-2/3"></div>
    <div class="skeleton mt-1 h-8 w-1/2"></div>
    <div class="skeleton h-3 w-3/4"></div>
    <div class="skeleton mt-2 h-3 w-full"></div>
  `,
})
export class KpiSkeleton {}

/** Nature d'une information : historique, observé, prévision, résultat de modèle ou recommandation. */
export type Nature = 'historique' | 'observe' | 'prevision' | 'modele' | 'recommandation';
const LIBELLES_NATURE: Record<Nature, string> = {
  historique: 'Donnée historique', observe: 'Réel observé', prevision: 'Prévision',
  modele: 'Résultat de modèle', recommandation: 'Recommandation',
};

@Component({
  selector: 'app-nature',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="tag tag-{{ type() }}">{{ libelle() || libelles[type()] }}</span>`,
})
export class NatureTag {
  type = input.required<Nature>();
  libelle = input('');
  readonly libelles = LIBELLES_NATURE;
}
