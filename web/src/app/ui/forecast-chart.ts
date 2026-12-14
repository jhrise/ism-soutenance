import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { Prevision } from '../models/types';
import { fmt, moisLong, MOIS_COURTS } from '../core/format';
import { largeurHote } from './chart-size';

interface Pt { i: number; date: string; x: number; y: number; v: number; type: 'hist' | 'prev'; bas?: number; haut?: number; obs?: number; }

/** Pas de graduation « rond » (1, 2, 2,5, 5 × 10^n). */
export function pasLisible(brut: number): number {
  const p10 = Math.pow(10, Math.floor(Math.log10(Math.max(brut, 1e-6))));
  const r = brut / p10;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p10;
}

/**
 * Courbe mensuelle : réel historique (neutre), prévision SARIMA (couleur CNPS) avec intervalle
 * de confiance à 95 %, réel de l'année en cours (carrés). Infobulle au survol et au clavier.
 */
@Component({
  selector: 'app-forecast-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (geo(); as g) {
      <div class="relative">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="chart-svg" role="img" tabindex="0"
             [attr.aria-label]="ariaLabel()"
             (pointermove)="survol($event)" (pointerleave)="actif.set(null)"
             (keydown.arrowright)="deplacer(1, $event)" (keydown.arrowleft)="deplacer(-1, $event)"
             (keydown.home)="aller(0, $event)" (keydown.end)="aller(g.points.length - 1, $event)"
             (blur)="actif.set(null)">
          <text [attr.x]="PL" y="13" class="chart-axis-title">{{ unite() }}</text>
          @for (t of g.yticks; track t.v) {
            <line [attr.x1]="PL" [attr.x2]="W - PR" [attr.y1]="t.y" [attr.y2]="t.y" class="stroke-line" />
            <text [attr.x]="PL - 8" [attr.y]="t.y + 4" class="chart-axis" text-anchor="end">{{ t.label }}</text>
          }
          <rect [attr.x]="g.xDebutPrev" [attr.y]="PT" [attr.width]="W - PR - g.xDebutPrev" [attr.height]="H - PT - PB" class="fill-primary-subtle" />
          <line [attr.x1]="g.xDebutPrev" [attr.x2]="g.xDebutPrev" [attr.y1]="PT" [attr.y2]="H - PB" class="stroke-primary-soft" stroke-dasharray="3 3" />
          <text [attr.x]="g.xDebutPrev + 6" [attr.y]="PT + 13" class="chart-axis-title fill-primary">Prévision</text>
          <text [attr.x]="g.xDebutPrev - 6" [attr.y]="PT + 13" class="chart-axis-title" text-anchor="end">Réel</text>
          <polygon [attr.points]="g.band" class="fill-chart-band" />
          <polyline [attr.points]="g.hist" class="fill-none stroke-chart-hist" stroke-width="1.8" stroke-linejoin="round" />
          <polyline [attr.points]="g.prev" class="fill-none stroke-primary" stroke-width="2.4" stroke-linejoin="round" />
          @for (p of g.obs; track p.x) {
            <rect [attr.x]="p.x - 3.5" [attr.y]="p.y - 3.5" width="7" height="7" class="fill-chart-obs" />
          }
          @for (a of g.annotations; track a.texte) {
            <circle [attr.cx]="a.x" [attr.cy]="a.y" r="3.5" class="fill-surface stroke-chart-hist" stroke-width="1.5" />
            <text [attr.x]="a.x" [attr.y]="a.haut ? a.y - 9 : a.y + 17" text-anchor="middle" class="chart-axis fill-muted">{{ a.texte }}</text>
          }
          @for (l of g.xlabels; track l.x) {
            <line [attr.x1]="l.x" [attr.x2]="l.x" [attr.y1]="H - PB" [attr.y2]="H - PB + 4" class="stroke-line-strong" />
            <text [attr.x]="l.x" [attr.y]="H - PB + 17" class="chart-axis" text-anchor="middle">{{ l.t }}</text>
          }
          @if (point(); as p) {
            <line [attr.x1]="p.x" [attr.x2]="p.x" [attr.y1]="PT" [attr.y2]="H - PB" class="stroke-subtle" stroke-dasharray="2 3" />
            <circle [attr.cx]="p.x" [attr.cy]="p.y" r="4.5" class="stroke-white" stroke-width="2"
                    [class.fill-chart-hist]="p.type === 'hist'" [class.fill-primary]="p.type === 'prev'" />
          }
        </svg>
        @if (point(); as p) {
          <div class="chart-tooltip" [style.left.%]="(p.x / W) * 100" [style.top.%]="(p.y / H) * 100">
            <div class="mb-1 font-semibold first-letter:uppercase">{{ moisLong(p.date) }}</div>
            @if (p.type === 'hist') {
              <div class="chart-tooltip-row"><span class="chart-tooltip-key">Réel déclaré</span><span>{{ fmt(p.v) }}</span></div>
            } @else {
              <div class="chart-tooltip-row"><span class="chart-tooltip-key">Prévision</span><span>{{ fmt(p.v) }}</span></div>
              <div class="chart-tooltip-row"><span class="chart-tooltip-key">Intervalle 95 %</span><span>{{ fmt(p.bas) }} – {{ fmt(p.haut) }}</span></div>
              @if (p.obs != null) {
                <div class="chart-tooltip-row"><span class="chart-tooltip-key">Réel observé</span><span>{{ fmt(p.obs) }}</span></div>
                <div class="chart-tooltip-row"><span class="chart-tooltip-key">Écart</span><span>{{ ecart(p) }}</span></div>
              }
            }
          </div>
        }
      </div>
      <div class="legend mt-3" aria-hidden="true">
        <span><i class="legend-line bg-chart-hist"></i>Réel déclaré (historique)</span>
        <span><i class="legend-line bg-primary"></i>Prévision SARIMA</span>
        <span><i class="legend-box bg-chart-band"></i>Intervalle de confiance à 95 %</span>
        @if (data()?.reel_2026_observe?.length) { <span><i class="legend-box size-2 bg-chart-obs"></i>Réel de l'année en cours</span> }
        @if (annoter()) { <span><i class="legend-box size-2 rounded-full border-[1.5px] border-chart-hist"></i>Mois extrêmes de l'historique</span> }
      </div>
    }
  `,
})
export class ForecastChart {
  data = input<Prevision | null>(null);
  unite = input('Sinistres par mois');
  /** Signale le mois le plus haut et le plus bas de l'historique affiché. */
  annoter = input(false);

  private largeur = largeurHote();
  get W() { return this.largeur(); }
  get H() { return this.largeur() < 560 ? 260 : 320; }
  readonly PL = 52; readonly PR = 16; readonly PT = 26; readonly PB = 30;
  readonly fmt = fmt;
  readonly moisLong = moisLong;

  actif = signal<number | null>(null);

  geo = computed(() => {
    const d = this.data();
    if (!d || !d.historique.length) return null;
    const { W, H, PL, PR, PT, PB } = this;

    const obsParDate = new Map(d.reel_2026_observe.map(o => [o.date, o.valeur]));
    const n = d.historique.length + d.prevision.length;
    const xOf = (i: number) => PL + (i * (W - PL - PR)) / Math.max(1, n - 1);

    const allY = [...d.historique.map(h => h.valeur), ...d.prevision.flatMap(p => [p.bas, p.haut]), ...d.reel_2026_observe.map(o => o.valeur)];
    const brut = { min: Math.min(...allY), max: Math.max(...allY) };
    const pas = pasLisible((brut.max - brut.min) / 4);
    const ymin = Math.max(0, Math.floor(brut.min / pas) * pas);
    const ymax = Math.ceil((brut.max + pas * 0.35) / pas) * pas;
    const yOf = (v: number) => H - PB - ((v - ymin) / Math.max(1e-6, ymax - ymin)) * (H - PT - PB);

    const points: Pt[] = [
      ...d.historique.map((h, i) => ({ i, date: h.date, x: xOf(i), y: yOf(h.valeur), v: h.valeur, type: 'hist' as const })),
      ...d.prevision.map((p, k) => {
        const i = d.historique.length + k;
        return { i, date: p.date, x: xOf(i), y: yOf(p.valeur), v: p.valeur, type: 'prev' as const, bas: p.bas, haut: p.haut, obs: obsParDate.get(p.date) };
      }),
    ];
    const nH = d.historique.length;
    const hist = points.slice(0, nH);
    const prev = points.slice(nH);
    const line = (ps: Pt[]) => ps.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const band = [
      ...prev.map(p => `${p.x.toFixed(1)},${yOf(p.haut!).toFixed(1)}`),
      ...[...prev].reverse().map(p => `${p.x.toFixed(1)},${yOf(p.bas!).toFixed(1)}`),
    ].join(' ');

    const obs = points.filter(p => p.obs != null).map(p => ({ x: p.x, y: yOf(p.obs!) }));

    const annotations: { x: number; y: number; texte: string; haut: boolean }[] = [];
    if (this.annoter() && hist.length > 2) {
      const max = hist.reduce((a, b) => (b.v > a.v ? b : a));
      const min = hist.reduce((a, b) => (b.v < a.v ? b : a));
      annotations.push({ x: max.x, y: max.y, texte: `max. ${fmt(max.v)}`, haut: true });
      annotations.push({ x: min.x, y: min.y, texte: `min. ${fmt(min.v)}`, haut: false });
    }

    const yticks = [];
    for (let v = ymin; v <= ymax + 1e-9; v += pas) yticks.push({ v, y: yOf(v), label: fmt(v) });

    // une étiquette par année (janvier), ou par trimestre sur une période courte
    const parAn = n > 30;
    const xlabels = points
      .filter(p => (parAn ? p.date.endsWith('-01') : ['01', '04', '07', '10'].includes(p.date.slice(5))))
      .map(p => ({ x: p.x, t: parAn ? p.date.slice(0, 4) : `${MOIS_COURTS[Number(p.date.slice(5)) - 1]} ${p.date.slice(2, 4)}` }));

    return {
      points, hist: line(hist), prev: line(nH ? [hist[nH - 1], ...prev] : prev), annotations,
      band, obs, yticks, xlabels, xDebutPrev: nH ? (hist[nH - 1].x + (prev[0]?.x ?? hist[nH - 1].x)) / 2 : PL,
    };
  });

  point = computed(() => {
    const g = this.geo(); const i = this.actif();
    return g && i != null ? g.points[i] ?? null : null;
  });

  ariaLabel = computed(() => {
    const d = this.data();
    if (!d) return '';
    const h = d.historique; const p = d.prevision;
    return `Sinistres par mois, ${d.libelle} : réel de ${moisLong(h[0].date)} à ${moisLong(h[h.length - 1].date)}` +
      (p.length ? `, prévision de ${moisLong(p[0].date)} à ${moisLong(p[p.length - 1].date)}` : '') +
      `. Flèches gauche et droite pour parcourir les mois.`;
  });

  survol(ev: PointerEvent) {
    const g = this.geo(); if (!g) return;
    const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * this.W;
    let best = 0; let dist = Infinity;
    for (const p of g.points) { const dd = Math.abs(p.x - x); if (dd < dist) { dist = dd; best = p.i; } }
    this.actif.set(best);
  }

  deplacer(sens: number, ev: Event) {
    ev.preventDefault();
    const g = this.geo(); if (!g) return;
    const cur = this.actif();
    if (cur == null) { this.actif.set(sens > 0 ? 0 : g.points.length - 1); return; }
    this.actif.set(Math.min(g.points.length - 1, Math.max(0, cur + sens)));
  }
  aller(i: number, ev: Event) { ev.preventDefault(); this.actif.set(i); }

  ecart(p: Pt): string {
    if (p.obs == null || !p.v) return '-';
    const e = ((p.obs - p.v) / p.v) * 100;
    return `${e > 0 ? '+' : ''}${e.toFixed(1).replace('.', ',')} %`;
  }
}
