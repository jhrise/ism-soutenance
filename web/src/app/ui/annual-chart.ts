import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TotalAnnuel } from '../core/analyse';
import { fmt, pct, tendance } from '../core/format';
import { pasLisible } from './forecast-chart';
import { largeurHote } from './chart-size';

/**
 * Totaux annuels : années réelles (neutre) et année prévue (contour CNPS en pointillés).
 * Sous chaque année, la variation par rapport à l'année précédente (hausse = défavorable).
 */
@Component({
  selector: 'app-annual-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (geo(); as g) {
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="chart-svg" role="img" [attr.aria-label]="ariaLabel()">
        @for (t of g.yticks; track t.v) {
          <line [attr.x1]="PL" [attr.x2]="W - PR" [attr.y1]="t.y" [attr.y2]="t.y" class="stroke-line" />
          <text [attr.x]="PL - 8" [attr.y]="t.y + 4" class="chart-axis" text-anchor="end">{{ t.label }}</text>
        }
        @for (b of g.barres; track b.annee) {
          @if (b.type === 'reel') {
            <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.l" [attr.height]="b.h" rx="3" class="fill-chart-hist" />
          } @else {
            <rect [attr.x]="b.x + 0.75" [attr.y]="b.y + 0.75" [attr.width]="b.l - 1.5" [attr.height]="b.h - 0.75" rx="3"
                  class="fill-primary-subtle stroke-primary" stroke-width="1.5" stroke-dasharray="4 3" />
          }
          <text [attr.x]="b.cx" [attr.y]="b.y - 7" text-anchor="middle" class="font-sans text-xs font-semibold"
                [class.fill-ink]="b.type === 'reel'" [class.fill-primary]="b.type === 'prevision'">{{ fmt(b.total) }}</text>
          <text [attr.x]="b.cx" [attr.y]="H - PB + 16" text-anchor="middle" class="font-sans text-xs font-semibold fill-body">
            {{ b.annee }}{{ b.type === 'prevision' && W >= 560 ? ' (prév.)' : '' }}
          </text>
          @if (b.variation != null) {
            <text [attr.x]="b.cx" [attr.y]="H - PB + 31" text-anchor="middle" class="font-sans text-2xs font-semibold"
                  [class.fill-danger]="tendance(b.variation) === 'up'" [class.fill-success]="tendance(b.variation) === 'down'"
                  [class.fill-muted]="tendance(b.variation) === 'flat'">{{ pct(b.variation) }}</text>
          }
        }
      </svg>
      <ul class="sr-only">
        @for (b of donnees(); track b.annee) {
          <li>{{ b.annee }} ({{ b.type === 'reel' ? 'réel' : 'prévision' }}) : {{ fmt(b.total) }} sinistres{{ b.variation != null ? ', ' + pct(b.variation) + ' sur un an' : '' }}</li>
        }
      </ul>
      <div class="legend mt-2" aria-hidden="true">
        <span><i class="legend-box bg-chart-hist"></i>Réel déclaré</span>
        <span><i class="legend-box border-[1.5px] border-dashed border-primary bg-primary-subtle"></i>Prévision</span>
        <span>Sous l'année : variation sur un an</span>
      </div>
    }
  `,
})
export class AnnualChart {
  donnees = input<TotalAnnuel[]>([]);

  private largeur = largeurHote();
  get W() { return this.largeur(); }
  readonly H = 260;
  readonly PL = 52; readonly PR = 12; readonly PT = 24; readonly PB = 40;
  readonly fmt = fmt; readonly pct = pct; readonly tendance = tendance;

  geo = computed(() => {
    const d = this.donnees();
    if (!d.length) return null;
    const { W, H, PL, PR, PT, PB } = this;
    const max = Math.max(...d.map(x => x.total));
    const pas = pasLisible(max / 4);
    const ymax = Math.ceil((max * 1.08) / pas) * pas;
    const yOf = (v: number) => H - PB - (v / ymax) * (H - PT - PB);
    const slot = (W - PL - PR) / d.length;
    const l = Math.min(64, slot * 0.56);
    const barres = d.map((x, i) => {
      const cx = PL + slot * i + slot / 2;
      const y = yOf(x.total);
      return { ...x, cx, x: cx - l / 2, l, y, h: H - PB - y };
    });
    const yticks = [];
    for (let v = 0; v <= ymax + 1e-9; v += pas) yticks.push({ v, y: yOf(v), label: fmt(v) });
    return { barres, yticks };
  });

  ariaLabel = computed(() => {
    const d = this.donnees();
    return d.length ? `Sinistres par année de ${d[0].annee} à ${d[d.length - 1].annee}, la dernière année étant une prévision.` : '';
  });
}
