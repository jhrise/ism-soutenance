import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Icon } from '../core/icon';
import { ApiStatus } from '../core/api-status';
import { RequestLog } from '../core/request-log';
import { Confirm } from '../core/confirm';
import { Api } from '../services/api';
import { fmt } from '../core/format';
import { ErrorState } from '../ui/states';

interface Module { nom: string; niveau: string; ok: boolean | null; detail: string; consequence: string; }

@Component({
  selector: 'app-systeme',
  imports: [Icon, DatePipe, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <div class="eyebrow">Système</div>
          <h1 class="page-title">État du service</h1>
          <p class="lead">Disponibilité du serveur d'analyse, des modèles et des données, et historique des échanges de la session.</p>
        </div>
        <div class="page-actions">
          @if (status.derniereVerification(); as d) { <span class="text-xs text-subtle">Vérifié à {{ d | date: 'HH:mm:ss' }}</span> }
          <button class="btn btn-sm" (click)="reverifier()"><app-icon name="refresh" [size]="14" /> Vérifier</button>
        </div>
      </header>

      @if (status.erreur()) {
        <div class="card"><app-error-state [error]="status.erreur()" (retry)="reverifier()" /></div>
      } @else {
        <div class="alert alert-{{ status.etat() === 'en-ligne' ? 'success' : status.etat() === 'degrade' ? 'warning' : 'info' }}">
          <app-icon [name]="status.etat() === 'en-ligne' ? 'check-circle' : status.etat() === 'degrade' ? 'alert' : 'clock'" />
          <div>
            <div class="alert-title">{{ titre() }}</div>
            <div>{{ sousTitre() }}</div>
          </div>
        </div>

        <section class="grid gap-4 md:grid-cols-3">
          @for (m of modules(); track m.nom) {
            <article class="card kpi">
              <div class="kpi-label"><span class="dot" [class.dot-success]="m.ok" [class.dot-danger]="m.ok === false"></span> {{ m.nom }} <span class="badge">{{ m.niveau }}</span></div>
              <div class="kpi-value text-xl">{{ m.ok === null ? 'Vérification…' : m.ok ? 'Opérationnel' : 'Indisponible' }}</div>
              <div class="kpi-meta">{{ m.detail }}</div>
              <p class="kpi-note">{{ m.consequence }}</p>
            </article>
          }
        </section>
      }

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Échanges de la session</h2>
            <p class="card-sub">@if (log.entries().length) {
                {{ log.entries().length }} requête(s), {{ log.nbErreurs() }} en erreur · durée moyenne {{ dureeMoyenne() }}
              } @else {
                Aucune requête depuis l'ouverture ou le dernier vidage du journal.
              }</p>
          </div>
          <button class="btn btn-sm btn-ghost" (click)="vider()" [disabled]="!log.entries().length"><app-icon name="trash" [size]="14" /> Vider</button>
        </div>
        <div class="table-wrap max-h-[420px]">
          <table class="table table-auto-layout">
            <caption class="sr-only">Requêtes envoyées au serveur pendant la session</caption><thead><tr><th scope="col">Heure</th><th scope="col">Opération</th><th scope="col">Requête</th><th scope="col" class="num">Statut</th><th scope="col" class="num">Durée</th><th scope="col">Référence</th></tr></thead>
            <tbody>
              @for (e of log.entries(); track e.id) {
                <tr>
                  <td class="num">{{ e.date | date: 'HH:mm:ss' }}</td>
                  <td>{{ e.operation }}</td>
                  <td class="max-w-80 font-mono text-xs text-muted" [title]="e.url">{{ e.methode }} {{ e.url }}</td>
                  <td class="num">
                    @if (e.statut === null) { <span class="badge">en cours</span> }
                    @else { <span class="badge" [class.badge-success]="e.ok" [class.badge-danger]="!e.ok">{{ e.statut || 'aucune réponse' }}</span> }
                  </td>
                  <td class="num">{{ e.dureeMs !== null ? e.dureeMs + ' ms' : '-' }}</td>
                  <td class="font-mono text-xs">{{ e.id }}</td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="py-6 text-center text-muted">Aucune requête enregistrée pendant cette session.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class Systeme {
  status = inject(ApiStatus);
  log = inject(RequestLog);
  private api = inject(Api);
  private confirm = inject(Confirm);

  modules = computed<Module[]>(() => {
    const d = this.status.sante()?.donnees;
    return [
      {
        nom: 'Prévisions', niveau: 'Macro', ok: d ? d.macro.series > 0 : null,
        detail: d ? `${d.macro.series} modèles SARIMA chargés · séries issues ${d.macro.source === 'donnees' ? 'des données sinistres' : 'des modèles (données non chargées)'}` : '',
        consequence: d && !d.macro.reel_2026_disponible ? "Réel de l'année en cours indisponible : pas de confrontation prévision / réel." : 'Prévisions et validation sur le réel disponibles.',
      },
      {
        nom: 'Entreprises', niveau: 'Méso', ok: d ? d.meso.disponible : null,
        detail: d ? (d.meso.disponible ? `${fmt(d.meso.entreprises)} entreprises scorées` : 'Données entreprises et sinistres non chargées') : '',
        consequence: d && !d.meso.disponible ? "Aucune liste d'inspection ne peut être produite. Lancer les notebooks 0 et 1 puis redémarrer l'API." : 'Classement, fiches SHAP et exports disponibles.',
      },
      {
        nom: 'Assurés', niveau: 'Micro', ok: d ? d.micro.disponible : null,
        detail: d?.micro.seuil != null ? `Forêt aléatoire · seuil de décision ${d.micro.seuil.toFixed(2).replace('.', ',')}` : '',
        consequence: 'Score individuel et scoring par fichier disponibles.',
      },
    ];
  });

  titre = computed(() => ({
    'verification': 'Vérification en cours',
    'en-ligne': 'Tous les modules sont opérationnels',
    'degrade': 'Service partiellement disponible',
    'hors-ligne': 'Serveur injoignable',
  })[this.status.etat()]);

  sousTitre = computed(() => {
    const d = this.status.sante()?.donnees;
    if (!d) return "Interrogation du serveur d'analyse…";
    const ko = this.modules().filter(m => m.ok === false).map(m => m.nom);
    return ko.length ? `Module(s) indisponible(s) : ${ko.join(', ')}. Les autres écrans restent utilisables.` : `API version ${this.status.sante()?.version ?? '-'} · modèles et données chargés.`;
  });

  dureeMoyenne = computed(() => {
    const ds = this.log.entries().map(e => e.dureeMs).filter((x): x is number => x !== null);
    return ds.length ? `${Math.round(ds.reduce((a, b) => a + b, 0) / ds.length)} ms` : '-';
  });

  reverifier() { this.api.invalider(); this.status.verifier(); }

  async vider() {
    const ok = await this.confirm.demander({
      titre: 'Vider le journal ?',
      message: `${this.log.entries().length} requête(s) et leurs références seront effacées. Notez les références utiles au support avant de continuer.`,
      confirmer: 'Vider le journal', danger: true,
    });
    if (ok) this.log.clear();
  }
}
