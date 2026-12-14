import { Injectable, effect, signal } from '@angular/core';
import { EntreprisesQuery } from '../models/types';

export interface ColonneEtat { cle: string; visible: boolean; largeur: number; }

const CLE = 'cnps.meso.etat';

export const REQUETE_DEFAUT: EntreprisesQuery = { top: 1, page: 1, taille: 50, tri: 'score_risque', ordre: 'desc' };

export const COLONNES_DEFAUT: ColonneEtat[] = [
  { cle: 'rang', visible: true, largeur: 72 },
  { cle: 'priorite', visible: true, largeur: 170 },
  { cle: 'entreprise_id', visible: true, largeur: 190 },
  { cle: 'classe_effectif', visible: true, largeur: 110 },
  { cle: 'classe_masse_salariale', visible: false, largeur: 140 },
  { cle: 'statut', visible: true, largeur: 210 },
  { cle: 'accidents_annee', visible: true, largeur: 110 },
  { cle: 'accidents_avant', visible: true, largeur: 120 },
  { cle: 'deces_avant', visible: false, largeur: 110 },
  { cle: 'score_risque', visible: true, largeur: 170 },
];

/** Filtres, tri, pagination et colonnes du tableau Méso, conservés pendant la session. */
@Injectable({ providedIn: 'root' })
export class MesoState {
  readonly requete = signal<EntreprisesQuery>({ ...REQUETE_DEFAUT });
  readonly colonnes = signal<ColonneEtat[]>(COLONNES_DEFAUT.map(c => ({ ...c })));

  constructor() {
    try {
      const brut = sessionStorage.getItem(CLE);
      if (brut) {
        const s = JSON.parse(brut) as { requete?: EntreprisesQuery; colonnes?: ColonneEtat[] };
        if (s.requete) this.requete.set({ ...REQUETE_DEFAUT, ...s.requete });
        if (s.colonnes?.length === COLONNES_DEFAUT.length) this.colonnes.set(s.colonnes);
      }
    } catch { /* stockage indisponible : valeurs par défaut */ }
    effect(() => {
      const etat = { requete: this.requete(), colonnes: this.colonnes() };
      try { sessionStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* ignoré */ }
    });
  }

  maj(patch: Partial<EntreprisesQuery>, garderPage = false): void {
    this.requete.update(r => ({ ...r, ...patch, page: garderPage ? (patch.page ?? r.page) : 1 }));
  }

  reinitialiserFiltres(): void {
    this.requete.update(r => ({ ...r, q: undefined, classe_effectif: undefined, classe_masse_salariale: undefined, statut: undefined, page: 1 }));
  }

  reinitialiserColonnes(): void { this.colonnes.set(COLONNES_DEFAUT.map(c => ({ ...c }))); }
}
