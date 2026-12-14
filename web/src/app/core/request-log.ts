import { Injectable, computed, signal } from '@angular/core';

export interface RequestEntry {
  id: string;
  operation: string;
  methode: string;
  url: string;
  debut: number;
  date: string;
  statut: number | null;     // null tant que la requête est en cours
  dureeMs: number | null;
  dureeServeurMs: number | null;
  ok: boolean | null;
  message: string | null;
}

const MAX = 60;

/** Journal des échanges avec l'API (session courante, en mémoire uniquement). */
@Injectable({ providedIn: 'root' })
export class RequestLog {
  readonly entries = signal<RequestEntry[]>([]);
  readonly enCours = computed(() => this.entries().filter(e => e.statut === null));
  readonly operationEnCours = computed(() => this.enCours()[0]?.operation ?? null);
  readonly nbErreurs = computed(() => this.entries().filter(e => e.ok === false).length);
  /** Le serveur a-t-il répondu lors du dernier échange terminé (null avant le premier) ? */
  readonly joignable = signal<boolean | null>(null);

  start(e: Omit<RequestEntry, 'statut' | 'dureeMs' | 'dureeServeurMs' | 'ok' | 'message'>): void {
    const entry: RequestEntry = { ...e, statut: null, dureeMs: null, dureeServeurMs: null, ok: null, message: null };
    this.entries.update(list => [entry, ...list].slice(0, MAX));
  }

  end(id: string, patch: Pick<RequestEntry, 'statut' | 'dureeMs' | 'dureeServeurMs' | 'ok' | 'message'>): void {
    this.entries.update(list => list.map(e => (e.id === id ? { ...e, ...patch } : e)));
  }

  clear(): void {
    this.entries.update(list => list.filter(e => e.statut === null));
  }
}
