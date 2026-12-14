import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { finalize } from 'rxjs';
import { Api } from '../services/api';
import { Sante } from '../models/types';
import { ApiError } from './api-error';
import { RequestLog } from './request-log';

export type EtatConnexion = 'verification' | 'en-ligne' | 'degrade' | 'hors-ligne';

/** État du serveur d'analyse et des données qu'il a pu charger (partagé par toute l'application). */
@Injectable({ providedIn: 'root' })
export class ApiStatus {
  private api = inject(Api);
  private log = inject(RequestLog);
  readonly sante = signal<Sante | null>(null);
  readonly erreur = signal<ApiError | null>(null);
  readonly derniereVerification = signal<Date | null>(null);
  private enCours = signal(false);

  readonly etat = computed<EtatConnexion>(() => {
    if (this.enCours() && !this.sante() && !this.erreur()) return 'verification';
    if (this.erreur()) return 'hors-ligne';
    const d = this.sante()?.donnees;
    if (d && (!d.meso.disponible || !d.micro.disponible || d.macro.series === 0)) return 'degrade';
    return 'en-ligne';
  });
  readonly mesoDisponible = computed(() => this.sante()?.donnees?.meso.disponible ?? null);

  constructor() {
    // Revérifie dès qu'un échange contredit l'état affiché (serveur tombé ou revenu en cours de session).
    effect(() => {
      const joignable = this.log.joignable();
      untracked(() => {
        const horsLigne = this.etat() === 'hors-ligne';
        if ((joignable === false && !horsLigne) || (joignable === true && horsLigne)) this.verifier();
      });
    });
  }

  verifier(): void {
    if (this.enCours()) return;
    this.enCours.set(true);
    this.api.sante().pipe(finalize(() => {
      this.enCours.set(false);
      this.derniereVerification.set(new Date());
    })).subscribe({
      next: s => { this.sante.set(s); this.erreur.set(null); },
      error: (e: unknown) => { this.erreur.set(e instanceof ApiError ? e : null); this.sante.set(null); },
    });
  }
}
