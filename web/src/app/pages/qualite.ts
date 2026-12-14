import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Api } from '../services/api';
import { Icon } from '../core/icon';
import { fmt } from '../core/format';
import { Qualite as QualiteData } from '../models/types';
import { ErrorState, Skeleton } from '../ui/states';

/** Qualité des données (écran non routé : l'API ne charge pas encore ces indicateurs). */
@Component({
  selector: 'app-qualite',
  imports: [Icon, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <div class="eyebrow">Données</div>
          <h1 class="page-title">Qualité des données</h1>
          <p class="lead">Volumes par table, complétude de l'extraction et taux de remplissage des champs de la base des sinistres, après nettoyage (notebook 1).</p>
        </div>
      </header>

      @if (erreur()) {
        <div class="card"><app-error-state [error]="erreur()" (retry)="charger()" /></div>
      } @else if (q(); as d) {
        <div class="alert" [class]="d.extraction_complete ? 'alert-success' : 'alert-warning'">
          <app-icon [name]="d.extraction_complete ? 'check-circle' : 'alert'" />
          <div>{{ d.extraction_complete ? 'Extractions complètes : lignes lues = lignes déclarées par Excel.' : 'Extraction à vérifier : le nombre de lignes lues diffère du nombre déclaré.' }}</div>
        </div>
        <section class="card">
          <div class="card-header"><h2 class="card-title">Volumes par table</h2></div>
          <div class="table-wrap">
            <table class="table table-auto-layout">
              <thead><tr><th scope="col">Table</th><th scope="col" class="num">Lignes brutes</th><th scope="col" class="num">Lignes propres</th><th scope="col" class="num">Doublons retirés</th></tr></thead>
              <tbody>
                @for (t of d.tables; track t.table) {
                  <tr><td>{{ t.table }}</td><td class="num">{{ fmt(t.lignes_brutes) }}</td><td class="num">{{ fmt(t.lignes_propres) }}</td><td class="num">{{ fmt(t.doublons_retires) }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="card-footer">Taux d'assurés avec accident : <strong class="text-ink">{{ d.taux_accident_pct }} %</strong></div>
        </section>
        <section class="card">
          <div class="card-header"><h2 class="card-title">Remplissage des colonnes (sinistres)</h2></div>
          <div class="card-body">
            <ul class="m-0 flex list-none flex-col gap-2 p-0">
              @for (r of d.remplissage_sinistres; track r.colonne) {
                <li class="grid grid-cols-[minmax(120px,240px)_1fr_3.5rem] items-center gap-3 text-sm">
                  <span class="truncate text-muted">{{ r.colonne }}</span>
                  <span class="h-3 overflow-hidden rounded-[3px] bg-surface-2"><span class="block h-full bg-primary" [style.width.%]="r.rempli_pct"></span></span>
                  <span class="text-right tabular-nums">{{ r.rempli_pct }} %</span>
                </li>
              }
            </ul>
          </div>
        </section>
      } @else {
        <div class="card card-body"><app-skeleton [nb]="8" /></div>
      }
    </div>
  `,
})
export class Qualite implements OnInit {
  private api = inject(Api);
  readonly fmt = fmt;
  q = signal<QualiteData | null>(null);
  erreur = signal<unknown>(null);
  ngOnInit() { this.charger(); }
  charger() {
    this.erreur.set(null);
    this.api.qualite().subscribe({ next: d => this.q.set(d), error: e => this.erreur.set(e) });
  }
}
