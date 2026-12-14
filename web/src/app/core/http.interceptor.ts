import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, tap, throwError } from 'rxjs';
import { OPERATION, estInjoignable, traduireErreur } from './api-error';
import { RequestLog } from './request-log';

function nouvelId(): string {
  const c = globalThis.crypto;
  return c?.randomUUID ? c.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(16).slice(2, 14);
}

/**
 * Trace chaque appel API (identifiant, durée, statut) dans le journal et convertit
 * les erreurs HTTP en `ApiError` lisibles par l'utilisateur.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api')) return next(req);

  const log = inject(RequestLog);
  const id = nouvelId();
  const operation = req.context.get(OPERATION);
  const debut = performance.now();
  const date = new Date().toISOString();
  const url = req.urlWithParams;
  log.start({ id, operation, methode: req.method, url, debut, date });

  return next(req.clone({ setHeaders: { 'X-Request-ID': id } })).pipe(
    tap(ev => {
      if (ev instanceof HttpResponse) {
        log.joignable.set(true);
        const serveur = Number(ev.headers.get('X-Process-Time-Ms'));
        log.end(id, {
          statut: ev.status, ok: true, message: null,
          dureeMs: Math.round(performance.now() - debut),
          dureeServeurMs: Number.isFinite(serveur) && ev.headers.has('X-Process-Time-Ms') ? serveur : null,
        });
      }
    }),
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) return throwError(() => err);
      const dureeMs = Math.round(performance.now() - debut);
      const serveur = err.headers?.get('X-Process-Time-Ms');
      const apiErr = traduireErreur(err, operation, {
        operation, statut: err.status, requestId: err.headers?.get('X-Request-ID') ?? id,
        date, dureeMs, methode: req.method, url,
      });
      log.joignable.set(!estInjoignable(err));
      log.end(id, {
        statut: err.status, ok: false, dureeMs, message: apiErr.titre,
        dureeServeurMs: serveur ? Number(serveur) : null,
      });
      return throwError(() => apiErr);
    }),
  );
};
