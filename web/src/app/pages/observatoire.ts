import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api } from '../services/api';
import { Icon } from '../core/icon';
import { Notify } from '../core/notify';
import { Prevision, SerieItem } from '../models/types';
import { analyserPrevision, niveauEvolution, seriesParAnnee, SEUILS_EVOLUTION, totauxAnnuels } from '../core/analyse';
import { fmt, pct, moisLong, moisAnnee, tendance, telechargerTexte, versCsv } from '../core/format';
import { ForecastChart } from '../ui/forecast-chart';
import { AnnualChart } from '../ui/annual-chart';
import { SeasonalChart } from '../ui/seasonal-chart';
import { ChartHelp } from '../ui/chart-help';
import { ErrorState, KpiSkeleton, NatureTag, Skeleton } from '../ui/states';

type Fenetre = 24 | 36 | 0;

@Component({
  selector: 'app-observatoire',
  imports: [ForecastChart, AnnualChart, SeasonalChart, ChartHelp, Icon, ErrorState, Skeleton, KpiSkeleton, NatureTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <div class="eyebrow">Analyse Macro · modèle SARIMA</div>
          <h1 class="page-title">Prévisions des sinistres</h1>
          <p class="lead">Nombre mensuel de sinistres attendus, au niveau national et par secteur, avec un intervalle de confiance à 95 %. Les modèles sont entraînés sur les années complètes déclarées.</p>
        </div>
      </header>

      <div class="card flex flex-wrap items-end gap-4 px-5 py-3.5">
        <div class="field w-full sm:w-60">
          <label class="field-label" for="serie">Périmètre</label>
          <select id="serie" class="select" (change)="choisir($any($event.target).value)" [disabled]="!series().length">
            @for (s of series(); track s.cle) { <option [value]="s.cle" [selected]="s.cle === serieActive()">{{ s.libelle }}</option> }
          </select>
        </div>
        <div class="field">
          <span class="field-label" id="horizon-lbl">Horizon de prévision</span>
          <div class="segmented" role="group" aria-labelledby="horizon-lbl">
            @for (h of horizons; track h) {
              <button type="button" [attr.aria-pressed]="mois() === h" (click)="choisirHorizon(h)">{{ h }} mois</button>
            }
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="fenetre-lbl">Historique affiché</span>
          <div class="segmented" role="group" aria-labelledby="fenetre-lbl">
            @for (f of fenetres; track f.v) {
              <button type="button" [attr.aria-pressed]="fenetre() === f.v" (click)="fenetre.set(f.v)">{{ f.l }}</button>
            }
          </div>
        </div>
        <button class="btn btn-sm sm:ml-auto" (click)="exporter()" [disabled]="!prev()"><app-icon name="download" [size]="14" /> Exporter CSV</button>
      </div>

      @if (erreur()) {
        <div class="card"><app-error-state [error]="erreur()" (retry)="charger()" /></div>
      } @else {
        <section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicateurs de la prévision">
          @if (vue(); as v) {
            <article class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Prévu en {{ v.a.anneePrev }}</div><app-nature type="prevision" /></div>
              <div class="kpi-value">{{ fmt(v.a.prevu) }}<span class="kpi-unit">sinistres</span></div>
              <div class="kpi-meta">
                <span class="badge badge-{{ badge(v.a.evolutionPrev) }}">{{ pct(v.a.evolutionPrev) }}</span>
                <span>par rapport au réel {{ v.a.anneeRef }}</span>
              </div>
              <p class="kpi-note">
                @if (mois() > 12) { Total sur l'horizon de {{ mois() }} mois : {{ fmt(v.p.total_prevu) }}. }
                @else { {{ v.p.libelle }}, sur les 12 mois de {{ v.a.anneePrev }}. }
              </p>
            </article>
            <article class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Réel {{ v.a.anneeRef }}</div><app-nature type="historique" /></div>
              <div class="kpi-value">{{ fmt(v.a.reelRef) }}<span class="kpi-unit">sinistres</span></div>
              <div class="kpi-meta">
                @if (v.a.evolutionRecente != null) {
                  <span class="trend trend-{{ tendance(v.a.evolutionRecente) }}">{{ pct(v.a.evolutionRecente) }}</span><span>par rapport à {{ v.a.anneeRef - 1 }}</span>
                }
              </div>
              <p class="kpi-note">Dernière année complète, base de comparaison de la prévision.</p>
            </article>
            <article class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Mois le plus chargé prévu</div><app-nature type="prevision" /></div>
              <div class="kpi-value text-xl first-letter:uppercase">{{ v.a.moisPic ? moisLong(v.a.moisPic.date) : '-' }}</div>
              <div class="kpi-meta"><span>{{ fmt(v.a.moisPic?.valeur) }} sinistres</span></div>
              <p class="kpi-note">Mois le plus calme : {{ v.a.moisCreux ? moisLong(v.a.moisCreux.date) : '-' }} ({{ fmt(v.a.moisCreux?.valeur) }}).</p>
            </article>
            <article class="card kpi">
              @if (v.a.observe; as o) {
                <div class="flex items-start justify-between gap-2"><div class="kpi-label">Écart au réel ({{ o.nbMois }} mois)</div><app-nature type="observe" /></div>
                <div class="kpi-value">{{ pct(o.ecart) }}</div>
                <div class="kpi-meta"><span>{{ o.dansIntervalle }} mois sur {{ o.nbMois }} dans l'intervalle à 95 %</span></div>
              } @else {
                <div class="flex items-start justify-between gap-2"><div class="kpi-label">Marge d'incertitude</div><app-nature type="modele" /></div>
                <div class="kpi-value">± {{ v.a.incertitudeMoyenne?.toFixed(0) ?? '-' }}<span class="kpi-unit">%</span></div>
                <div class="kpi-meta"><span>en moyenne autour de chaque mois prévu</span></div>
                <p class="kpi-note">Demi-largeur de l'intervalle à 95 %, rapportée à la prévision.</p>
              }
            </article>
          } @else {
            @for (i of [1, 2, 3, 4]; track i) { <app-kpi-skeleton /> }
          }
        </section>

        <section class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <article class="card">
            <div class="card-header flex-wrap">
              <div>
                <h2 class="card-title">Sinistres par mois · {{ vue()?.p?.libelle ?? '…' }}</h2>
                @if (vue(); as v) {
                  <p class="card-sub">Réel {{ periodeAffichee() }}, prévision {{ moisAnnee(v.p.prevision[0].date) }} – {{ moisAnnee(v.p.prevision[v.p.prevision.length - 1].date) }}</p>
                }
              </div>
              <div class="segmented" role="group" aria-label="Mode d'affichage">
                <button type="button" [attr.aria-pressed]="mode() === 'graphique'" (click)="mode.set('graphique')">Graphique</button>
                <button type="button" [attr.aria-pressed]="mode() === 'tableau'" (click)="mode.set('tableau')">Tableau</button>
              </div>
            </div>
            @if (chargement()) { <div class="progress-line"></div> }
            <div class="card-body flex flex-col gap-4">
              @if (vue(); as v) {
                @if (mode() === 'graphique') {
                  <app-forecast-chart [data]="affichee()" [annoter]="true" />
                  <app-chart-help
                    quoi="Le nombre de sinistres déclarés chaque mois, puis la prévision du modèle et sa marge d'incertitude."
                    [periode]="'Réel ' + periodeAffichee() + ' ; prévision sur ' + mois() + ' mois.'"
                    lecture="Ligne grise : déclaré. Ligne bleue : prévision. Zone bleutée : intervalle à 95 %. Les cercles signalent le mois le plus haut et le plus bas de la période affichée. Survolez ou utilisez les flèches du clavier."
                    importance="La largeur de la zone bleutée indique la prudence à adopter : plus elle s'élargit avec l'horizon, plus la prévision doit être lue comme un ordre de grandeur." />
                } @else {
                  <div class="table-wrap max-h-[420px] rounded-sm border border-line">
                    <table class="table table-auto-layout">
                      <caption class="sr-only">Prévision mensuelle {{ v.p.libelle }}</caption>
                      <thead><tr><th scope="col">Mois</th><th scope="col" class="num">Prévu</th><th scope="col" class="num">Borne basse 95 %</th><th scope="col" class="num">Borne haute 95 %</th><th scope="col" class="num">Réel observé</th><th scope="col" class="num">Écart</th></tr></thead>
                      <tbody>
                        @for (l of lignesTableau(); track l.date) {
                          <tr>
                            <td class="first-letter:uppercase">{{ moisLong(l.date) }}</td>
                            <td class="num font-semibold text-ink">{{ fmt(l.valeur) }}</td>
                            <td class="num text-muted">{{ fmt(l.bas) }}</td>
                            <td class="num text-muted">{{ fmt(l.haut) }}</td>
                            <td class="num">{{ l.obs != null ? fmt(l.obs) : '-' }}</td>
                            <td class="num">{{ l.ecart != null ? pct(l.ecart) : '-' }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  <p class="text-xs text-muted">Toutes les valeurs de ce tableau sont des prévisions, sauf la colonne « Réel observé » (vide tant que le réel de l'année n'est pas chargé).</p>
                }
              } @else { <div class="skeleton h-72"></div> }
            </div>
          </article>

          <article class="card">
            <div class="card-header"><h2 class="card-title">Lecture et décision</h2></div>
            <div class="card-body flex flex-col gap-4 text-sm">
              @if (vue(); as v) {
                <div>
                  <h3 class="section-label">Ce que montrent les données</h3>
                  <p>{{ v.p.libelle }} : {{ fmt(v.a.prevu) }} sinistres prévus en {{ v.a.anneePrev }}, soit {{ pct(v.a.evolutionPrev) }} par rapport aux {{ fmt(v.a.reelRef) }} déclarés en {{ v.a.anneeRef }}.
                    @if (v.a.evolutionRecente != null) { En {{ v.a.anneeRef }}, le nombre de sinistres avait {{ v.a.evolutionRecente >= 0 ? 'augmenté' : 'diminué' }} de {{ pct(abs(v.a.evolutionRecente), false) }} par rapport à {{ v.a.anneeRef - 1 }}. }
                  </p>
                </div>
                <div>
                  <h3 class="section-label">Pourquoi c'est important</h3>
                  <p>La charge varie au fil de l'année : pic attendu en {{ v.a.moisPic ? moisLong(v.a.moisPic.date) : '-' }} ({{ fmt(v.a.moisPic?.valeur) }}), creux en {{ v.a.moisCreux ? moisLong(v.a.moisCreux.date) : '-' }} ({{ fmt(v.a.moisCreux?.valeur) }}).
                    @if (v.a.incertitudeMoyenne != null) { Chaque mois prévu comporte une incertitude d'environ ± {{ v.a.incertitudeMoyenne.toFixed(0) }} %. }
                  </p>
                </div>
                <div>
                  <div class="mb-2 flex items-center gap-2"><h3 class="section-label mb-0">Action envisageable</h3><app-nature type="recommandation" /></div>
                  <p>{{ action(v.a.evolutionPrev) }}</p>
                </div>
                @if (v.a.observe; as o) {
                  <div class="alert alert-{{ o.dansIntervalle === o.nbMois ? 'success' : 'warning' }}">
                    <app-icon [name]="o.dansIntervalle === o.nbMois ? 'check-circle' : 'alert'" />
                    <div>Sur les {{ o.nbMois }} mois déjà observés, le réel ({{ fmt(o.reel) }}) s'écarte de {{ pct(o.ecart) }} de la prévision ({{ fmt(o.prevu) }}) ; {{ o.dansIntervalle }} mois tombent dans l'intervalle à 95 %.</div>
                  </div>
                } @else {
                  <div class="alert alert-info">
                    <app-icon name="info" />
                    <div>Le réel {{ v.a.anneePrev }} n'est pas chargé sur le serveur : la prévision ne peut pas encore être confrontée aux mois observés.</div>
                  </div>
                }
              } @else { <app-skeleton [nb]="8" /> }
            </div>
            <div class="card-footer">{{ seuils }}</div>
          </article>
        </section>

        <section class="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" aria-label="Comparaisons entre années">
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Comparaison annuelle</h2>
                <p class="card-sub">Totaux par année civile complète</p>
              </div>
            </div>
            <div class="card-body flex flex-col gap-4">
              @if (vue(); as v) {
                <app-annual-chart [donnees]="v.annuels" />
                <app-chart-help
                  quoi="Le total des sinistres de chaque année complète, et le total prévu."
                  [periode]="v.annuels.length ? v.annuels[0].annee + ' à ' + v.annuels[v.annuels.length - 1].annee + '.' : '-'"
                  lecture="Barres grises : années déclarées. Barre en pointillés : prévision. Sous chaque année, la variation sur un an. Avec un horizon de 24 mois, la deuxième année prévue apparaît aussi."
                  importance="Elle replace la prévision dans la trajectoire des années passées." />
              } @else { <div class="skeleton h-64"></div> }
            </div>
          </article>
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Comparaison entre années, mois par mois</h2>
                <p class="card-sub">Afficher ou masquer une année avec les boutons</p>
              </div>
            </div>
            <div class="card-body flex flex-col gap-4">
              @if (vue(); as v) {
                <app-seasonal-chart [series]="v.saisons" />
                <app-chart-help
                  quoi="Les sinistres de chaque mois, une courbe par année."
                  periode="Toutes les années disponibles ; par défaut, les deux dernières années déclarées et la prévision."
                  lecture="Courbe bleue en pointillés : prévision (plus claire pour la deuxième année prévue, plus incertaine). Courbe foncée : dernière année déclarée. Courbes claires : années antérieures."
                  importance="Elle montre si la prévision reproduit le profil saisonnier observé et si certaines années ont été atypiques." />
              } @else { <div class="skeleton h-64"></div> }
            </div>
          </article>
        </section>
      }
    </div>
  `,
})
export class Observatoire implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private notify = inject(Notify);

  /** Paramètre d'URL `?serie=` (liaison automatique du routeur). */
  serie = input<string | undefined>();

  readonly fmt = fmt; readonly pct = pct; readonly moisLong = moisLong; readonly moisAnnee = moisAnnee; readonly tendance = tendance;
  readonly abs = Math.abs;
  readonly seuils = SEUILS_EVOLUTION;
  readonly horizons = [12, 18, 24];
  readonly fenetres: { v: Fenetre; l: string }[] = [{ v: 24, l: '2 ans' }, { v: 36, l: '3 ans' }, { v: 0, l: 'Tout' }];

  series = signal<SerieItem[]>([]);
  serieActive = signal('national');
  mois = signal(12);
  fenetre = signal<Fenetre>(36);
  mode = signal<'graphique' | 'tableau'>('graphique');
  prev = signal<Prevision | null>(null);
  erreur = signal<unknown>(null);
  chargement = signal(false);
  private sub?: Subscription;

  vue = computed(() => {
    const p = this.prev();
    return p ? { p, a: analyserPrevision(p), annuels: totauxAnnuels(p), saisons: seriesParAnnee(p) } : null;
  });

  /** Même réponse d'API, historique restreint à la fenêtre choisie (affichage uniquement). */
  affichee = computed<Prevision | null>(() => {
    const p = this.prev(); const f = this.fenetre();
    return p && f ? { ...p, historique: p.historique.slice(-f) } : p;
  });

  periodeAffichee = computed(() => {
    const h = this.affichee()?.historique ?? [];
    return h.length ? `${moisAnnee(h[0].date)} – ${moisAnnee(h[h.length - 1].date)}` : '-';
  });

  lignesTableau = computed(() => {
    const p = this.prev(); if (!p) return [];
    const obs = new Map(p.reel_2026_observe.map(o => [o.date, o.valeur]));
    return p.prevision.map(x => {
      const o = obs.get(x.date);
      return { ...x, obs: o ?? null, ecart: o != null && x.valeur ? ((o - x.valeur) / x.valeur) * 100 : null };
    });
  });

  constructor() {
    effect(() => {
      const s = this.serie();
      if (s && s !== untracked(this.serieActive)) { this.serieActive.set(s); if (untracked(this.series).length) this.charger(); }
    });
  }

  ngOnInit() {
    if (this.serie()) this.serieActive.set(this.serie()!);
    this.api.series().subscribe({
      next: s => {
        this.series.set(s);
        if (!s.some(x => x.cle === this.serieActive())) this.serieActive.set(s[0]?.cle ?? 'national');
        this.charger();
      },
      error: e => this.erreur.set(e),
    });
  }

  choisir(cle: string) {
    this.serieActive.set(cle);
    this.router.navigate([], { queryParams: { serie: cle } });
    this.charger();
  }
  choisirHorizon(h: number) { this.mois.set(h); this.charger(); }

  charger() {
    this.sub?.unsubscribe();
    this.erreur.set(null);
    this.chargement.set(true);
    this.sub = this.api.prevision(this.serieActive(), this.mois()).subscribe({
      next: p => { this.prev.set(p); this.chargement.set(false); },
      error: e => { this.erreur.set(e); this.chargement.set(false); },
    });
  }

  badge(v: number | null) { const n = niveauEvolution(v); return n === 'neutre' ? 'primary' : n; }

  action(v: number | null): string {
    switch (niveauEvolution(v)) {
      case 'danger': return 'Hausse marquée : intégrer ce périmètre aux campagnes de prévention prioritaires et vérifier, dans le module Entreprises, les établissements les mieux classés par le modèle.';
      case 'warning': return 'Hausse modérée : maintenir la surveillance et ajuster les moyens de traitement des dossiers sur les mois de pic.';
      case 'success': return 'Baisse attendue : confirmer la tendance avec le réel des prochains mois avant de redéployer des moyens.';
      default: return 'Stabilité attendue : conserver le dispositif actuel et dimensionner les équipes sur le profil saisonnier.';
    }
  }

  exporter() {
    const p = this.prev(); if (!p) return;
    const csv = versCsv(this.lignesTableau(), [
      { cle: 'date', libelle: 'mois' }, { cle: 'valeur', libelle: 'prevu' }, { cle: 'bas', libelle: 'borne_basse_95' },
      { cle: 'haut', libelle: 'borne_haute_95' }, { cle: 'obs', libelle: 'reel_observe' },
    ]);
    telechargerTexte(`prevision_${p.serie}_${this.mois()}m.csv`, csv);
    this.notify.success('Export terminé', `Prévision « ${p.libelle} » sur ${this.mois()} mois exportée en CSV.`);
  }
}
