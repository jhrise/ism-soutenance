import { ChangeDetectionStrategy, Component, OnChanges, computed, inject, input, output, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { Api } from '../services/api';
import { Icon } from '../core/icon';
import { Notify } from '../core/notify';
import { FicheEntreprise } from '../models/types';
import { niveauClassement } from '../core/analyse';
import { centileTxt, fmt, libelleFacteur, scorePct } from '../core/format';
import { Drawer } from './drawer';
import { ErrorState, NatureTag, Skeleton } from './states';

const ACTIONS: Record<string, string> = {
  danger: "Programmer une inspection en priorité : l'entreprise figure dans le 1 % le mieux classé par le modèle.",
  warning: "Inclure l'entreprise dans le plan d'inspection si les moyens le permettent (top 5 %).",
  primary: 'Suivre la déclaration des prochains accidents et envisager une action de sensibilisation (top 10 %).',
  neutre: "Pas de priorité d'inspection selon le modèle : suivi habituel.",
};

/** Fiche d'une entreprise : résultat du modèle, position, interprétation, facteurs (SHAP), limites et actions. */
@Component({
  selector: 'app-fiche-entreprise',
  imports: [Icon, Drawer, ErrorState, Skeleton, NatureTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titre]="id()" surtitre="Fiche entreprise" [titreMono]="true" (close)="close.emit()">
      <button drawer-actions type="button" class="btn btn-ghost btn-icon" (click)="copier()" aria-label="Copier l'identifiant"><app-icon name="copy" /></button>
      @if (chargement()) { <div drawer-progress class="progress-line"></div> }

      @if (erreur()) {
        <app-error-state [error]="erreur()" (retry)="charger()" />
      } @else if (fiche(); as f) {
        <section class="rounded-md border border-line bg-surface-2 p-4">
          <div class="mb-2 flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-muted">Probabilité estimée de devenir prioritaire l'an prochain</span>
            <app-nature type="modele" />
          </div>
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="text-3xl font-bold tracking-tight text-ink tabular-nums">{{ scorePct(f.score_risque) }}</div>
            @if (niveau(); as n) {
              <div class="text-right">
                <span class="badge" [class]="n.ton === 'neutre' ? '' : 'badge-' + n.ton">{{ n.libelle }}</span>
                <div class="mt-1 text-xs text-muted tabular-nums">Rang {{ fmt(f.rang) }} sur {{ fmt(f.total_entreprises) }} · top {{ centileTxt(n.centile) }}</div>
              </div>
            }
          </div>
        </section>

        <section>
          <h3 class="section-label">Interprétation</h3>
          <p class="text-sm">
            Selon le modèle, la probabilité que cette entreprise devienne <strong class="text-ink">prioritaire</strong> l'an prochain
            (au moins 2 accidents ou 1 décès) est estimée à <strong class="text-ink">{{ scorePct(f.score_risque) }}</strong>.
            @if (niveau(); as n) { Elle se situe dans les {{ centileTxt(n.centile) }} d'entreprises les mieux classées. }
            Il s'agit d'une estimation statistique, et non d'un constat : une entreprise bien classée peut ne connaître aucun accident.
          </p>
          <p class="mt-2 text-xs text-muted">Repère de fiabilité : en validation, inspecter le top 1 % a permis de retrouver environ 69,5 % des entreprises devenues prioritaires.</p>
        </section>

        <section>
          <div class="mb-2 flex items-center justify-between gap-2"><h3 class="section-label mb-0">Profil</h3><app-nature type="historique" libelle="Données déclarées" /></div>
          <dl class="dl">
            <dt>Effectif</dt><dd>{{ f.classe_effectif }}</dd>
            <dt>Masse salariale</dt><dd>{{ f.classe_masse_salariale }}</dd>
            <dt>Statut</dt><dd>{{ f.statut }}</dd>
            <dt>Accidents de l'année</dt><dd>{{ fmt(f.accidents_annee) }}</dd>
            <dt>Accidents des années précédentes</dt><dd>{{ fmt(f.accidents_avant) }}</dd>
            <dt>Décès des années précédentes</dt><dd>{{ fmt(f.deces_avant) }}</dd>
          </dl>
        </section>

        <section>
          <h3 class="section-label">Facteurs qui expliquent ce score</h3>
          <p class="mb-3 text-xs text-muted">Les {{ facteurs().length }} facteurs les plus influents pour cette entreprise (valeurs SHAP). Vers la droite : le facteur augmente le score ; vers la gauche : il le réduit.</p>
          <ul class="m-0 flex list-none flex-col gap-2 p-0">
            @for (s of facteurs(); track s.variable) {
              <li class="grid grid-cols-[minmax(0,1.3fr)_1fr_3rem] items-center gap-2.5 text-sm">
                <span class="truncate" [title]="s.libelle + (s.valeur ? ' · ' + s.valeur : '')">{{ s.libelle }}@if (s.valeur) {<span class="text-subtle"> · {{ s.valeur }}</span>}</span>
                <span class="relative h-2.5">
                  <span class="absolute -inset-y-[3px] left-1/2 w-px bg-line-strong"></span>
                  <span class="absolute inset-y-0 rounded-[2px]" [class]="s.impact > 0 ? 'bg-danger/85' : 'bg-success/85'"
                        [style.left.%]="s.impact > 0 ? 50 : 50 - s.w" [style.width.%]="s.w"></span>
                </span>
                <span class="text-right font-semibold tabular-nums" [class]="s.impact > 0 ? 'text-danger' : 'text-success'">{{ s.impact > 0 ? '+' : '' }}{{ s.impact.toFixed(2).replace('.', ',') }}</span>
              </li>
            }
          </ul>
          <div class="legend mt-3"><span><i class="legend-box bg-danger/85"></i>augmente le score</span><span><i class="legend-box bg-success/85"></i>réduit le score</span></div>
          @if (synthese(); as s) {
            <div class="mt-3 text-sm">
              @if (s.hausse.length) { <p>Facteurs aggravants : {{ s.hausse.join(', ') }}.</p> }
              @if (s.baisse.length) { <p>Facteurs atténuants : {{ s.baisse.join(', ') }}.</p> }
            </div>
          }
        </section>

        <section class="alert alert-warning">
          <app-icon name="alert" />
          <div>
            <div class="alert-title">Limites</div>
            Le modèle ne connaît que l'ancienneté, l'effectif, la masse salariale, le statut et l'historique d'accidents et de décès déclarés.
            Les conditions de travail sur site, les mesures de prévention récentes et les accidents non déclarés n'y figurent pas.
          </div>
        </section>

        @if (niveau(); as n) {
          <section>
            <div class="mb-2 flex items-center gap-2"><h3 class="section-label mb-0">Action possible</h3><app-nature type="recommandation" /></div>
            <p class="text-sm">{{ actions[n.ton] }}</p>
          </section>
        }
      } @else {
        <app-skeleton [nb]="4" [hauteur]="18" />
        <app-skeleton [nb]="6" />
      }
    </app-drawer>
  `,
})
export class FicheEntrepriseDrawer implements OnChanges {
  private api = inject(Api);
  private notify = inject(Notify);
  id = input.required<string>();
  close = output<void>();
  readonly fmt = fmt; readonly scorePct = scorePct; readonly centileTxt = centileTxt;
  readonly actions = ACTIONS;

  fiche = signal<FicheEntreprise | null>(null);
  erreur = signal<unknown>(null);
  chargement = signal(false);
  private sub?: Subscription;

  niveau = computed(() => { const f = this.fiche(); return f ? niveauClassement(f.rang, f.total_entreprises) : null; });

  facteurs = computed(() => {
    const f = this.fiche(); if (!f) return [];
    const max = Math.max(1e-6, ...f.facteurs_shap.map(s => Math.abs(s.impact)));
    return f.facteurs_shap.map(s => ({ ...s, ...libelleFacteur(s.variable, f), w: (Math.abs(s.impact) / max) * 50 }));
  });

  synthese = computed(() => {
    const fs = this.facteurs(); if (!fs.length) return null;
    return {
      hausse: fs.filter(s => s.impact > 0).slice(0, 3).map(s => s.libelle.toLowerCase()),
      baisse: fs.filter(s => s.impact < 0).slice(0, 3).map(s => s.libelle.toLowerCase()),
    };
  });

  ngOnChanges() { this.charger(); }

  charger() {
    this.sub?.unsubscribe();
    this.fiche.set(null); this.erreur.set(null); this.chargement.set(true);
    this.sub = this.api.entreprise(this.id()).subscribe({
      next: f => { this.fiche.set(f); this.chargement.set(false); },
      error: e => { this.erreur.set(e); this.chargement.set(false); },
    });
  }

  copier() {
    navigator.clipboard?.writeText(this.id()).then(
      () => this.notify.success('Identifiant copié', this.id()),
      () => this.notify.error('Copie impossible', "Le navigateur n'autorise pas l'accès au presse-papiers."),
    );
  }
}
