import { Prevision } from '../models/types';
import { MOIS_LONGS } from './format';

/** Indicateurs dérivés d'une prévision, calculés uniquement à partir de la réponse de l'API. */
export interface AnalyseMacro {
  anneeRef: number;                 // dernière année complète de l'historique
  anneePrev: number;
  reelRef: number;
  prevu: number;                    // total prévu sur les 12 premiers mois (année de prévision)
  evolutionPrev: number | null;     // prévu vs réel de référence (%)
  reelRefMoins1: number | null;     // année précédant la référence
  evolutionRecente: number | null;  // réel ref vs ref-1 (%)
  moyenneMensuellePrevue: number;
  moisPic: { date: string; valeur: number } | null;
  moisCreux: { date: string; valeur: number } | null;
  saisonPic: { mois: string; indice: number } | null;   // mois historiquement le plus chargé (indice vs moyenne)
  saisonCreux: { mois: string; indice: number } | null;
  incertitudeMoyenne: number | null; // demi-largeur moyenne de l'IC 95 %, en % de la prévision
  observe: { nbMois: number; reel: number; prevu: number; ecart: number; dansIntervalle: number } | null;
}

const somme = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function analyserPrevision(p: Prevision): AnalyseMacro {
  const hist = p.historique;
  const derniere = hist[hist.length - 1]?.date ?? '2025-12';
  const anneeRef = Number(derniere.slice(0, 4));
  const parAnnee = (a: number) => hist.filter(h => h.date.startsWith(`${a}-`));
  const refMoins1 = parAnnee(anneeRef - 1);
  const reelRefMoins1 = refMoins1.length === 12 ? somme(refMoins1.map(h => h.valeur)) : null;
  const reelRef = p.total_reel_2025;

  const prev = p.prevision;
  const tri12 = prev.slice(0, 12).sort((a, b) => b.valeur - a.valeur);

  // saisonnalité : moyenne par mois calendaire sur l'historique, rapportée à la moyenne générale
  let saisonPic: AnalyseMacro['saisonPic'] = null;
  let saisonCreux: AnalyseMacro['saisonCreux'] = null;
  if (hist.length >= 24) {
    const moy = somme(hist.map(h => h.valeur)) / hist.length;
    const parMois = Array.from({ length: 12 }, (_, m) => {
      const xs = hist.filter(h => Number(h.date.slice(5)) === m + 1).map(h => h.valeur);
      return xs.length ? somme(xs) / xs.length / moy : 1;
    });
    const iMax = parMois.indexOf(Math.max(...parMois));
    const iMin = parMois.indexOf(Math.min(...parMois));
    saisonPic = { mois: MOIS_LONGS[iMax], indice: (parMois[iMax] - 1) * 100 };
    saisonCreux = { mois: MOIS_LONGS[iMin], indice: (parMois[iMin] - 1) * 100 };
  }

  const inc = prev.slice(0, 12).filter(x => x.valeur > 0).map(x => ((x.haut - x.bas) / 2) / x.valeur * 100);

  const prevParDate = new Map(prev.map(x => [x.date, x]));
  const obs = p.reel_2026_observe.filter(o => prevParDate.has(o.date));
  let observe: AnalyseMacro['observe'] = null;
  if (obs.length) {
    const reel = somme(obs.map(o => o.valeur));
    const prevu = somme(obs.map(o => prevParDate.get(o.date)!.valeur));
    const dansIntervalle = obs.filter(o => {
      const x = prevParDate.get(o.date)!;
      return o.valeur >= x.bas && o.valeur <= x.haut;
    }).length;
    observe = { nbMois: obs.length, reel, prevu, ecart: prevu ? ((reel - prevu) / prevu) * 100 : 0, dansIntervalle };
  }

  // l'évolution annuelle compare 12 mois à 12 mois, quel que soit l'horizon demandé
  const annuel = prev.length === 12;
  const prevu12 = annuel ? p.total_prevu : Math.round(somme(prev.slice(0, 12).map(x => x.valeur)));
  const evolutionPrev = annuel ? p.evolution_pct : (reelRef && prev.length >= 12 ? (prevu12 / reelRef - 1) * 100 : null);

  return {
    anneeRef,
    anneePrev: Number(prev[0]?.date.slice(0, 4) ?? anneeRef + 1),
    reelRef,
    prevu: prevu12,
    evolutionPrev,
    reelRefMoins1,
    evolutionRecente: reelRefMoins1 ? ((reelRef - reelRefMoins1) / reelRefMoins1) * 100 : null,
    moyenneMensuellePrevue: prev.length ? prevu12 / Math.min(12, prev.length) : 0,
    moisPic: tri12[0] ? { date: tri12[0].date, valeur: tri12[0].valeur } : null,
    moisCreux: tri12.length ? { date: tri12[tri12.length - 1].date, valeur: tri12[tri12.length - 1].valeur } : null,
    saisonPic, saisonCreux,
    incertitudeMoyenne: inc.length ? somme(inc) / inc.length : null,
    observe,
  };
}

export interface TotalAnnuel { annee: number; total: number; type: 'reel' | 'prevision'; variation: number | null; }

