import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../core/icon';

/**
 * Notice d'un graphique : ce qu'il montre, la période, comment le lire et pourquoi c'est important.
 * Le constat chiffré (projeté) reste visible ; la notice de lecture est repliable.
 */
@Component({
  selector: 'app-chart-help',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2.5' },
  template: `
    <ng-content />
    <details class="group text-xs">
      <summary class="inline-flex cursor-pointer list-none items-center gap-1.5 font-semibold text-primary hover:underline [&::-webkit-details-marker]:hidden">
        <app-icon name="help" [size]="14" /> Comment lire ce graphique
        <app-icon name="chevron-down" [size]="13" class="transition-transform group-open:rotate-180" />
      </summary>
      <dl class="mt-2 grid gap-x-4 gap-y-1.5 rounded-md border border-line bg-surface-2 p-3 sm:grid-cols-[9rem_1fr]">
        <dt class="font-semibold text-muted">Ce qu'il montre</dt><dd class="m-0 text-body">{{ quoi() }}</dd>
        <dt class="font-semibold text-muted">Période</dt><dd class="m-0 text-body">{{ periode() }}</dd>
        <dt class="font-semibold text-muted">Lecture</dt><dd class="m-0 text-body">{{ lecture() }}</dd>
        <dt class="font-semibold text-muted">Pourquoi c'est utile</dt><dd class="m-0 text-body">{{ importance() }}</dd>
      </dl>
    </details>
  `,
})
export class ChartHelp {
  quoi = input.required<string>();
  periode = input.required<string>();
  lecture = input.required<string>();
  importance = input.required<string>();
}
