import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import {
  SerieItem, Prevision, EntreprisesResp, EntreprisesQuery, FiltresEntreprises, FicheEntreprise,
  ProfilAssure, ScoreAssure, Modalites, Qualite, Sante,
} from '../models/types';
import { OPERATION } from '../core/api-error';

/** Adresse de l'API FastAPI (chemin relatif : proxy ng serve en dev, nginx en prod/Docker). */
export const API_BASE = '/api';

const op = (libelle: string) => ({ context: new HttpContext().set(OPERATION, libelle) });

function params(obj: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  }
  return p;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  /** Les résultats des modèles ne changent pas pendant une session : on les met en cache. */
  private cache = new Map<string, Observable<unknown>>();

  private cached<T>(cle: string, fabrique: () => Observable<T>): Observable<T> {
    if (!this.cache.has(cle)) {
      const obs = fabrique().pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.cache.set(cle, obs);
      obs.subscribe({ error: () => this.cache.delete(cle) });
    }
    return this.cache.get(cle) as Observable<T>;
  }

  invalider(): void { this.cache.clear(); }

  // --- Méta
  sante(): Observable<Sante> {
    return this.http.get<Sante>(`${API_BASE}/sante`, op("Vérification de l'état du serveur"));
  }

  // --- Macro
  series(): Observable<SerieItem[]> {
    return this.cached('series', () =>
      this.http.get<SerieItem[]>(`${API_BASE}/series`, op('Chargement des séries de prévision')));
  }
  prevision(serie: string, mois = 12): Observable<Prevision> {
    return this.cached(`prev:${serie}:${mois}`, () =>
      this.http.get<Prevision>(`${API_BASE}/prevision/${encodeURIComponent(serie)}`,
        { params: params({ mois }), ...op(`Calcul de la prévision « ${serie} »`) }));
  }

  // --- Méso
  entreprises(top: number): Observable<EntreprisesResp>;
  entreprises(query: EntreprisesQuery): Observable<EntreprisesResp>;
  entreprises(arg: number | EntreprisesQuery): Observable<EntreprisesResp> {
    const q = typeof arg === 'number' ? { top: arg } : arg;
    return this.http.get<EntreprisesResp>(`${API_BASE}/entreprises`,
      { params: params(q), ...op('Chargement des entreprises prioritaires') });
  }
  filtresEntreprises(): Observable<FiltresEntreprises> {
    return this.cached('filtres-ent', () =>
      this.http.get<FiltresEntreprises>(`${API_BASE}/entreprises/filtres`, op('Chargement des filtres')));
  }
  entreprise(id: string): Observable<FicheEntreprise> {
    return this.http.get<FicheEntreprise>(`${API_BASE}/entreprises/${encodeURIComponent(id)}`,
      op("Analyse du score de l'entreprise (SHAP)"));
  }
  exportUrl(top: number, filtres: Partial<EntreprisesQuery> = {}): string {
    const { classe_effectif, classe_masse_salariale, statut, q } = filtres;
    return `${API_BASE}/entreprises/export?${params({ top, classe_effectif, classe_masse_salariale, statut, q }).toString()}`;
  }

  // --- Micro
  modalites(): Observable<Modalites> {
    return this.cached('modalites', () =>
      this.http.get<Modalites>(`${API_BASE}/assures/modalites`, op('Chargement des listes du formulaire')));
  }
  scorerAssure(profil: ProfilAssure): Observable<ScoreAssure> {
    return this.http.post<ScoreAssure>(`${API_BASE}/assures/score`, profil, op("Calcul du score de l'assuré"));
  }
  scorerFichier(fichier: File): Observable<string> {
    const form = new FormData();
    form.append('fichier', fichier, fichier.name);
    return this.http.post(`${API_BASE}/assures/score-fichier`, form,
      { responseType: 'text', ...op('Scoring du fichier d\'assurés') });
  }

  // --- Qualité
  qualite(): Observable<Qualite> {
    return this.http.get<Qualite>(`${API_BASE}/qualite`, op('Chargement des indicateurs qualité'));
  }
}
