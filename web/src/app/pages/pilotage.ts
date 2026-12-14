import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { forkJoin, of, switchMap, catchError, map } from 'rxjs';
import { Api } from '../services/api';
import { ApiStatus } from '../core/api-status';
import { Icon } from '../core/icon';
import { Prevision, EntreprisesResp } from '../models/types';
import { analyserPrevision, extremesHistorique, niveauEvolution, seriesParAnnee, SEUILS_EVOLUTION, totauxAnnuels } from '../core/analyse';
import { fmt, pct, moisLong, moisAnnee, tendance } from '../core/format';
import { ForecastChart } from '../ui/forecast-chart';
import { AnnualChart } from '../ui/annual-chart';
import { SeasonalChart } from '../ui/seasonal-chart';
import { ChartHelp } from '../ui/chart-help';
import { DivergingBars, VolumeBars, BarItem } from '../ui/bars';
import { ErrorState, KpiSkeleton, NatureTag, Skeleton } from '../ui/states';

interface Insight { niveau: 'danger' | 'warning' | 'success' | 'info'; icone: string; titre: string; detail: string; lien?: string; query?: Record<string, string>; }

@Component({
  selector: 'app-pilotage',
  imports: [RouterLink, DatePipe, Icon, ForecastChart, AnnualChart, SeasonalChart, ChartHelp, DivergingBars, VolumeBars, ErrorState, Skeleton, KpiSkeleton, NatureTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <!-- En-tête décisionnel -->
      <header class="flex flex-col gap-4">
        <div class="page-header">
          <div>
            <div class="eyebrow">Tableau de bord</div>
            <h1 class="page-title">Vue d'ensemble de la sinistralité</h1>
            <p class="lead">Où en est la sinistralité, où va-t-elle et où agir en priorité. Les chiffres proviennent des modèles Macro (prévision), Méso (entreprises) et Micro (assurés).</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-sm" (click)="charger(true)" [disabled]="chargement()">
              <app-icon name="refresh" [size]="14" /> Actualiser
            </button>
          </div>
        </div>

        <div class="card flex flex-wrap items-end gap-x-6 gap-y-3 px-5 py-3.5">
          <label class="field w-full sm:w-64">
            <span class="field-label">Périmètre analysé</span>
            <select class="select" (change)="choisirPerimetre($any($event.target).value)" [disabled]="!previsions()">
              @for (p of previsions() ?? []; track p.serie) { <option [value]="p.serie" [selected]="p.serie === perimetre()">{{ p.libelle }}</option> }
              @if (!previsions()) { <option value="national">National</option> }
            </select>
          </label>
          @if (perimetre() !== 'national') {
            <button class="btn btn-sm btn-ghost" (click)="choisirPerimetre('national')"><app-icon name="arrow-left" [size]="14" /> Retour au national</button>
          }
          <dl class="m-0 flex flex-wrap gap-x-6 gap-y-2 text-xs">
            @if (cur(); as c) {
              <div><dt class="text-subtle">Période</dt><dd class="m-0 font-semibold text-ink">Réel {{ c.periodeReel }} · Prévision {{ c.periodePrev }}</dd></div>
            }
            @if (!erreur() && chargeA(); as t) {
              <div><dt class="text-subtle">Données chargées</dt><dd class="m-0 font-semibold text-ink">aujourd'hui à {{ t | date: 'HH:mm' }}</dd></div>
            }
            @if (provenance(); as pv) {
              <div><dt class="text-subtle">Provenance</dt><dd class="m-0 font-semibold text-ink">{{ pv }}</dd></div>
            }
          </dl>
        </div>
      </header>

      @if (erreur()) {
        <div class="card"><app-error-state [error]="erreur()" (retry)="charger(true)" /></div>
      } @else {
        <!-- 1. Situation -->
        <section class="step" aria-labelledby="s1">
          <div class="step-head"><span class="step-num">1</span><h2 id="s1" class="step-title">Situation</h2>
            @if (cur(); as c) { <span class="step-sub hidden sm:inline">· {{ c.p.libelle }}</span> }</div>
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            @if (cur(); as c) {
              <article class="card kpi">
                <div class="flex items-start justify-between gap-2"><div class="kpi-label"><app-icon name="target" [size]="14" /> Sinistres prévus en {{ c.a.anneePrev }}</div><app-nature type="prevision" /></div>
                <div class="kpi-value">{{ fmt(c.a.prevu) }}<span class="kpi-unit">sinistres</span></div>
                <div class="kpi-meta">
                  <span class="trend trend-{{ tendance(c.a.evolutionPrev) }}">
                    @if (tendance(c.a.evolutionPrev) !== 'flat') { <app-icon [name]="tendance(c.a.evolutionPrev) === 'down' ? 'arrow-down' : 'arrow-up'" [size]="13" /> }
                    {{ pct(c.a.evolutionPrev) }}
                  </span>
                  <span>par rapport au réel {{ c.a.anneeRef }}</span>
                </div>
                <p class="kpi-note">{{ phraseNiveau(c.a.evolutionPrev) }}, soit environ {{ fmt(c.a.moyenneMensuellePrevue) }} sinistres par mois. Valeur la plus probable selon le modèle, et non une certitude.</p>
              </article>
              <article class="card kpi">
                <div class="flex items-start justify-between gap-2"><div class="kpi-label"><app-icon name="layers" [size]="14" /> Réel {{ c.a.anneeRef }}</div><app-nature type="historique" /></div>
                <div class="kpi-value">{{ fmt(c.a.reelRef) }}<span class="kpi-unit">sinistres</span></div>
                <div class="kpi-meta">
                  @if (c.a.evolutionRecente != null) {
                    <span class="trend trend-{{ tendance(c.a.evolutionRecente) }}">{{ pct(c.a.evolutionRecente) }}</span>
                    <span>par rapport à {{ c.a.anneeRef - 1 }} ({{ fmt(c.a.reelRefMoins1) }})</span>
                  } @else { <span>Comparaison avec {{ c.a.anneeRef - 1 }} indisponible</span> }
                </div>
                <p class="kpi-note">Dernière année complète déclarée : c'est la base de comparaison de la prévision.</p>
              </article>
              <article class="card kpi">
                <div class="flex items-start justify-between gap-2"><div class="kpi-label"><app-icon name="trend" [size]="14" /> Tendance de fond</div><app-nature type="historique" /></div>
                @if (c.e?.croissanceMoyenne != null) {
                  <div class="kpi-value">{{ pct(c.e!.croissanceMoyenne) }}<span class="kpi-unit">par an</span></div>
                  <div class="kpi-meta"><span>moyenne {{ c.e!.premiereAnnee }}–{{ c.e!.derniereAnnee }}</span></div>
                  <p class="kpi-note">Évolution annuelle moyenne observée. Elle situe la prévision {{ c.a.anneePrev }} ({{ pct(c.a.evolutionPrev) }}) par rapport à la trajectoire passée.</p>
                } @else {
                  <div class="kpi-value">-</div>
                  <p class="kpi-note">Moins de deux années complètes : la tendance n'est pas calculable.</p>
                }
              </article>
              <article class="card kpi">
                @if (c.a.observe; as o) {
                  <div class="flex items-start justify-between gap-2"><div class="kpi-label"><app-icon name="check-circle" [size]="14" /> Écart au réel {{ c.a.anneePrev }}</div><app-nature type="observe" /></div>
                  <div class="kpi-value">{{ pct(o.ecart) }}</div>
                  <div class="kpi-meta"><span>réel comparé au prévu, sur {{ o.nbMois }} mois</span></div>
                  <p class="kpi-note">{{ o.dansIntervalle }} mois sur {{ o.nbMois }} dans l'intervalle de confiance à 95 %.</p>
                } @else {
                  <div class="flex items-start justify-between gap-2"><div class="kpi-label"><app-icon name="info" [size]="14" /> Marge d'incertitude</div><app-nature type="modele" /></div>
                  <div class="kpi-value">± {{ c.a.incertitudeMoyenne?.toFixed(0) ?? '-' }}<span class="kpi-unit">%</span></div>
                  <div class="kpi-meta"><span>autour de chaque mois prévu (intervalle à 95 %)</span></div>
                  <p class="kpi-note">Plus la marge est large, plus il faut lire la prévision comme un ordre de grandeur. Le réel {{ c.a.anneePrev }} n'étant pas chargé, la prévision ne peut pas encore être confrontée aux faits.</p>
                }
              </article>
            } @else {
              @for (i of [1, 2, 3, 4]; track i) { <app-kpi-skeleton /> }
            }
          </div>
        </section>

        <!-- 2. Évolution -->
        <section class="step" aria-labelledby="s2">
          <div class="step-head"><span class="step-num">2</span><h2 id="s2" class="step-title">Évolution</h2></div>
          <div class="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Sinistres déclarés par mois</h3>
                  @if (cur(); as c) { <p class="card-sub">{{ c.p.libelle }} · réel {{ c.periodeReel }} et prévision {{ c.periodePrev }}</p> }
                </div>
                <a class="btn btn-sm flex-none" routerLink="/previsions" [queryParams]="{ serie: perimetre() }">Analyser <app-icon name="arrow-right" [size]="14" /></a>
              </div>
              <div class="card-body flex flex-col gap-4">
                @if (cur(); as c) {
                  <app-forecast-chart [data]="c.p" [annoter]="true" />
                  <app-chart-help
                    quoi="Le nombre de sinistres déclarés chaque mois, puis la prévision du modèle SARIMA pour les 12 mois suivants."
                    [periode]="'Réel ' + c.periodeReel + ', prévision ' + c.periodePrev + '.'"
                    lecture="Ligne grise : ce qui a été déclaré. Ligne bleue : la prévision. Zone bleutée : l'intervalle dans lequel le réel devrait se situer 95 fois sur 100 si les tendances passées se maintiennent. Survolez ou utilisez les flèches du clavier pour lire un mois."
                    importance="Elle indique la charge de dossiers à prévoir mois par mois et montre si la prévision prolonge, accélère ou infléchit la tendance passée.">
                    <p class="constat">
                      Mois le plus élevé de l'historique : <strong>{{ c.e ? moisLong(c.e.max.date) : '-' }}</strong> ({{ fmt(c.e?.max?.valeur) }}) ;
                      le plus bas : <strong>{{ c.e ? moisLong(c.e.min.date) : '-' }}</strong> ({{ fmt(c.e?.min?.valeur) }}).
                      Le modèle prévoit en moyenne <strong>{{ fmt(c.a.moyenneMensuellePrevue) }}</strong> sinistres par mois en {{ c.a.anneePrev }},
                      contre {{ fmt(c.a.reelRef / 12) }} en {{ c.a.anneeRef }}.
                    </p>
                  </app-chart-help>
                } @else { <div class="skeleton h-72"></div> }
              </div>
            </article>

            <article class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Sinistres par année</h3>
                  <p class="card-sub">Totaux annuels et variation d'une année sur l'autre</p>
                </div>
              </div>
              <div class="card-body flex flex-col gap-4">
                @if (cur(); as c) {
                  <app-annual-chart [donnees]="c.annuels" />
                  <app-chart-help
                    quoi="Le total des sinistres de chaque année civile complète, et le total prévu pour l'année suivante."
                    [periode]="c.annuels.length ? c.annuels[0].annee + ' à ' + c.annuels[c.annuels.length - 1].annee + ' (dernière année : prévision).' : '-'"
                    lecture="Barres grises : années déclarées. Barre en pointillés : année prévue. Sous chaque année, la variation par rapport à la précédente (rouge = hausse, vert = baisse)."
                    importance="Elle permet de comparer les années entre elles et de vérifier si la prévision s'inscrit dans la trajectoire observée.">
                    @if (anneeMax(); as m) {
                      <p class="constat">Année réelle la plus chargée : <strong>{{ m.annee }}</strong> ({{ fmt(m.total) }} sinistres). Prévision {{ c.a.anneePrev }} : <strong>{{ fmt(c.a.prevu) }}</strong>.</p>
                    }
                  </app-chart-help>
                } @else { <div class="skeleton h-64"></div> }
              </div>
            </article>
          </div>
        </section>

        <!-- 3 et 4. Répartition et zones de risque -->
        <div class="grid gap-6 lg:grid-cols-2">
          <section class="step" aria-labelledby="s3">
            <div class="step-head"><span class="step-num">3</span><h2 id="s3" class="step-title">Répartition</h2></div>
            <article class="card flex-1">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Volumes prévus par secteur</h3>
                  @if (nat(); as n) { <p class="card-sub">Sinistres prévus en {{ n.a.anneePrev }} et part du total des secteurs</p> }
                </div>
                <app-nature type="prevision" />
              </div>
              <div class="card-body flex flex-col gap-4">
                @if (secteursVolume().length) {
                  <app-volume-bars [items]="secteursVolume()" [total]="totalSecteurs()" />
                  <app-chart-help
                    quoi="Le nombre de sinistres prévus dans chaque secteur modélisé, comparé au réel de l'année précédente."
                    [periode]="'Prévision ' + (nat()?.a?.anneePrev ?? '') + ' ; repère : réel ' + (nat()?.a?.anneeRef ?? '') + '.'"
                    lecture="Barre bleue : volume prévu. Trait noir : réel de l'année de référence. Si la barre dépasse le trait, une hausse est attendue."
                    importance="Les secteurs les plus volumineux concentrent la charge de gestion des dossiers, même lorsque leur évolution est modérée.">
                    @if (secteursVolume()[0]; as g) {
                      <p class="constat"><strong>{{ g.libelle }}</strong> représente {{ part(g.valeur) }} des sinistres prévus dans les secteurs modélisés.
                        @if (nat(); as n) { Somme des secteurs : {{ fmt(totalSecteurs()) }}, modèle national : {{ fmt(n.a.prevu) }} ({{ pct(ecartSommeNational()) }}), car chaque série a son propre modèle. }
                      </p>
                    }
                  </app-chart-help>
                } @else { <app-skeleton [nb]="7" /> }
              </div>
            </article>
          </section>

          <section class="step" aria-labelledby="s4">
            <div class="step-head"><span class="step-num">4</span><h2 id="s4" class="step-title">Zones de risque</h2></div>
            <article class="card flex-1">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Évolution prévue par secteur</h3>
                  @if (nat(); as n) { <p class="card-sub">Prévision {{ n.a.anneePrev }} comparée au réel {{ n.a.anneeRef }} · cliquer sur un secteur pour l'analyser</p> }
                </div>
                <app-nature type="prevision" />
              </div>
              <div class="card-body flex flex-col gap-4">
                @if (secteurs().length) {
                  <app-diverging-bars [items]="secteurs()" [selection]="perimetre()" (choisir)="choisirPerimetre($event)" />
                  <app-chart-help
                    quoi="La variation attendue des sinistres dans chaque secteur, en pourcentage."
                    [periode]="'Prévision ' + (nat()?.a?.anneePrev ?? '') + ' comparée au réel ' + (nat()?.a?.anneeRef ?? '') + '.'"
                    [lecture]="lectureRisque"
                    importance="Une hausse signale un secteur où les actions de prévention ont le plus de chances d'éviter des sinistres supplémentaires. Un clic met à jour les étapes 1, 2 et 5 pour ce secteur.">
                    <p class="constat">{{ constatRisque() }}</p>
                  </app-chart-help>
                } @else { <app-skeleton [nb]="7" /> }
              </div>
            </article>
          </section>
        </div>

        <!-- 5. Analyse détaillée -->
        <section class="step" aria-labelledby="s5">
          <div class="step-head"><span class="step-num">5</span><h2 id="s5" class="step-title">Analyse détaillée</h2>
            @if (cur(); as c) { <span class="step-sub hidden sm:inline">· saisonnalité, {{ c.p.libelle }}</span> }</div>
          <article class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Comparaison des années, mois par mois</h3>
                <p class="card-sub">Afficher ou masquer une année avec les boutons ci-dessous</p>
              </div>
            </div>
            <div class="card-body flex flex-col gap-4">
              @if (cur(); as c) {
                <app-seasonal-chart [series]="c.saisons" />
                <app-chart-help
                  quoi="Les sinistres de chaque mois, une courbe par année, pour repérer les mois structurellement chargés."
                  [periode]="'Années ' + c.periodeAnnees + '.'"
                  lecture="Courbe bleue en pointillés : prévision. Courbe foncée : dernière année déclarée. Courbes claires : années antérieures. Des courbes qui montent et descendent aux mêmes mois indiquent une saisonnalité stable."
                  importance="Une saisonnalité stable permet d'anticiper les pics de charge et de programmer les campagnes de prévention avant les mois à risque.">
                  @if (c.a.saisonPic) {
                    <p class="constat">En moyenne sur l'historique, <strong>{{ c.a.saisonPic.mois }}</strong> dépasse la moyenne mensuelle de {{ pct(c.a.saisonPic.indice) }}
                      et <strong>{{ c.a.saisonCreux?.mois }}</strong> se situe à {{ pct(c.a.saisonCreux?.indice) }}.
                      Mois le plus chargé prévu en {{ c.a.anneePrev }} : <strong>{{ c.a.moisPic ? moisLong(c.a.moisPic.date) : '-' }}</strong> ({{ fmt(c.a.moisPic?.valeur) }}).</p>
                  }
                </app-chart-help>
              } @else { <div class="skeleton h-72"></div> }
            </div>
          </article>
        </section>

        <!-- 6 et 7. Points d'attention et actions -->
        <div class="grid gap-6 lg:grid-cols-2">
          <section class="step" aria-labelledby="s6">
            <div class="step-head"><span class="step-num">6</span><h2 id="s6" class="step-title">Points d'attention</h2></div>
            <article class="card flex-1">
              <div class="card-body">
                <p class="mb-3 text-xs text-muted">Constats calculés à partir des prévisions et de l'état des données, sans interprétation ajoutée.</p>
                @if (insights().length) {
                  <ul class="insights">
                    @for (i of insights(); track i.titre) {
                      <li>
                        <span class="insight-icon {{ i.niveau }}"><app-icon [name]="i.icone" [size]="15" /></span>
                        <div class="min-w-0">
                          <div class="font-semibold text-ink">{{ i.titre }}</div>
                          <div class="text-sm text-muted">{{ i.detail }}</div>
                          @if (i.lien) { <a class="link mt-1 inline-block text-xs" [routerLink]="i.lien" [queryParams]="i.query">Voir le détail</a> }
                        </div>
                      </li>
                    }
                  </ul>
                } @else { <app-skeleton [nb]="6" /> }
              </div>
            </article>
          </section>

          <section class="step" aria-labelledby="s7">
            <div class="step-head"><span class="step-num">7</span><h2 id="s7" class="step-title">Actions possibles</h2></div>
            <div class="flex flex-1 flex-col gap-3">
              <a routerLink="/previsions" [queryParams]="{ serie: perimetre() }" class="card group flex gap-3 p-4 text-body no-underline transition-colors hover:border-primary-soft hover:bg-primary-subtle">
                <span class="grid size-9 flex-none place-items-center rounded-md bg-primary-subtle text-primary"><app-icon name="trend" [size]="16" /></span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2 font-semibold text-ink">Dimensionner les moyens <span class="badge">Macro</span><app-nature type="recommandation" /></div>
                  @if (cur(); as c) {
                    <p class="mt-1 text-sm text-muted">Prévoir environ {{ fmt(c.a.moyenneMensuellePrevue) }} dossiers par mois en {{ c.a.anneePrev }} ({{ c.p.libelle }}), avec un pic attendu en {{ c.a.moisPic ? moisLong(c.a.moisPic.date) : '-' }} ({{ fmt(c.a.moisPic?.valeur) }}).</p>
                  } @else { <p class="mt-1 text-sm text-muted">Prévision mensuelle nationale et sectorielle.</p> }
                </div>
                <app-icon name="chevron-right" [size]="16" class="self-center text-subtle group-hover:text-primary" />
              </a>
              <a routerLink="/entreprises" class="card group flex gap-3 p-4 text-body no-underline transition-colors hover:border-primary-soft hover:bg-primary-subtle">
                <span class="grid size-9 flex-none place-items-center rounded-md bg-primary-subtle text-primary"><app-icon name="building" [size]="16" /></span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2 font-semibold text-ink">Cibler les inspections <span class="badge">Méso</span><app-nature type="recommandation" /></div>
                  @if (top1(); as t) {
                    <p class="mt-1 text-sm text-muted">Commencer par les {{ fmt(t.nb_resultats ?? t.nb_affichees) }} entreprises du 1 % le mieux classé par le modèle, sur {{ fmt(t.total_entreprises) }} entreprises scorées.</p>
                  } @else if (status.mesoDisponible() === false) {
                    <p class="mt-1 text-sm text-muted">Classement indisponible : les données entreprises ne sont pas chargées sur le serveur.</p>
                  } @else { <p class="mt-1 text-sm text-muted">Classement des entreprises par probabilité de devenir prioritaires.</p> }
                </div>
                <app-icon name="chevron-right" [size]="16" class="self-center text-subtle group-hover:text-primary" />
              </a>
              <a routerLink="/assures" class="card group flex gap-3 p-4 text-body no-underline transition-colors hover:border-primary-soft hover:bg-primary-subtle">
                <span class="grid size-9 flex-none place-items-center rounded-md bg-primary-subtle text-primary"><app-icon name="user" [size]="16" /></span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2 font-semibold text-ink">Orienter la médecine du travail <span class="badge">Micro</span><app-nature type="recommandation" /></div>
                  <p class="mt-1 text-sm text-muted">Estimer l'exposition d'un assuré et obtenir des recommandations, avec un seuil d'alerte à {{ seuilMicro() }}.</p>
                </div>
                <app-icon name="chevron-right" [size]="16" class="self-center text-subtle group-hover:text-primary" />
              </a>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class Pilotage implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  status = inject(ApiStatus);

  readonly fmt = fmt; readonly pct = pct; readonly moisLong = moisLong; readonly tendance = tendance;
  readonly lectureRisque = `À droite de l'axe (rouge) : hausse attendue. À gauche (vert) : baisse. ${SEUILS_EVOLUTION}`;

  previsions = signal<Prevision[] | null>(null);
  top1 = signal<EntreprisesResp | null>(null);
  erreur = signal<unknown>(null);
  chargement = signal(false);
  chargeA = signal<Date | null>(null);

  /** Périmètre dans l'URL : le bouton Précédent du navigateur ramène au périmètre antérieur. */
  perimetre = toSignal(this.route.queryParamMap.pipe(map(q => q.get('perimetre') ?? 'national')), { initialValue: 'national' });

  private analyser(p: Prevision) {
    const h = p.historique; const pr = p.prevision;
    const annuels = totauxAnnuels(p);
    return {
      p, a: analyserPrevision(p), e: extremesHistorique(p), annuels, saisons: seriesParAnnee(p),
      periodeReel: h.length ? `${moisAnnee(h[0].date)} – ${moisAnnee(h[h.length - 1].date)}` : '-',
      periodePrev: pr.length ? `${moisAnnee(pr[0].date)} – ${moisAnnee(pr[pr.length - 1].date)}` : '-',
      periodeAnnees: h.length ? `${h[0].date.slice(0, 4)} à ${(pr[pr.length - 1] ?? h[h.length - 1]).date.slice(0, 4)}` : '-',
    };
  }

  nat = computed(() => {
    const p = this.previsions()?.find(x => x.serie === 'national');
    return p ? this.analyser(p) : null;
  });

  cur = computed(() => {
    const ps = this.previsions(); if (!ps) return null;
    const p = ps.find(x => x.serie === this.perimetre());
    return p ? this.analyser(p) : this.nat();
  });

  anneeMax = computed(() => {
    const reels = this.cur()?.annuels.filter(t => t.type === 'reel') ?? [];
    return reels.length ? reels.reduce((a, b) => (b.total > a.total ? b : a)) : null;
  });

  provenance = computed(() => {
    const s = this.status.sante()?.donnees?.macro.source;
    return s === 'modeles' ? 'Séries enregistrées avec les modèles SARIMA'
      : s === 'donnees' ? 'Base des sinistres déclarés, agrégée au démarrage du serveur' : null;
  });

  private sect = computed(() => (this.previsions() ?? []).filter(p => p.serie !== 'national'));

  secteurs = computed<BarItem[]>(() => this.sect()
    .map(p => ({ cle: p.serie, libelle: p.libelle, valeur: p.total_prevu, reference: p.total_reel_2025, variation: p.evolution_pct }))
    .sort((a, b) => (b.variation ?? 0) - (a.variation ?? 0)));

  secteursVolume = computed<BarItem[]>(() => [...this.secteurs()].sort((a, b) => b.valeur - a.valeur));
  totalSecteurs = computed(() => this.sect().reduce((s, p) => s + p.total_prevu, 0));
  ecartSommeNational = computed(() => {
    const n = this.nat(); const t = this.totalSecteurs();
    return n && n.a.prevu ? ((t - n.a.prevu) / n.a.prevu) * 100 : null;
  });

  part(v: number): string {
    const t = this.totalSecteurs();
    return t ? `${Math.round((v / t) * 100)} %` : '-';
  }

  constatRisque = computed(() => {
    const s = this.secteurs();
    const hausses = s.filter(x => (x.variation ?? 0) >= 5);
    const baisses = s.filter(x => (x.variation ?? 0) <= -1);
    const fort = s[0];
    const parts = [];
    parts.push(hausses.length
      ? `${hausses.length} secteur${hausses.length > 1 ? 's' : ''} sur ${s.length} en hausse d'au moins 5 %.`
      : `Aucun secteur en hausse d'au moins 5 %.`);
    if (fort && (fort.variation ?? 0) > 0) parts.push(`Plus forte hausse attendue : ${fort.libelle} (${pct(fort.variation)}).`);
    if (baisses.length) parts.push(`${baisses.length} secteur${baisses.length > 1 ? 's' : ''} en baisse.`);
    return parts.join(' ');
  });

  seuilMicro = computed(() => {
    const s = this.status.sante()?.donnees?.micro.seuil;
    return s != null ? `${Math.round(s * 100)} %` : '-';
  });

  insights = computed<Insight[]>(() => {
    const n = this.nat(); const c = this.cur(); if (!n || !c) return [];
    const out: Insight[] = [];
    const niv = niveauEvolution(c.a.evolutionPrev);
    out.push({
      niveau: niv === 'neutre' ? 'info' : niv, icone: tendance(c.a.evolutionPrev) === 'down' ? 'arrow-down' : 'trend',
      titre: `${c.p.libelle} : ${pct(c.a.evolutionPrev)} attendu en ${c.a.anneePrev}`,
      detail: `${fmt(c.a.prevu)} sinistres prévus contre ${fmt(c.a.reelRef)} déclarés en ${c.a.anneeRef}.` +
        (c.a.evolutionRecente != null ? ` Évolution ${c.a.anneeRef - 1}-${c.a.anneeRef} : ${pct(c.a.evolutionRecente)}.` : '') +
        (c.e?.croissanceMoyenne != null ? ` Tendance moyenne ${c.e.premiereAnnee}-${c.e.derniereAnnee} : ${pct(c.e.croissanceMoyenne)} par an.` : ''),
      lien: '/previsions', query: { serie: c.p.serie },
    });

    const hausses = this.secteurs().filter(s => (s.variation ?? 0) >= 5);
    if (hausses.length) {
      out.push({
        niveau: 'danger', icone: 'alert',
        titre: `${hausses.length} secteur${hausses.length > 1 ? 's' : ''} en hausse d'au moins 5 %`,
        detail: hausses.map(h => `${h.libelle} (${pct(h.variation)}, ${fmt(h.reference)} → ${fmt(h.valeur)})`).join(' · ') +
          '. Ces secteurs sont les premiers candidats aux campagnes de prévention.',
        lien: '/previsions', query: { serie: hausses[0].cle },
      });
    }
    const vigilance = this.secteurs().filter(s => (s.variation ?? 0) >= 1 && (s.variation ?? 0) < 5);
    if (vigilance.length) {
      out.push({
        niveau: 'warning', icone: 'eye', titre: `${vigilance.length} secteur${vigilance.length > 1 ? 's' : ''} en vigilance (+1 à +5 %)`,
        detail: vigilance.map(h => `${h.libelle} ${pct(h.variation)}`).join(' · ') + '.',
      });
    }
    const baisses = this.secteurs().filter(s => (s.variation ?? 0) <= -1);
    if (baisses.length) {
      out.push({ niveau: 'success', icone: 'arrow-down', titre: `Secteur${baisses.length > 1 ? 's' : ''} en baisse`, detail: baisses.map(h => `${h.libelle} ${pct(h.variation)}`).join(' · ') + '.' });
    }
    if (c.a.moisPic) {
      out.push({
        niveau: 'info', icone: 'calendar', titre: `Pic attendu en ${moisLong(c.a.moisPic.date)}`,
        detail: `${fmt(c.a.moisPic.valeur)} sinistres prévus ce mois-là, pour une moyenne prévue de ${fmt(c.a.moyenneMensuellePrevue)} par mois (${c.p.libelle}).`,
      });
    }
    if (this.status.mesoDisponible() === false) {
      out.push({
        niveau: 'warning', icone: 'database', titre: 'Classement des entreprises indisponible',
        detail: "Les données entreprises et sinistres ne sont pas chargées sur le serveur : le module Méso ne peut pas produire de liste d'inspection.",
        lien: '/systeme',
      });
    }
    return out;
  });

  ngOnInit() { this.charger(); }

  charger(forcer = false) {
    if (forcer) { this.api.invalider(); this.status.verifier(); }
    this.erreur.set(null);
    this.chargement.set(true);
    if (forcer) this.previsions.set(null);
    this.api.series().pipe(
      switchMap(series => forkJoin(series.map(s => this.api.prevision(s.cle)))),
    ).subscribe({
      next: p => { this.previsions.set(p); this.chargement.set(false); this.chargeA.set(new Date()); },
      error: e => { this.erreur.set(e); this.chargement.set(false); },
    });
    this.api.entreprises({ top: 1, page: 1, taille: 10 }).pipe(catchError(() => of(null))).subscribe(r => {
      this.top1.set(r && r.total_entreprises > 0 ? r : null);
    });
  }

  choisirPerimetre(cle: string) {
    this.router.navigate([], {
      relativeTo: this.route, queryParams: { perimetre: cle === 'national' ? null : cle }, queryParamsHandling: 'merge',
    });
  }

  phraseNiveau(v: number | null): string {
    return ({ danger: 'Hausse marquée attendue', warning: 'Hausse modérée attendue', success: 'Baisse attendue', neutre: 'Stabilité attendue' })[niveauEvolution(v)];
  }
}
