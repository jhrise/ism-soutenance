import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { SerieAnnuelle } from '../core/analyse';
import { fmt, MOIS_COURTS, MOIS_LONGS } from '../core/format';
import { pasLisible } from './forecast-chart';
import { largeurHote } from './chart-size';

/**
 * Comparaison entre années : un mois par graduation, une courbe par année.
 * Années passées en gris clair, dernière année réelle en foncé, années prévues en couleur CNPS pointillée (atténuée au-delà de la première).
 * Les années peuvent être masquées ou affichées depuis la légende.
 */
@Component({
  selector: 'app-seasonal-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="chips mb-3" role="group" aria-label="Années affichées">
      @for (s of series(); track s.annee) {
        <button type="button" class="chip gap-2" [attr.aria-pressed]="visible(s.annee)" (click)="basculer(s.annee)">
          <i class="inline-block h-0.5 w-4 rounded-full" [class]="couleurLegende(s)"></i>
          {{ s.annee }}{{ s.type === 'prevision' ? ' (prévision)' : '' }}
        </button>
      }
    </div>
    @if (geo(); as g) {
      <div class="relative">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="chart-svg" role="img" tabindex="0" [attr.aria-label]="ariaLabel()"
             (pointermove)="survol($event)" (pointerleave)="mois.set(null)" (blur)="mois.set(null)"
             (keydown.arrowright)="deplacer(1, $event)" (keydown.arrowleft)="deplacer(-1, $event)">
          @for (t of g.yticks; track t.v) {
            <line [attr.x1]="PL" [attr.x2]="W - PR" [attr.y1]="t.y" [attr.y2]="t.y" class="stroke-line" />
            <text [attr.x]="PL - 8" [attr.y]="t.y + 4" class="chart-axis" text-anchor="end">{{ t.label }}</text>
          }
          @for (m of g.xs; track $index) {
            <text [attr.x]="m" [attr.y]="H - PB + 17" class="chart-axis" text-anchor="middle">{{ etiquette($index) }}</text>
          }
          @if (mois() != null) {
            <line [attr.x1]="g.xs[mois()!]" [attr.x2]="g.xs[mois()!]" [attr.y1]="PT" [attr.y2]="H - PB" class="stroke-subtle" stroke-dasharray="2 3" />
          }
          @for (c of g.courbes; track c.annee) {
            <polyline [attr.points]="c.points" class="fill-none" [class]="c.classe" stroke-linejoin="round"
                      [attr.stroke-width]="c.epaisseur" [attr.stroke-dasharray]="c.type === 'prevision' ? '6 4' : null" />
          }
        </svg>
        @if (mois() != null) {
          <div class="chart-tooltip" [style.left.%]="(g.xs[mois()!] / W) * 100" [style.top.%]="12">
            <div class="mb-1 font-semibold first-letter:uppercase">{{ MOIS_LONGS[mois()!] }}</div>
            @for (c of g.courbes; track c.annee) {
              @if (c.valeurs[mois()!] != null) {
                <div class="chart-tooltip-row">
                  <span class="chart-tooltip-key">{{ c.annee }}{{ c.type === 'prevision' ? ' (prév.)' : '' }}</span>
                  <span>{{ fmt(c.valeurs[mois()!]) }}</span>
                </div>
              }
            }
          </div>
        }
      </div>
    } @else {
      <p class="py-8 text-center text-sm text-muted">Sélectionnez au moins une année.</p>
    }
  `,
})
export class SeasonalChart {
  series = input<SerieAnnuelle[]>([]);

  private largeur = largeurHote();
  get W() { return this.largeur(); }
  get H() { return this.largeur() < 560 ? 240 : 280; }
  /** Initiales des mois quand la place manque. */
  etiquette(i: number) { return this.W < 560 ? MOIS_LONGS[i][0].toUpperCase() : MOIS_COURTS[i]; }
  readonly PL = 52; readonly PR = 16; readonly PT = 16; readonly PB = 28;
  readonly fmt = fmt; readonly MOIS_COURTS = MOIS_COURTS; readonly MOIS_LONGS = MOIS_LONGS;

  masquees = signal<Set<number>>(new Set());
  mois = signal<number | null>(null);

  constructor() {
    // par défaut : les deux dernières années réelles et la prévision, pour une lecture immédiate
    effect(() => {
      const s = this.series();
      const reels = s.filter(x => x.type === 'reel').map(x => x.annee);
      this.masquees.set(new Set(reels.slice(0, Math.max(0, reels.length - 2))));
    });
  }

  visible(a: number) { return !this.masquees().has(a); }
  basculer(a: number) {
    const m = new Set(this.masquees());
    if (m.has(a)) m.delete(a); else m.add(a);
    this.masquees.set(m);
  }

  private derniereReelle = computed(() => Math.max(...this.series().filter(s => s.type === 'reel').map(s => s.annee)));

  private role(s: SerieAnnuelle): 'prev' | 'prev2' | 'recent' | 'passe' {
    if (s.type === 'prevision') return s.annee === this.derniereReelle() + 1 ? 'prev' : 'prev2';
    return s.annee === this.derniereReelle() ? 'recent' : 'passe';
  }
  couleurLegende(s: SerieAnnuelle) {
    return { prev: 'bg-primary', prev2: 'bg-primary/45', recent: 'bg-chart-hist', passe: 'bg-chart-past' }[this.role(s)];
  }

  geo = computed(() => {
    const vis = this.series().filter(s => !this.masquees().has(s.annee));
    if (!vis.length) return null;
    const { W, H, PL, PR, PT, PB } = this;
    const vals = vis.flatMap(s => s.valeurs.filter((v): v is number => v != null));
    const lo = Math.min(...vals); const hi = Math.max(...vals);
    const pas = pasLisible((hi - lo) / 4 || hi / 4 || 1);
    const ymin = Math.max(0, Math.floor(lo / pas) * pas);
    const ymax = Math.ceil((hi + pas * 0.2) / pas) * pas;
    const yOf = (v: number) => H - PB - ((v - ymin) / Math.max(1e-6, ymax - ymin)) * (H - PT - PB);
    const xs = Array.from({ length: 12 }, (_, i) => PL + 14 + (i * (W - PL - PR - 28)) / 11);
    // l'année prévue et la plus récente sont tracées en dernier, au premier plan
    const ordre = { passe: 0, prev2: 1, recent: 2, prev: 3 };
    const courbes = [...vis].sort((a, b) => ordre[this.role(a)] - ordre[this.role(b)]).map(s => {
      const r = this.role(s);
      return {
        annee: s.annee, type: s.type, valeurs: s.valeurs,
        points: s.valeurs.map((v, i) => (v == null ? null : `${xs[i].toFixed(1)},${yOf(v).toFixed(1)}`)).filter(Boolean).join(' '),
        classe: { prev: 'stroke-primary', prev2: 'stroke-primary/45', recent: 'stroke-chart-hist', passe: 'stroke-chart-past' }[r],
        epaisseur: r === 'passe' ? 1.5 : 2.4,
      };
    });
    const yticks = [];
    for (let v = ymin; v <= ymax + 1e-9; v += pas) yticks.push({ v, y: yOf(v), label: fmt(v) });
    return { xs, courbes, yticks };
  });

  ariaLabel = computed(() => {
    const vis = this.series().filter(s => !this.masquees().has(s.annee)).map(s => s.annee + (s.type === 'prevision' ? ' (prévision)' : ''));
    return `Sinistres par mois, comparaison des années ${vis.join(', ')}. Flèches gauche et droite pour parcourir les mois.`;
  });

  survol(ev: PointerEvent) {
    const g = this.geo(); if (!g) return;
    const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * this.W;
    let best = 0;
    g.xs.forEach((xi, i) => { if (Math.abs(xi - x) < Math.abs(g.xs[best] - x)) best = i; });
    this.mois.set(best);
  }
  deplacer(sens: number, ev: Event) {
    ev.preventDefault();
    const m = this.mois();
    this.mois.set(m == null ? (sens > 0 ? 0 : 11) : Math.min(11, Math.max(0, m + sens)));
  }
}
