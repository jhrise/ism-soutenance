import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { Api } from '../services/api';
import { Icon } from '../core/icon';
import { Notify } from '../core/notify';
import { Confirm } from '../core/confirm';
import { ApiError } from '../core/api-error';
import { Modalites, ProfilAssure, ScoreAssure } from '../models/types';
import { CHAMPS_ASSURE, fmt, scorePct, telechargerTexte, trierModalites } from '../core/format';
import { ErrorState, NatureTag, Skeleton } from '../ui/states';

type Champ = (typeof CHAMPS_ASSURE)[number];
interface Historique { heure: Date; profil: ProfilAssure; res: ScoreAssure; }
interface Lot { nom: string; csv: string; entetes: string[]; lignes: string[][]; nbRisque: number; total: number; }

const TAILLE_MAX = 5 * 1024 * 1024;

function parseCsv(texte: string): string[][] {
  const lignes: string[][] = []; let champ = ''; let ligne: string[] = []; let guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === ',') { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(champ); champ = '';
      if (ligne.some(x => x !== '')) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes;
}

@Component({
  selector: 'app-assure',
  imports: [Icon, ErrorState, Skeleton, NatureTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <div class="eyebrow">Analyse Micro · forêt aléatoire</div>
          <h1 class="page-title">Risque d'accident d'un assuré</h1>
          <p class="lead">Estimez la probabilité qu'un assuré soit victime d'un accident du travail et obtenez des recommandations de prévention. C'est un outil de priorisation pour la médecine du travail, pas un diagnostic individuel.</p>
        </div>
        <div class="segmented" role="tablist" aria-label="Mode de calcul">
          <button type="button" role="tab" [attr.aria-selected]="onglet() === 'profil'" (click)="onglet.set('profil')">Profil individuel</button>
          <button type="button" role="tab" [attr.aria-selected]="onglet() === 'lot'" (click)="onglet.set('lot')">Fichier d'assurés</button>
        </div>
      </header>

      @if (erreurModalites()) {
        <div class="card"><app-error-state [error]="erreurModalites()" (retry)="chargerModalites()" /></div>
      } @else if (onglet() === 'profil') {
        <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
          <form class="card" (submit)="scorer($event)" novalidate aria-labelledby="form-title">
            <div class="card-header">
              <div>
                <h2 class="card-title" id="form-title">Profil de l'assuré</h2>
                <p class="card-sub">Tous les champs sont facultatifs ; un champ vide est traité comme « non renseigné » par le modèle.</p>
              </div>
              <div class="flex flex-none items-center gap-2 text-xs font-semibold text-muted" [attr.aria-label]="nbRenseignes() + ' champs renseignés sur ' + champs.length">
                <span class="tabular-nums">{{ nbRenseignes() }}/{{ champs.length }}</span>
                <span class="scorebar-track"><span class="scorebar-fill" [style.width.%]="(nbRenseignes() / champs.length) * 100"></span></span>
              </div>
            </div>
            <div class="card-body">
              @if (modalites(); as m) {
                <div class="flex flex-col gap-5">
                  @for (g of groupes; track g) {
                    <fieldset class="fieldset">
                      <legend class="fieldset-legend">{{ g }}</legend>
                      <div class="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                        @for (f of champsDuGroupe(g); track f.f) {
                          <div class="field">
                            <label class="field-label" [for]="'f-' + f.f">{{ f.label }}</label>
                            <select class="select" [id]="'f-' + f.f" (change)="definir(f.f, $any($event.target).value)" [disabled]="enCours()">
                              <option value="" [selected]="!profil()[f.f]">- Non renseigné -</option>
                              @for (o of options(m, f); track o) { <option [value]="o" [selected]="profil()[f.f] === o">{{ o }}</option> }
                            </select>
                          </div>
                        }
                      </div>
                    </fieldset>
                  }
                </div>
                @if (nbRenseignes() < 4) {
                  <div class="alert alert-warning mt-4">
                    <app-icon name="alert" />
                    <div>Profil peu renseigné : le modèle s'appuie en partie sur des valeurs « non renseigné », ce qui rend le score moins fiable. Complétez l'âge, le salaire et la profession si possible.</div>
                  </div>
                }
              } @else { <app-skeleton [nb]="8" [hauteur]="34" /> }
            </div>
            <div class="card-footer flex justify-end gap-2">
              <button type="button" class="btn" (click)="reinitialiser()" [disabled]="enCours() || (!nbRenseignes() && !res())">Effacer le formulaire</button>
              <button type="submit" class="btn btn-primary" [disabled]="enCours() || !modalites()">
                @if (enCours()) { <span class="spinner"></span> Calcul en cours… } @else { <app-icon name="zap" [size]="15" /> Calculer le score }
              </button>
            </div>
          </form>

          <div class="flex min-w-0 flex-col gap-4">
            <section class="card" aria-live="polite" aria-labelledby="res-title">
              <div class="card-header">
                <h2 id="res-title" class="card-title">Résultat</h2>
                @if (res()) { <app-nature type="modele" /> }
              </div>
              <div class="card-body flex flex-col gap-4">
                @if (erreurScore()) {
                  <app-error-state [error]="erreurScore()" (retry)="scorer()" />
                } @else if (res(); as r) {
                  <div class="flex items-center gap-3 rounded-md px-4 py-3" [class]="r.a_risque ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'">
                    <app-icon [name]="r.a_risque ? 'alert' : 'check-circle'" [size]="20" />
                    <div>
                      <div class="text-md font-bold">{{ r.a_risque ? "Au-dessus du seuil d'alerte" : "Sous le seuil d'alerte" }}</div>
                      <div class="text-sm text-body">Score {{ scorePct(r.score) }} · seuil {{ scorePct(r.seuil) }} ({{ ecartSeuil(r) }})</div>
                    </div>
                  </div>

                  <div>
                    <div class="relative mt-5 h-3 rounded-sm border border-line bg-surface-2" role="img" [attr.aria-label]="'Score ' + scorePct(r.score) + ', seuil ' + scorePct(r.seuil)">
                      <div class="h-full rounded-sm" [class]="r.a_risque ? 'bg-danger' : 'bg-success'" [style.width.%]="r.score * 100"></div>
                      <div class="absolute -inset-y-1.5 w-0.5 bg-ink" [style.left.%]="r.seuil * 100">
                        <span class="absolute bottom-[calc(100%+2px)] left-1/2 -translate-x-1/2 text-2xs font-semibold whitespace-nowrap text-muted">seuil {{ scorePct(r.seuil) }}</span>
                      </div>
                    </div>
                    <div class="mt-1 flex justify-between text-2xs text-subtle"><span>0 %</span><span>50 %</span><span>100 %</span></div>
                  </div>

                  <div>
                    <h3 class="section-label">Interprétation</h3>
                    <p class="text-sm">
                      Le modèle estime à <strong class="text-ink">{{ scorePct(r.score) }}</strong> la probabilité d'accident pour ce profil.
                      @if (r.a_risque) {
                        Ce score dépasse le seuil d'alerte : le profil ressemble à ceux des assurés accidentés dans les données d'entraînement.
                        C'est un signal de priorité, et non la certitude qu'un accident surviendra.
                      } @else {
                        Ce score reste sous le seuil d'alerte : le profil n'est pas prioritaire selon le modèle,
                        ce qui ne signifie pas que le risque est nul.
                      }
                    </p>
                  </div>

                  <div>
                    <h3 class="section-label">Éléments pris en compte</h3>
                    @if (renseignes().length) {
                      <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
                        @for (c of renseignes(); track c.label) { <li class="badge">{{ c.label }} : {{ c.valeur }}</li> }
                      </ul>
                    } @else { <p class="text-sm text-muted">Aucun champ renseigné : le score repose uniquement sur des valeurs « non renseigné ».</p> }
                    <p class="mt-2 text-xs text-muted">Le modèle ne fournit pas la contribution de chaque élément pour un assuré : cette liste rappelle les informations utilisées, pas leur poids.</p>
                  </div>

                  <div class="rounded-md border border-line bg-surface-2 p-3 text-xs text-body">
                    <div class="mb-1 font-semibold text-ink">Fiabilité et limites</div>
                    Le seuil de {{ scorePct(r.seuil) }} a été fixé pour repérer au moins 75 % des futurs accidentés (77 % mesurés en test).
                    En contrepartie, les alertes sont nombreuses : sur 100 assurés signalés, environ 13 ont réellement un accident.
                    Le modèle ne connaît ni le poste exact ni les conditions de travail.
                  </div>

                  <div>
                    <div class="mb-2 flex items-center gap-2"><h3 class="section-label mb-0">Actions recommandées</h3><app-nature type="recommandation" /></div>
                    <ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                      @for (a of r.recommandations; track a) { <li class="flex items-start gap-2"><app-icon name="check" [size]="14" class="mt-0.5 text-primary" /> {{ a }}</li> }
                    </ul>
                    <p class="mt-2 text-xs text-muted">Recommandations établies par des règles à partir du score et des caractéristiques renseignées (âge, ancienneté, taille de l'employeur).</p>
                  </div>
                } @else {
                  <div class="state py-6">
                    <div class="state-icon"><app-icon name="target" [size]="22" /></div>
                    <div class="state-title">Aucun score calculé</div>
                    <p>Renseignez le profil puis cliquez sur « Calculer le score ».</p>
                  </div>
                }
              </div>
            </section>

            @if (historique().length) {
              <section class="card">
                <div class="card-header">
                  <div><h2 class="card-title">Scores de la session</h2><p class="card-sub">Cliquer pour recharger un profil</p></div>
                  <button class="btn btn-sm btn-ghost" (click)="viderHistorique()"><app-icon name="trash" [size]="14" /> Effacer</button>
                </div>
                <ul class="m-0 list-none px-2 pb-2">
                  @for (h of historique(); track h.heure.getTime()) {
                    <li><button type="button" class="flex w-full cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-surface-2" (click)="recharger(h)">
                      <span class="dot" [class.dot-danger]="h.res.a_risque" [class.dot-success]="!h.res.a_risque"></span>
                      <span class="min-w-0 flex-1 truncate text-muted">{{ resume(h.profil) }}</span>
                      <span class="font-semibold tabular-nums">{{ scorePct(h.res.score) }}</span>
                    </button></li>
                  }
                </ul>
              </section>
            }
          </div>
        </div>
      } @else {
        <!-- Calcul par lot -->
        <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Calculer le score d'un fichier d'assurés</h2>
                <p class="card-sub">Fichier CSV (séparateur virgule ou point-virgule), une ligne par assuré, 5 Mo maximum.</p>
              </div>
              <button class="btn btn-sm flex-none" (click)="telechargerModele()"><app-icon name="file" [size]="14" /> Modèle CSV</button>
            </div>
            <div class="card-body">
              <label class="flex cursor-pointer flex-col items-center gap-1.5 rounded-md border-[1.5px] border-dashed px-4 py-8 text-center text-sm transition-colors hover:border-primary hover:bg-primary-subtle"
                     [class]="survolDepot() ? 'border-primary bg-primary-subtle text-primary' : 'border-line-strong text-muted'"
                     (dragover)="$event.preventDefault(); survolDepot.set(true)" (dragleave)="survolDepot.set(false)" (drop)="deposer($event)">
                <input type="file" accept=".csv,text/csv" class="sr-only" (change)="choisirFichier($event)" [disabled]="enCoursLot()" />
                <app-icon name="upload" [size]="22" />
                @if (fichier(); as f) {
                  <b class="text-ink">{{ f.name }}</b><span class="text-xs">{{ (f.size / 1024).toFixed(0) }} Ko · cliquer pour changer</span>
                } @else {
                  <b class="text-ink">Déposer un fichier CSV ou cliquer pour parcourir</b><span class="max-w-xl text-xs">Colonnes attendues : {{ colonnesAttendues }}</span>
                }
              </label>
              @if (erreurFichier()) {
                <div class="alert alert-danger mt-3" role="alert"><app-icon name="alert-circle" /><div>{{ erreurFichier() }}</div></div>
              }
              <div class="mt-4 flex justify-end">
                <button class="btn btn-primary" (click)="lancerLot()" [disabled]="!fichier() || enCoursLot()">
                  @if (enCoursLot()) { <span class="spinner"></span> Calcul en cours… } @else { <app-icon name="zap" [size]="15" /> Lancer le calcul }
                </button>
              </div>
              @if (enCoursLot()) {
                <p class="mt-2 text-right text-xs text-muted">Le serveur calcule le score de chaque ligne ; l'opération peut prendre quelques secondes pour un gros fichier.</p>
              }
            </div>
            @if (erreurLot()) {
              <app-error-state [error]="erreurLot()" (retry)="lancerLot()" />
            }
            @if (lot(); as l) {
              <div class="card-body pt-0">
                <div class="alert alert-success">
                  <app-icon name="check-circle" />
                  <div>
                    <div class="alert-title">Calcul terminé : {{ fmt(l.total) }} assurés</div>
                    {{ fmt(l.nbRisque) }} assuré{{ l.nbRisque > 1 ? 's' : '' }} au-dessus du seuil d'alerte ({{ l.total ? ((l.nbRisque / l.total) * 100).toFixed(1).replace('.', ',') : 0 }} %).
                    Ce sont des estimations du modèle : elles servent à planifier les visites, pas à conclure sur chaque personne.
                    <div class="alert-actions"><button class="btn btn-sm btn-primary" (click)="telechargerLot()"><app-icon name="download" [size]="14" /> Télécharger le résultat</button></div>
                  </div>
                </div>
              </div>
              <div class="table-wrap max-h-[360px]">
                <table class="table table-auto-layout">
                  <caption class="sr-only">Aperçu des 20 premières lignes</caption>
                  <thead><tr>@for (h of l.entetes; track $index) { <th scope="col" [class.num]="h === 'score'">{{ entete(h) }}</th> }</tr></thead>
                  <tbody>
                    @for (row of l.lignes.slice(0, 20); track $index) {
                      <tr>@for (c of row; track $index; let i = $index) { <td [class.num]="l.entetes[i] === 'score'">{{ cellule(l.entetes[i], c) }}</td> }</tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (l.lignes.length > 20) { <div class="table-footer">Aperçu des 20 premières lignes sur {{ fmt(l.lignes.length) }}.</div> }
            }
          </section>
          <section class="card">
            <div class="card-header"><h2 class="card-title">Format attendu</h2></div>
            <div class="card-body flex flex-col gap-3 text-sm">
              <p>La première ligne contient les noms de colonnes ci-dessous ; les valeurs doivent reprendre exactement les modalités du formulaire. Une colonne absente ou une valeur inconnue est traitée comme « non renseigné ».</p>
              <dl class="dl">
                @for (f of champs; track f.f) { <dt class="font-mono text-xs">{{ f.f }}</dt><dd class="text-left font-medium">{{ f.label }}</dd> }
              </dl>
              <p class="text-muted">Le fichier renvoyé reprend toutes vos colonnes et ajoute <span class="font-mono text-xs">score</span> et <span class="font-mono text-xs">a_risque</span>.</p>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class Assure implements OnInit {
  private api = inject(Api);
  private notify = inject(Notify);
  private confirm = inject(Confirm);

  readonly fmt = fmt; readonly scorePct = scorePct;
  readonly champs = CHAMPS_ASSURE;
  readonly groupes = ['Assuré', 'Emploi', 'Employeur'];
  readonly colonnesAttendues = CHAMPS_ASSURE.map(c => c.f).join(', ');

  onglet = signal<'profil' | 'lot'>('profil');
  modalites = signal<Modalites | null>(null);
  erreurModalites = signal<unknown>(null);
  profil = signal<ProfilAssure>({});
  /** Profil effectivement envoyé pour le résultat affiché. */
  profilScore = signal<ProfilAssure>({});
  res = signal<ScoreAssure | null>(null);
  erreurScore = signal<unknown>(null);
  enCours = signal(false);
  historique = signal<Historique[]>([]);

  fichier = signal<File | null>(null);
  erreurFichier = signal<string | null>(null);
  survolDepot = signal(false);
  enCoursLot = signal(false);
  erreurLot = signal<unknown>(null);
  lot = signal<Lot | null>(null);

  nbRenseignes = computed(() => Object.values(this.profil()).filter(Boolean).length);
  renseignes = computed(() => {
    const p = this.profilScore();
    return CHAMPS_ASSURE.filter(c => p[c.f]).map(c => ({ label: c.label, valeur: p[c.f]! }));
  });

  ngOnInit() { this.chargerModalites(); }

  chargerModalites() {
    this.erreurModalites.set(null);
    this.api.modalites().subscribe({ next: m => this.modalites.set(m), error: e => this.erreurModalites.set(e) });
  }

  champsDuGroupe(g: string): Champ[] { return CHAMPS_ASSURE.filter(c => c.groupe === g); }
  options(m: Modalites, f: Champ): string[] { return trierModalites((m[f.k] ?? []).filter(v => v !== 'NON RENSEIGNE')); }
  definir(champ: keyof ProfilAssure, valeur: string) { this.profil.update(p => ({ ...p, [champ]: valeur || undefined })); }

  async reinitialiser() {
    const ok = await this.confirm.demander({
      titre: 'Effacer le formulaire ?',
      message: 'Les champs saisis et le résultat affiché seront effacés. Les scores déjà calculés restent dans l\'historique de la session.',
      confirmer: 'Effacer', danger: true,
    });
    if (!ok) return;
    this.profil.set({}); this.res.set(null); this.erreurScore.set(null);
  }

  async viderHistorique() {
    const ok = await this.confirm.demander({
      titre: "Effacer l'historique de la session ?",
      message: `${this.historique().length} score(s) calculé(s) seront retirés de la liste. Cette action est définitive.`,
      confirmer: 'Effacer', danger: true,
    });
    if (ok) this.historique.set([]);
  }

  entete(h: string): string { return h === 'score' ? 'Score' : h === 'a_risque' ? "Au-dessus du seuil d'alerte" : h.replace(/_/g, ' '); }
  cellule(h: string, c: string): string {
    if (h === 'score' && c !== '' && !isNaN(Number(c))) return scorePct(Number(c));
    if (h === 'a_risque') return c === 'True' ? 'Oui' : c === 'False' ? 'Non' : c;
    return c || '-';
  }

  scorer(ev?: Event) {
    ev?.preventDefault();
    if (this.enCours()) return;
    this.enCours.set(true); this.erreurScore.set(null);
    const profil = { ...this.profil() };
    this.api.scorerAssure(profil).pipe(finalize(() => this.enCours.set(false))).subscribe({
      next: r => {
        this.res.set(r);
        this.profilScore.set(profil);
        this.historique.update(h => [{ heure: new Date(), profil, res: r }, ...h].slice(0, 8));
      },
      error: e => this.erreurScore.set(e),
    });
  }

  recharger(h: Historique) { this.profil.set({ ...h.profil }); this.profilScore.set({ ...h.profil }); this.res.set(h.res); this.erreurScore.set(null); }

  ecartSeuil(r: ScoreAssure) {
    const d = (r.score - r.seuil) * 100;
    return `${d >= 0 ? '+' : ''}${d.toFixed(1).replace('.', ',')} points`;
  }
  resume(p: ProfilAssure) {
    const parts = [p.sexe, p.classe_age && `${p.classe_age} ans`, p.profession?.toLowerCase(), p.classe_effectif && `employeur ${p.classe_effectif}`].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'Profil non renseigné';
  }

  // ---- lot
  choisirFichier(ev: Event) {
    const input = ev.target as HTMLInputElement;
    this.valider(input.files?.[0] ?? null);
    input.value = '';
  }
  deposer(ev: DragEvent) {
    ev.preventDefault(); this.survolDepot.set(false);
    this.valider(ev.dataTransfer?.files?.[0] ?? null);
  }
  private valider(f: File | null) {
    this.lot.set(null); this.erreurLot.set(null); this.erreurFichier.set(null);
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) { this.fichier.set(null); this.erreurFichier.set(`« ${f.name} » n'est pas un fichier CSV. Exportez votre tableau au format CSV puis réessayez.`); return; }
    if (f.size > TAILLE_MAX) { this.fichier.set(null); this.erreurFichier.set(`Le fichier fait ${(f.size / 1024 / 1024).toFixed(1)} Mo : la limite est de 5 Mo. Découpez-le en plusieurs fichiers.`); return; }
    if (!f.size) { this.fichier.set(null); this.erreurFichier.set('Le fichier est vide.'); return; }
    this.fichier.set(f);
  }

  lancerLot() {
    const f = this.fichier(); if (!f || this.enCoursLot()) return;
    this.enCoursLot.set(true); this.erreurLot.set(null); this.lot.set(null);
    this.api.scorerFichier(f).pipe(finalize(() => this.enCoursLot.set(false))).subscribe({
      next: csv => {
        const rows = parseCsv(csv);
        const [entetes = [], ...lignes] = rows;
        const iRisque = entetes.indexOf('a_risque');
        const nbRisque = iRisque >= 0 ? lignes.filter(l => l[iRisque] === 'True').length : 0;
        this.lot.set({ nom: f.name, csv, entetes, lignes, nbRisque, total: lignes.length });
        this.notify.success('Calcul terminé', `${fmt(lignes.length)} assurés traités, ${fmt(nbRisque)} au-dessus du seuil d'alerte.`);
      },
      error: (e: unknown) => {
        this.erreurLot.set(e);
        if (e instanceof ApiError && e.details.statut === 400) {
          this.erreurFichier.set(`Le serveur n'a pas pu lire ce fichier : vérifiez qu'il s'agit d'un CSV avec une ligne d'en-têtes.`);
        }
      },
    });
  }

  telechargerLot() {
    const l = this.lot(); if (!l) return;
    telechargerTexte(l.nom.replace(/\.csv$/i, '') + '_scores.csv', l.csv);
  }

  telechargerModele() {
    const exemple = ['M', '36-45', 'IVOIRIEN', 'MANUTENTIONNAIRE', '50k-250k', '1-3', '251+', '1m+'];
    telechargerTexte('modele_assures.csv', CHAMPS_ASSURE.map(c => c.f).join(',') + '\n' + exemple.join(',') + '\n', undefined, false);
  }
}
