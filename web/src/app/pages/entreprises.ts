import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { Api } from '../services/api';
import { Icon } from '../core/icon';
import { Notify } from '../core/notify';
import { Confirm } from '../core/confirm';
import { MesoState } from '../core/meso-state';
import { niveauClassement, NiveauClassement } from '../core/analyse';
import { Entreprise, EntreprisesResp, FiltresEntreprises } from '../models/types';
import { fmt, scorePct, telechargerTexte, trierModalites, versCsv } from '../core/format';
import { ErrorState, EmptyState, NatureTag, Skeleton } from '../ui/states';
import { FicheEntrepriseDrawer } from '../ui/fiche-entreprise';

interface ColDef { libelle: string; num?: boolean; triable: boolean; }

const COLS: Record<string, ColDef> = {
  rang: { libelle: 'Rang', num: true, triable: true },
  priorite: { libelle: 'Priorité', triable: false },
  entreprise_id: { libelle: 'Entreprise', triable: true },
  classe_effectif: { libelle: 'Effectif', triable: true },
  classe_masse_salariale: { libelle: 'Masse salariale', triable: true },
  statut: { libelle: 'Statut', triable: true },
  accidents_annee: { libelle: "Accidents de l'année", num: true, triable: true },
  accidents_avant: { libelle: 'Accidents passés', num: true, triable: true },
  deces_avant: { libelle: 'Décès passés', num: true, triable: true },
  score_risque: { libelle: 'Score de risque', num: true, triable: true },
};

type Ligne = Entreprise & { niveau: NiveauClassement | null };

