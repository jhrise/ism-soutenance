/** Formats et libellés partagés (fr-FR). */

const NF = new Intl.NumberFormat('fr-FR');
const NF1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export const fmt = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '-' : NF.format(Math.round(n)));
export const fmt1 = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '-' : NF1.format(n));
export const pct = (n: number | null | undefined, signe = true): string =>
  n == null || !Number.isFinite(n) ? '-' : `${signe && n > 0 ? '+' : ''}${NF1.format(n)} %`;

/** Score de modèle (0–1) exprimé en pourcentage : 0.874 -> "87,4 %". */
export const scorePct = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '-' : `${NF1.format(v * 100)} %`);

/** Centile de classement : 0.3 -> "< 1 %", 4.2 -> "4 %". */
export const centileTxt = (c: number): string => (c < 1 ? '< 1 %' : `${Math.round(c)} %`);

/** "2026-03" -> "mars 2026" */
export function moisLong(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MOIS_LONGS[m - 1] ?? ym} ${y}`;
}
/** "2021-01" -> "janv. 2021" */
export function moisAnnee(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MOIS_COURTS[m - 1] ?? ym} ${y}`;
}
export function moisCourt(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MOIS_COURTS[m - 1] ?? ym} ${String(y).slice(2)}`;
}

/** Sens d'une variation de sinistralité : une hausse est défavorable. */
export function tendance(v: number | null | undefined, seuil = 0.5): 'up' | 'down' | 'flat' {
  if (v == null || !Number.isFinite(v) || Math.abs(v) < seuil) return 'flat';
  return v > 0 ? 'up' : 'down';
}

/** `bom` : préfixe UTF-8 pour qu'Excel lise correctement les accents. */
export function telechargerTexte(nom: string, contenu: string, type = 'text/csv;charset=utf-8', bom = true): void {
  const blob = new Blob([(bom ? '\ufeff' : '') + contenu], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function versCsv(lignes: Record<string, unknown>[], colonnes: { cle: string; libelle: string }[]): string {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [colonnes.map(c => esc(c.libelle)).join(';'),
    ...lignes.map(l => colonnes.map(c => esc(l[c.cle])).join(';'))].join('\n');
}

/* ---------- Méso : libellés des facteurs SHAP ---------- */

const VARIABLES_NUM: Record<string, string> = {
  anciennete: "Ancienneté de l'entreprise",
  accidents_annee: "Accidents dans l'année",
  deces_annee: "Décès dans l'année",
  accidents_avant: 'Accidents des années précédentes',
  deces_avant: 'Décès des années précédentes',
};
const PREFIXES: { prefixe: string; libelle: string; champ: 'classe_effectif' | 'classe_masse_salariale' | 'statut' }[] = [
  { prefixe: 'CLASSE_EFFECTIF_', libelle: 'Effectif', champ: 'classe_effectif' },
  { prefixe: 'CLASSE_MASSE_SALARIALE_', libelle: 'Masse salariale', champ: 'classe_masse_salariale' },
  { prefixe: 'STATUT_ENTREPRISE_', libelle: 'Statut', champ: 'statut' },
];

export interface FicheValeurs {
  classe_effectif: string; classe_masse_salariale: string; statut: string;
  accidents_annee: number; accidents_avant: number; deces_avant: number;
}

/**
 * Traduit une variable du modèle en phrase lisible, en s'appuyant sur la valeur réelle de l'entreprise.
 * Pour une variable indicatrice (one-hot) non active, on indique que l'entreprise n'est PAS dans cette modalité.
 */
export function libelleFacteur(variable: string, f: FicheValeurs): { libelle: string; valeur: string } {
  if (variable in VARIABLES_NUM) {
    const v: Record<string, number | undefined> = {
      accidents_annee: f.accidents_annee, accidents_avant: f.accidents_avant, deces_avant: f.deces_avant,
    };
    return { libelle: VARIABLES_NUM[variable], valeur: v[variable] != null ? fmt(v[variable]) : '' };
  }
  for (const p of PREFIXES) {
    if (variable.startsWith(p.prefixe)) {
      const modalite = variable.slice(p.prefixe.length);
      const actif = String(f[p.champ]) === modalite;
      return { libelle: `${p.libelle} ${actif ? '' : '≠ '}${modalite.toLowerCase()}`, valeur: '' };
    }
  }
  return { libelle: variable, valeur: '' };
}

/* ---------- Micro ---------- */
export const CHAMPS_ASSURE = [
  { f: 'sexe', k: 'SEXE', label: 'Sexe', groupe: 'Assuré' },
  { f: 'classe_age', k: 'CLASSE_AGE', label: "Tranche d'âge", groupe: 'Assuré' },
  { f: 'nationalite', k: 'nationalite', label: 'Nationalité', groupe: 'Assuré' },
  { f: 'profession', k: 'profession', label: 'Profession', groupe: 'Emploi' },
  { f: 'classe_salaire', k: 'CLASSE_SALAIRE', label: 'Salaire mensuel (FCFA)', groupe: 'Emploi' },
  { f: 'classe_anciennete_entreprise', k: 'CLASSE_ANCIENNETE_ENTREPRISE', label: "Ancienneté dans l'entreprise", groupe: 'Emploi' },
  { f: 'classe_effectif', k: 'CLASSE_EFFECTIF', label: "Effectif de l'employeur", groupe: 'Employeur' },
  { f: 'classe_masse_salariale', k: 'CLASSE_MASSE_SALARIALE', label: "Masse salariale de l'employeur", groupe: 'Employeur' },
] as const;

/** Ordre naturel des tranches (âge, salaire, effectif...) plutôt qu'alphabétique. */
export function trierModalites(valeurs: string[]): string[] {
  const rang = (v: string): number => {
    if (v === 'NON RENSEIGNE' || v === 'NON INDIQUEE') return 1e12;
    if (v.startsWith('<')) return -1;
    const m = v.match(/^(\d+)(k|m)?/i);
    if (!m) return 1e11;
    const mult = m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : 1;
    return Number(m[1]) * mult + (v.includes('+') ? 0.5 : 0);
  };
  const numeriques = valeurs.every(v => rang(v) !== 1e11);
  return [...valeurs].sort((a, b) => (numeriques ? rang(a) - rang(b) : 0) || (rang(a) === 1e12 ? 1 : rang(b) === 1e12 ? -1 : a.localeCompare(b, 'fr')));
}
