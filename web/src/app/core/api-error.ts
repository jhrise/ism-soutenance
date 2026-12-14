import { HttpContextToken, HttpErrorResponse } from '@angular/common/http';

/** Libellé métier de l'opération, attaché à chaque requête (affiché pendant le chargement et dans le journal). */
export const OPERATION = new HttpContextToken<string>(() => 'Requête au serveur');

/** Erreur API traduite en langage utilisateur ; les détails techniques restent consultables à part. */
export class ApiError {
  constructor(
    readonly titre: string,
    readonly message: string,
    readonly reessayable: boolean,
    readonly details: ApiErrorDetails,
  ) {}
}

export interface ApiErrorDetails {
  operation: string;
  statut: number;
  requestId: string | null;
  date: string;
  dureeMs: number;
  methode: string;
  url: string;
  messageTechnique: string | null;
}

/** Message renvoyé par FastAPI (`detail`), filtré : jamais de trace ni d'objet brut. */
function messageServeur(err: HttpErrorResponse): string | null {
  const detail = err.error && typeof err.error === 'object' ? err.error.detail : null;
  if (typeof detail === 'string') return detail.slice(0, 200);
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d: { loc?: unknown[]; msg?: string }) =>
      `${(d.loc ?? []).slice(1).join('.') || 'champ'} : ${d.msg ?? 'invalide'}`).join(' ; ').slice(0, 200);
  }
  return null;
}

/** Un 5xx sans X-Request-ID ne vient pas de l'API mais d'un proxy intermédiaire qui n'a pas pu la joindre. */
export function estInjoignable(err: HttpErrorResponse): boolean {
  return err.status === 0 || (err.status >= 500 && !err.headers?.has('X-Request-ID'));
}

export function traduireErreur(err: HttpErrorResponse, operation: string, details: Omit<ApiErrorDetails, 'messageTechnique'>): ApiError {
  const technique = messageServeur(err);
  const d: ApiErrorDetails = { ...details, messageTechnique: technique };
  const op = operation.charAt(0).toLowerCase() + operation.slice(1);

  if (estInjoignable(err)) {
    return new ApiError('Serveur injoignable',
      `Impossible de contacter le serveur d'analyse pendant l'opération « ${op} ». ` +
      `Vérifiez votre connexion ou que le service API est démarré, puis réessayez.`, true, d);
  }
  if (err.status === 404) {
    return new ApiError('Élément introuvable',
      `L'élément demandé n'existe pas ou n'est plus disponible (${op}). Actualisez la liste puis réessayez.`, false, d);
  }
  if (err.status === 400 || err.status === 422) {
    return new ApiError('Données invalides',
      `Le serveur n'a pas pu traiter la demande : certaines informations sont manquantes ou mal formées. ` +
      `Vérifiez votre saisie puis réessayez.`, false, d);
  }
  if (err.status === 413) {
    return new ApiError('Fichier trop volumineux', `Le fichier envoyé dépasse la taille acceptée par le serveur.`, false, d);
  }
  if (err.status === 504 || err.status === 502 || err.status === 503) {
    return new ApiError('Service temporairement indisponible',
      `Le serveur d'analyse ne répond pas pour le moment (${op}). Patientez quelques instants puis réessayez.`, true, d);
  }
  return new ApiError('Erreur du serveur',
    `Une erreur inattendue s'est produite pendant l'opération « ${op} ». ` +
    `Réessayez ; si le problème persiste, transmettez la référence de la requête au support.`, true, d);
}