/** Totaux par année civile complète (12 mois) : réel historique puis prévision. */
export function totauxAnnuels(p: Prevision): TotalAnnuel[] {
  const groupes = new Map<number, { type: 'reel' | 'prevision'; valeurs: number[] }>();
  for (const h of p.historique) {
    const a = Number(h.date.slice(0, 4));
    if (!groupes.has(a)) groupes.set(a, { type: 'reel', valeurs: [] });
    groupes.get(a)!.valeurs.push(h.valeur);
  }
  for (const x of p.prevision) {
    const a = Number(x.date.slice(0, 4));
    if (groupes.get(a)?.type === 'reel') continue;
    if (!groupes.has(a)) groupes.set(a, { type: 'prevision', valeurs: [] });
    groupes.get(a)!.valeurs.push(x.valeur);
  }
  const out: TotalAnnuel[] = [];
  for (const [annee, g] of [...groupes].sort((a, b) => a[0] - b[0])) {
    if (g.valeurs.length !== 12) continue;
    // horizon de 12 mois : total officiel de l'API, identique aux indicateurs affichés ailleurs
    const total = g.type === 'prevision' && p.prevision.length === 12 ? p.total_prevu : Math.round(somme(g.valeurs));
    const prec = out[out.length - 1];
    out.push({ annee, total, type: g.type, variation: prec && prec.annee === annee - 1 ? (total / prec.total - 1) * 100 : null });
  }
  return out;
}

export interface Extremes {
  max: { date: string; valeur: number };
  min: { date: string; valeur: number };
  moyenne: number;
  /** Évolution annuelle moyenne entre la première et la dernière année complète (%). */
  croissanceMoyenne: number | null;
  premiereAnnee: number | null;
  derniereAnnee: number | null;
}

/** Valeurs extrêmes et tendance de fond de l'historique observé. */
export function extremesHistorique(p: Prevision): Extremes | null {
  const h = p.historique;
  if (!h.length) return null;
  const max = h.reduce((a, b) => (b.valeur > a.valeur ? b : a));
  const min = h.reduce((a, b) => (b.valeur < a.valeur ? b : a));
  const reels = totauxAnnuels(p).filter(t => t.type === 'reel');
  const n = reels.length;
  const croissanceMoyenne = n >= 2 && reels[0].total > 0
    ? (Math.pow(reels[n - 1].total / reels[0].total, 1 / (reels[n - 1].annee - reels[0].annee)) - 1) * 100
    : null;
  return {
    max: { date: max.date, valeur: max.valeur }, min: { date: min.date, valeur: min.valeur },
    moyenne: somme(h.map(x => x.valeur)) / h.length,
    croissanceMoyenne, premiereAnnee: n ? reels[0].annee : null, derniereAnnee: n ? reels[n - 1].annee : null,
  };
}

export interface SerieAnnuelle { annee: number; type: 'reel' | 'prevision'; valeurs: (number | null)[]; }

/** Valeurs mensuelles (janvier → décembre) par année, pour comparer les années entre elles. */
export function seriesParAnnee(p: Prevision): SerieAnnuelle[] {
  const map = new Map<number, SerieAnnuelle>();
  const ajouter = (date: string, v: number, type: 'reel' | 'prevision') => {
    const a = Number(date.slice(0, 4)); const m = Number(date.slice(5)) - 1;
    if (!map.has(a)) map.set(a, { annee: a, type, valeurs: Array(12).fill(null) });
    const s = map.get(a)!;
    if (s.type === 'reel' && type === 'prevision') return;
    s.valeurs[m] = v;
  };
  p.historique.forEach(h => ajouter(h.date, h.valeur, 'reel'));
  p.prevision.forEach(x => ajouter(x.date, x.valeur, 'prevision'));
  return [...map.values()].sort((a, b) => a.annee - b.annee);
}

export type NiveauClassement = { libelle: string; ton: 'danger' | 'warning' | 'primary' | 'neutre'; centile: number };

/**
 * Position d'une entreprise dans le classement du modèle Méso, exprimée avec les
 * périmètres d'inspection proposés dans l'application (top 1, 5 et 10 %).
 */
export function niveauClassement(rang: number | undefined, total: number | undefined): NiveauClassement | null {
  if (!rang || !total) return null;
  const centile = (rang / total) * 100;
  if (centile <= 1) return { libelle: 'Priorité très élevée', ton: 'danger', centile };
  if (centile <= 5) return { libelle: 'Priorité élevée', ton: 'warning', centile };
  if (centile <= 10) return { libelle: 'À surveiller', ton: 'primary', centile };
  return { libelle: 'Hors périmètre prioritaire', ton: 'neutre', centile };
}

/** Niveau d'alerte d'une évolution prévue de sinistralité (seuils d'affichage, en %). */
export function niveauEvolution(v: number | null | undefined): 'danger' | 'warning' | 'success' | 'neutre' {
  if (v == null) return 'neutre';
  if (v >= 5) return 'danger';
  if (v >= 1) return 'warning';
  if (v <= -1) return 'success';
  return 'neutre';
}

export const SEUILS_EVOLUTION = 'Hausse ≥ 5 % : alerte · 1 à 5 % : vigilance · baisse ≥ 1 % : favorable';
