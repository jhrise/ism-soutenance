import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { fmt, pct, tendance } from '../core/format';
import { Icon } from '../core/icon';

export interface BarItem {
  cle: string;
  libelle: string;
  valeur: number;          // valeur principale (prévu)
  reference?: number;      // valeur de comparaison (réel année précédente)
  variation?: number | null;
}

/**
 * Barres horizontales divergentes centrées sur 0 (variation en %).
 * Hausse = défavorable (rouge), baisse = favorable (vert) ; le signe est aussi écrit en clair.
 * Chaque ligne est un bouton : un clic ouvre le détail de la catégorie.
 */
@Component({
  selector: 'app-diverging-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <ul class="m-0 flex list-none flex-col gap-0.5 p-0" role="list">
      @for (b of lignes(); track b.cle) {
        <li>
          <button type="button" [attr.aria-pressed]="b.cle === selection()" (click)="choisir.emit(b.cle)"
                  [attr.aria-label]="b.libelle + ' : ' + pct(b.variation) + ' (' + fmt(b.reference) + ' → ' + fmt(b.valeur) + '). Analyser ce secteur.'"
                  class="group grid w-full cursor-pointer grid-cols-[minmax(110px,34%)_1fr_4rem_1rem] items-center gap-3 rounded-sm border-0 bg-transparent px-2 py-2 text-left text-sm transition-colors hover:bg-surface-2 aria-pressed:bg-primary-subtle">
            <span class="truncate text-body group-aria-pressed:font-semibold group-aria-pressed:text-primary" [title]="b.libelle">{{ b.libelle }}</span>
            <span class="relative h-3">
              <span class="absolute -inset-y-1 left-1/2 w-px bg-line-strong"></span>
              <span class="absolute inset-y-0 rounded-[3px]"
                    [class]="b.sens === 'up' ? 'bg-danger/85' : b.sens === 'down' ? 'bg-success/85' : 'bg-subtle'"
                    [style.left.%]="b.gauche" [style.width.%]="b.largeur"></span>
            </span>
            <span class="text-right font-semibold tabular-nums"
                  [class]="b.sens === 'up' ? 'text-danger' : b.sens === 'down' ? 'text-success' : 'text-muted'">{{ pct(b.variation) }}</span>
            <app-icon name="chevron-right" [size]="14" class="text-subtle opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        </li>
      }
    </ul>
  `,
})
export class DivergingBars {
  items = input<BarItem[]>([]);
  selection = input<string | null>(null);
  choisir = output<string>();
  readonly fmt = fmt; readonly pct = pct;

  lignes = computed(() => {
    const it = this.items();
    const max = Math.max(1, ...it.map(b => Math.abs(b.variation ?? 0)));
    return it.map(b => {
      const v = b.variation ?? 0;
      const largeur = (Math.abs(v) / max) * 50;
      return { ...b, sens: tendance(v), largeur: Math.max(largeur, v ? 0.8 : 0), gauche: v >= 0 ? 50 : 50 - largeur };
    });
  });
}

/** Comparaison de volumes : barre pleine = prévu, repère = réel de référence. */
@Component({
  selector: 'app-volume-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="m-0 flex list-none flex-col gap-2.5 p-0" role="list">
      @for (b of lignes(); track b.cle) {
        <li class="grid grid-cols-[minmax(110px,34%)_1fr_3.5rem_3rem] items-center gap-3 text-sm"
            [attr.aria-label]="b.libelle + ' : prévu ' + fmt(b.valeur) + ', réel ' + fmt(b.reference)">
          <span class="truncate" [title]="b.libelle">{{ b.libelle }}</span>
          <span class="relative h-3 rounded-[3px] bg-surface-2">
            <span class="absolute inset-y-0 left-0 rounded-[3px] bg-primary/85" [style.width.%]="b.w"></span>
            @if (b.reference != null) {
              <span class="absolute -inset-y-[3px] w-0.5 rounded-[1px] bg-chart-obs" [style.left.%]="b.wr" title="Réel de référence"></span>
            }
          </span>
          <span class="text-right font-semibold text-ink tabular-nums">{{ fmt(b.valeur) }}</span>
          <span class="text-right text-xs text-subtle tabular-nums">{{ b.part }}</span>
        </li>
      }
    </ul>
    <div class="legend mt-3" aria-hidden="true">
      <span><i class="legend-box bg-primary/85"></i>Prévu</span>
      <span><i class="legend-box w-0.5 bg-chart-obs"></i>Réel de l'année de référence</span>
      <span>À droite : part du total prévu</span>
    </div>
  `,
})
export class VolumeBars {
  items = input<BarItem[]>([]);
  total = input<number | null>(null);
  readonly fmt = fmt;

  lignes = computed(() => {
    const it = this.items();
    const max = Math.max(1, ...it.flatMap(b => [b.valeur, b.reference ?? 0]));
    const tot = this.total();
    return it.map(b => ({
      ...b,
      w: (b.valeur / max) * 100,
      wr: b.reference != null ? (b.reference / max) * 100 : 0,
      part: tot ? `${((b.valeur / tot) * 100).toFixed(0)} %` : '',
    }));
  });
}