@Component({
  selector: 'app-entreprises',
  imports: [Icon, ErrorState, EmptyState, Skeleton, NatureTag, FicheEntrepriseDrawer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'fermerMenus($event)', '(document:pointerup)': 'finRedim()', '(document:pointermove)': 'redim($event)' },
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <div class="eyebrow">Analyse Méso · modèle XGBoost</div>
          <h1 class="page-title">Entreprises à inspecter</h1>
          <p class="lead">Classement des entreprises selon leur probabilité estimée de devenir prioritaires l'année suivante (au moins 2 accidents ou 1 décès). Cliquez sur une entreprise pour comprendre son score.</p>
        </div>
      </header>

      @if (resp(); as r) {
        @if (r.total_entreprises > 0) {
          <section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Synthèse du périmètre">
            <div class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Périmètre d'inspection</div><app-nature type="modele" /></div>
              <div class="kpi-value">{{ fmt(perimetre()) }}<span class="kpi-unit">entreprises</span></div>
              <p class="kpi-note">Le top {{ etat.requete().top }} % du classement : celles que le modèle estime les plus susceptibles de devenir prioritaires.</p>
            </div>
            <div class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Portefeuille scoré</div><app-nature type="historique" libelle="Données déclarées" /></div>
              <div class="kpi-value">{{ fmt(r.total_entreprises) }}<span class="kpi-unit">entreprises</span></div>
              <p class="kpi-note">Entreprises actives dans les données, toutes notées par le modèle.</p>
            </div>
            <div class="card kpi">
              <div class="kpi-label">Résultats affichés</div>
              <div class="kpi-value">{{ fmt(r.nb_resultats ?? r.nb_affichees) }}<span class="kpi-unit">entreprises</span></div>
              <p class="kpi-note">{{ nbFiltres() ? nbFiltres() + ' filtre' + (nbFiltres() > 1 ? 's' : '') + ' appliqué' + (nbFiltres() > 1 ? 's' : '') + ' au périmètre.' : 'Aucun filtre : tout le périmètre est affiché.' }}</p>
            </div>
            <div class="card kpi">
              <div class="flex items-start justify-between gap-2"><div class="kpi-label">Fiabilité du classement</div><app-nature type="modele" /></div>
              <div class="kpi-value">69,5<span class="kpi-unit">%</span></div>
              <p class="kpi-note">En validation, inspecter le top 1 % a permis de retrouver environ 69,5 % des entreprises devenues prioritaires. Les autres n'auraient pas été repérées.</p>
            </div>
          </section>
        }
      }

      <section class="card">
        <div class="table-toolbar">
          <div class="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <div class="input-group w-full sm:w-60">
              <app-icon name="search" [size]="15" />
              <input class="input" type="search" placeholder="Rechercher un identifiant…" aria-label="Rechercher une entreprise par identifiant"
                     [value]="etat.requete().q ?? ''" (input)="recherche$.next($any($event.target).value)" />
            </div>
            <select class="select w-full sm:w-auto sm:max-w-48" aria-label="Filtrer par effectif" (change)="filtrer('classe_effectif', $any($event.target).value)">
              <option value="">Tous effectifs</option>
              @for (v of filtres()?.classe_effectif ?? []; track v) { <option [value]="v" [selected]="etat.requete().classe_effectif === v">{{ v }}</option> }
            </select>
            <select class="select w-full sm:w-auto sm:max-w-48" aria-label="Filtrer par masse salariale" (change)="filtrer('classe_masse_salariale', $any($event.target).value)">
              <option value="">Toutes masses salariales</option>
              @for (v of filtres()?.classe_masse_salariale ?? []; track v) { <option [value]="v" [selected]="etat.requete().classe_masse_salariale === v">{{ v }}</option> }
            </select>
            <select class="select w-full sm:w-auto sm:max-w-60" aria-label="Filtrer par statut" (change)="filtrer('statut', $any($event.target).value)">
              <option value="">Tous statuts</option>
              @for (v of filtres()?.statut ?? []; track v) { <option [value]="v" [selected]="etat.requete().statut === v">{{ v }}</option> }
            </select>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="segmented" role="group" aria-label="Part du portefeuille">
              @for (t of tops; track t) {
                <button type="button" [attr.aria-pressed]="etat.requete().top === t" (click)="etat.maj({ top: t })">Top {{ t }} %</button>
              }
            </div>
            <div class="relative hidden md:block">
              <button class="btn btn-sm" (click)="basculerMenu('colonnes', $event)" [attr.aria-expanded]="menu() === 'colonnes'"><app-icon name="columns" [size]="14" /> Colonnes</button>
              @if (menu() === 'colonnes') {
                <div class="menu" (click)="$event.stopPropagation()">
                  @for (c of etat.colonnes(); track c.cle) {
                    <label><input type="checkbox" class="check" [checked]="c.visible" [disabled]="c.cle === 'entreprise_id'" (change)="basculerColonne(c.cle)" /> {{ def(c.cle).libelle }}</label>
                  }
                  <button class="btn btn-ghost btn-sm mt-1 w-full" (click)="etat.reinitialiserColonnes()">Rétablir par défaut</button>
                </div>
              }
            </div>
            <div class="relative">
              <button class="btn btn-sm btn-primary" (click)="basculerMenu('export', $event)" [attr.aria-expanded]="menu() === 'export'" [disabled]="!resp()?.total_entreprises"><app-icon name="download" [size]="14" /> Exporter</button>
              @if (menu() === 'export') {
                <div class="menu" (click)="$event.stopPropagation()">
                  <a class="menu-item" [href]="urlExport()" download (click)="exportServeur()">
                    <b>Périmètre filtré (CSV)</b><span>{{ fmt(resp()?.nb_resultats ?? 0) }} entreprises, tous filtres appliqués</span>
                  </a>
                  <button class="menu-item" (click)="exporterSelection()" [disabled]="!selection().size">
                    <b>Sélection (CSV)</b><span>{{ selection().size }} entreprise{{ selection().size > 1 ? 's' : '' }} cochée{{ selection().size > 1 ? 's' : '' }}</span>
                  </button>
                </div>
              }
            </div>
          </div>
        </div>

        @if (nbFiltres()) {
          <div class="chips px-5 pb-3">
            <span class="text-xs text-subtle">Filtres actifs :</span>
            @if (etat.requete().q) { <span class="chip">Identifiant contient « {{ etat.requete().q }} »<button (click)="etat.maj({ q: undefined })" aria-label="Retirer la recherche"><app-icon name="x" [size]="12" /></button></span> }
            @if (etat.requete().classe_effectif) { <span class="chip">Effectif {{ etat.requete().classe_effectif }}<button (click)="etat.maj({ classe_effectif: undefined })" aria-label="Retirer le filtre effectif"><app-icon name="x" [size]="12" /></button></span> }
            @if (etat.requete().classe_masse_salariale) { <span class="chip">Masse salariale {{ etat.requete().classe_masse_salariale }}<button (click)="etat.maj({ classe_masse_salariale: undefined })" aria-label="Retirer le filtre masse salariale"><app-icon name="x" [size]="12" /></button></span> }
            @if (etat.requete().statut) { <span class="chip">{{ etat.requete().statut }}<button (click)="etat.maj({ statut: undefined })" aria-label="Retirer le filtre statut"><app-icon name="x" [size]="12" /></button></span> }
            <button class="btn btn-ghost btn-sm" (click)="etat.reinitialiserFiltres()">Tout retirer</button>
          </div>
        }

        @if (selection().size) {
          <div class="flex flex-wrap items-center gap-2 border-t border-primary-soft bg-primary-subtle px-5 py-2.5 text-sm" role="status">
            <app-icon name="check-circle" [size]="15" class="text-primary" />
            <span class="font-semibold text-primary">{{ selection().size }} entreprise{{ selection().size > 1 ? 's' : '' }} sélectionnée{{ selection().size > 1 ? 's' : '' }}</span>
            <span class="hidden text-xs text-muted sm:inline">(conservée{{ selection().size > 1 ? 's' : '' }} en changeant de page)</span>
            <span class="flex-1"></span>
            <button class="btn btn-sm" (click)="exporterSelection()"><app-icon name="download" [size]="14" /> Exporter la sélection</button>
            <button class="btn btn-sm btn-ghost" (click)="effacerSelection()"><app-icon name="x" [size]="14" /> Effacer</button>
          </div>
        }

        @if (chargement()) { <div class="progress-line"></div> } @else { <div class="h-0.5"></div> }

        @if (erreur()) {
          <app-error-state [error]="erreur()" (retry)="charger()" />
        } @else if (resp(); as r) {
          @if (r.total_entreprises === 0) {
            <app-empty-state icon="database" titre="Classement des entreprises indisponible"
              message="Le serveur n'a pas chargé les données entreprises et sinistres nécessaires au modèle Méso. Le classement s'affichera dès que ces données seront disponibles (lancer les notebooks 0 et 1, puis redémarrer l'API).">
              <button class="btn btn-sm" (click)="charger()"><app-icon name="refresh" [size]="14" /> Vérifier à nouveau</button>
            </app-empty-state>
          } @else if (!r.entreprises.length) {
            <app-empty-state icon="search" titre="Aucune entreprise ne correspond"
              message="Aucune entreprise du périmètre sélectionné ne correspond aux filtres. Élargissez le périmètre (top %) ou retirez un filtre.">
              <button class="btn btn-sm" (click)="etat.reinitialiserFiltres()">Retirer les filtres</button>
            </app-empty-state>
          } @else {
            <!-- Vue tableau (tablette et ordinateur) -->
            <div class="table-wrap hidden max-h-[calc(100vh-330px)] min-h-60 transition-opacity md:block" [class.opacity-60]="chargement()">
              <table class="table" [style.min-width.px]="largeurTotale()">
                <caption class="sr-only">Entreprises classées par score de risque, page {{ r.page }} sur {{ r.nb_pages }}</caption>
                <colgroup>
                  <col class="w-11" />
                  @for (c of colonnesVisibles(); track c.cle) { <col [style.width.px]="c.largeur" /> }
                </colgroup>
                <thead>
                  <tr>
                    <th><input type="checkbox" class="check" aria-label="Sélectionner toutes les lignes de la page"
                               [checked]="pageSelectionnee()" [indeterminate]="pagePartielle()" (change)="basculerPage()" /></th>
                    @for (c of colonnesVisibles(); track c.cle) {
                      <th scope="col" class="relative whitespace-normal" [class.num]="def(c.cle).num" [attr.aria-sort]="def(c.cle).triable ? ariaSort(c.cle) : null">
                        @if (def(c.cle).triable) {
                          <button class="th-sort" [class.justify-end]="def(c.cle).num" (click)="trier(c.cle)">
                            <span class="whitespace-normal">{{ def(c.cle).libelle }}</span>
                            <app-icon [name]="iconeTri(c.cle)" [size]="12" [stroke]="etat.requete().tri === c.cle ? 2.6 : 1.6" />
                          </button>
                        } @else { {{ def(c.cle).libelle }} }
                        <span class="th-resize" [class.dragging]="redimCol === c.cle" (pointerdown)="debutRedim(c.cle, $event)" (click)="$event.stopPropagation()" aria-hidden="true"></span>
                      </th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (e of lignes(); track e.entreprise_id) {
                    <tr class="clickable" [class.is-selected]="selection().has(e.entreprise_id)" [class.is-active]="ficheId() === e.entreprise_id"
                        (click)="ouvrir(e)" (keydown.enter)="ouvrir(e)" tabindex="0" [attr.aria-label]="'Ouvrir la fiche de ' + e.entreprise_id">
                      <td (click)="$event.stopPropagation()"><input type="checkbox" class="check" [checked]="selection().has(e.entreprise_id)" (change)="basculer(e.entreprise_id)" [attr.aria-label]="'Sélectionner ' + e.entreprise_id" /></td>
                      @for (c of colonnesVisibles(); track c.cle) {
                        @switch (c.cle) {
                          @case ('rang') { <td class="num text-muted">{{ fmt(e.rang) }}</td> }
                          @case ('priorite') {
                            <td>@if (e.niveau; as n) { <span class="badge" [class]="n.ton === 'neutre' ? '' : 'badge-' + n.ton">{{ n.libelle }}</span> }</td>
                          }
                          @case ('entreprise_id') { <td class="font-mono text-xs" [title]="e.entreprise_id">{{ e.entreprise_id }}</td> }
                          @case ('statut') { <td [title]="e.statut">{{ e.statut }}</td> }
                          @case ('score_risque') {
                            <td class="num">
                              <span class="scorebar">
                                <span class="tabular-nums">{{ scorePct(e.score_risque) }}</span>
                                <span class="scorebar-track"><span class="scorebar-fill" [style.width.%]="e.score_risque * 100"></span></span>
                              </span>
                            </td>
                          }
                          @default { <td [class.num]="def(c.cle).num">{{ def(c.cle).num ? fmt($any(e)[c.cle]) : $any(e)[c.cle] }}</td> }
                        }
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Vue cartes (smartphone) -->
            <ul class="m-0 flex list-none flex-col gap-2 border-t border-line p-3 md:hidden" [class.opacity-60]="chargement()">
              @for (e of lignes(); track e.entreprise_id) {
                <li class="flex items-stretch gap-1 rounded-md border" [class]="selection().has(e.entreprise_id) ? 'border-primary-soft bg-primary-subtle' : 'border-line bg-surface'">
                  <label class="grid w-11 flex-none cursor-pointer place-items-center">
                    <input type="checkbox" class="check" [checked]="selection().has(e.entreprise_id)" (change)="basculer(e.entreprise_id)" [attr.aria-label]="'Sélectionner ' + e.entreprise_id" />
                  </label>
                  <button type="button" class="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 border-0 bg-transparent py-3 pr-3 text-left" (click)="ouvrir(e)">
                    <span class="flex items-center justify-between gap-2">
                      <span class="truncate font-mono text-xs font-semibold text-ink">#{{ fmt(e.rang) }} · {{ e.entreprise_id }}</span>
                      <span class="flex-none text-md font-bold text-ink tabular-nums">{{ scorePct(e.score_risque) }}</span>
                    </span>
                    <span class="flex flex-wrap items-center gap-1.5">
                      @if (e.niveau; as n) { <span class="badge" [class]="n.ton === 'neutre' ? '' : 'badge-' + n.ton">{{ n.libelle }}</span> }
                      <span class="text-xs text-muted">{{ e.classe_effectif }} · {{ fmt(e.accidents_annee) }} accident{{ e.accidents_annee > 1 ? 's' : '' }} cette année</span>
                    </span>
                    <span class="truncate text-xs text-subtle">{{ e.statut }}</span>
                  </button>
                </li>
              }
            </ul>

            <div class="table-footer">
              <span>{{ fmt(debut()) }}–{{ fmt(fin()) }} sur {{ fmt(r.nb_resultats ?? r.nb_affichees) }} résultats</span>
              <div class="flex flex-wrap items-center gap-1.5">
                <label class="hidden text-subtle sm:inline" for="taille">Lignes par page</label>
                <select id="taille" class="select select-sm hidden sm:block" (change)="etat.maj({ taille: +$any($event.target).value })">
                  @for (t of tailles; track t) { <option [value]="t" [selected]="etat.requete().taille === t">{{ t }}</option> }
                </select>
                <button class="btn btn-sm btn-icon" (click)="page(1)" [disabled]="(r.page ?? 1) <= 1" aria-label="Première page"><app-icon name="chevron-left" [size]="14" /><app-icon name="chevron-left" [size]="14" class="-ml-2" /></button>
                <button class="btn btn-sm btn-icon" (click)="page((r.page ?? 1) - 1)" [disabled]="(r.page ?? 1) <= 1" aria-label="Page précédente"><app-icon name="chevron-left" [size]="14" /></button>
                <span class="px-1 tabular-nums">Page {{ r.page }} / {{ r.nb_pages }}</span>
                <button class="btn btn-sm btn-icon" (click)="page((r.page ?? 1) + 1)" [disabled]="(r.page ?? 1) >= (r.nb_pages ?? 1)" aria-label="Page suivante"><app-icon name="chevron-right" [size]="14" /></button>
                <button class="btn btn-sm btn-icon" (click)="page(r.nb_pages ?? 1)" [disabled]="(r.page ?? 1) >= (r.nb_pages ?? 1)" aria-label="Dernière page"><app-icon name="chevron-right" [size]="14" /><app-icon name="chevron-right" [size]="14" class="-ml-2" /></button>
              </div>
            </div>
          }
        } @else {
          <div class="card-body"><app-skeleton [nb]="10" [hauteur]="22" /></div>
        }
      </section>
    </div>

    @if (ficheId(); as id) { <app-fiche-entreprise [id]="id" (close)="ficheId.set(null)" /> }
  `,
})
export class Entreprises implements OnInit, OnDestroy {
  api = inject(Api);
  etat = inject(MesoState);
  private notify = inject(Notify);
  private confirm = inject(Confirm);

  readonly fmt = fmt; readonly scorePct = scorePct;
  readonly tops = [1, 2, 5, 10];
  readonly tailles = [25, 50, 100, 200];

  resp = signal<EntreprisesResp | null>(null);
  filtres = signal<FiltresEntreprises | null>(null);
  erreur = signal<unknown>(null);
  chargement = signal(false);
  selection = signal<Set<string>>(new Set());
  selectionLignes = new Map<string, Entreprise>();
  ficheId = signal<string | null>(null);
  menu = signal<'colonnes' | 'export' | null>(null);
  /** Taille du top N % (même règle que l'API : au moins une entreprise). */
  perimetre = computed(() => {
    const t = this.resp()?.total_entreprises ?? 0;
    return t ? Math.max(1, Math.floor(t * this.etat.requete().top / 100)) : 0;
  });

  lignes = computed<Ligne[]>(() => {
    const r = this.resp(); if (!r) return [];
    return r.entreprises.map(e => ({ ...e, niveau: niveauClassement(e.rang, r.total_entreprises) }));
  });

  recherche$ = new Subject<string>();
  private subs: Subscription[] = [];
  private req?: Subscription;
  redimCol: string | null = null;
  private redimX = 0; private redimL = 0;

  colonnesVisibles = computed(() => this.etat.colonnes().filter(c => c.visible));
  largeurTotale = computed(() => 44 + this.colonnesVisibles().reduce((s, c) => s + c.largeur, 0));
  nbFiltres = computed(() => { const r = this.etat.requete(); return [r.q, r.classe_effectif, r.classe_masse_salariale, r.statut].filter(Boolean).length; });
  debut = computed(() => { const r = this.resp(); return r?.entreprises.length ? ((r.page ?? 1) - 1) * (r.taille ?? 0) + 1 : 0; });
  fin = computed(() => { const r = this.resp(); return r ? this.debut() + r.entreprises.length - 1 : 0; });
  pageSelectionnee = computed(() => { const r = this.resp(); const s = this.selection(); return !!r?.entreprises.length && r.entreprises.every(e => s.has(e.entreprise_id)); });
  pagePartielle = computed(() => { const r = this.resp(); const s = this.selection(); return !this.pageSelectionnee() && !!r?.entreprises.some(e => s.has(e.entreprise_id)); });
  urlExport = computed(() => { const r = this.etat.requete(); return this.api.exportUrl(r.top, r); });

  constructor() {
    effect(() => { this.etat.requete(); untracked(() => this.charger()); });
  }

  ngOnInit() {
    this.subs.push(this.recherche$.pipe(debounceTime(350), distinctUntilChanged())
      .subscribe(q => this.etat.maj({ q: q.trim() || undefined })));
    this.api.filtresEntreprises().subscribe({
      next: f => this.filtres.set({
        classe_effectif: trierModalites(f.classe_effectif),
        classe_masse_salariale: trierModalites(f.classe_masse_salariale),
        statut: trierModalites(f.statut),
      }),
      error: () => this.filtres.set(null),
    });
  }
  ngOnDestroy() { this.subs.forEach(s => s.unsubscribe()); this.req?.unsubscribe(); }

  def(cle: string): ColDef { return COLS[cle] ?? { libelle: cle, triable: false }; }

  charger() {
    this.req?.unsubscribe();
    this.erreur.set(null);
    this.chargement.set(true);
    const q = this.etat.requete();
    this.req = this.api.entreprises(q).subscribe({
      next: r => {
        this.resp.set(r);
        this.chargement.set(false);
        if (r.nb_pages && (r.page ?? 1) > r.nb_pages) this.etat.maj({ page: r.nb_pages }, true);
      },
      error: e => { this.erreur.set(e); this.chargement.set(false); },
    });
  }

  filtrer(cle: 'classe_effectif' | 'classe_masse_salariale' | 'statut', v: string) { this.etat.maj({ [cle]: v || undefined }); }

  trier(cle: string) {
    const r = this.etat.requete();
    const ordre = r.tri === cle ? (r.ordre === 'desc' ? 'asc' : 'desc') : (COLS[cle].num ? 'desc' : 'asc');
    this.etat.maj({ tri: cle, ordre: cle === 'rang' && r.tri !== cle ? 'asc' : ordre });
  }
  iconeTri(cle: string) { const r = this.etat.requete(); return r.tri !== cle ? 'sort' : r.ordre === 'asc' ? 'arrow-up' : 'arrow-down'; }
  ariaSort(cle: string) { const r = this.etat.requete(); return r.tri !== cle ? 'none' : r.ordre === 'asc' ? 'ascending' : 'descending'; }

  page(p: number) { this.etat.maj({ page: Math.max(1, p) }, true); }

  basculer(id: string) {
    const e = this.resp()?.entreprises.find(x => x.entreprise_id === id);
    this.selection.update(s => {
      const n = new Set(s);
      if (n.has(id)) { n.delete(id); this.selectionLignes.delete(id); } else { n.add(id); if (e) this.selectionLignes.set(id, e); }
      return n;
    });
  }
  basculerPage() {
    const lignes = this.resp()?.entreprises ?? [];
    const tout = this.pageSelectionnee();
    this.selection.update(s => {
      const n = new Set(s);
      for (const e of lignes) {
        if (tout) { n.delete(e.entreprise_id); this.selectionLignes.delete(e.entreprise_id); }
        else { n.add(e.entreprise_id); this.selectionLignes.set(e.entreprise_id, e); }
      }
      return n;
    });
  }

  async effacerSelection() {
    const n = this.selection().size;
    const ok = await this.confirm.demander({
      titre: 'Effacer la sélection ?',
      message: `${n} entreprise${n > 1 ? 's' : ''} ne ser${n > 1 ? 'ont' : 'a'} plus cochée${n > 1 ? 's' : ''}. Pensez à exporter la sélection si vous en avez besoin.`,
      confirmer: 'Effacer', danger: true,
    });
    if (!ok) return;
    this.selection.set(new Set());
    this.selectionLignes.clear();
  }

  ouvrir(e: Entreprise) { this.ficheId.set(e.entreprise_id); }

  basculerMenu(m: 'colonnes' | 'export', ev: Event) { ev.stopPropagation(); this.menu.set(this.menu() === m ? null : m); }
  fermerMenus(_: Event) { if (this.menu()) this.menu.set(null); }

  basculerColonne(cle: string) { this.etat.colonnes.update(cs => cs.map(c => (c.cle === cle ? { ...c, visible: !c.visible } : c))); }

  debutRedim(cle: string, ev: PointerEvent) {
    ev.preventDefault(); ev.stopPropagation();
    this.redimCol = cle; this.redimX = ev.clientX;
    this.redimL = this.etat.colonnes().find(c => c.cle === cle)?.largeur ?? 120;
  }
  redim(ev: PointerEvent) {
    if (!this.redimCol) return;
    const l = Math.max(60, Math.min(520, this.redimL + ev.clientX - this.redimX));
    const cle = this.redimCol;
    this.etat.colonnes.update(cs => cs.map(c => (c.cle === cle ? { ...c, largeur: l } : c)));
  }
  finRedim() { this.redimCol = null; }

  exportServeur() {
    this.menu.set(null);
    this.notify.info('Export lancé', `Le fichier CSV du périmètre filtré (${fmt(this.resp()?.nb_resultats ?? 0)} entreprises) est en cours de téléchargement.`);
  }
  exporterSelection() {
    const total = this.resp()?.total_entreprises;
    const lignes = [...this.selectionLignes.values()].map(e => ({
      ...e, priorite: niveauClassement(e.rang, total)?.libelle ?? '',
    }));
    const cols = this.colonnesVisibles().map(c => ({ cle: c.cle, libelle: this.def(c.cle).libelle }));
    telechargerTexte('entreprises_selection.csv', versCsv(lignes as unknown as Record<string, unknown>[], cols));
    this.menu.set(null);
    this.notify.success('Export terminé', `${lignes.length} entreprise${lignes.length > 1 ? 's' : ''} exportée${lignes.length > 1 ? 's' : ''} en CSV.`);
  }
}
