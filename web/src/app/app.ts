import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { Icon } from './core/icon';
import { Toasts } from './core/notify';
import { ConfirmHost } from './core/confirm';
import { RequestLog } from './core/request-log';
import { ApiStatus } from './core/api-status';
import { RequestPanel } from './ui/request-panel';

interface NavItem { lien: string; libelle: string; icone: string; niveau?: string; }
interface NavGroupe { titre: string; items: NavItem[]; }

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Toasts, ConfirmHost, RequestPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'navOuverte.set(false)' },
  template: `
    <a href="#contenu"
       class="absolute -left-[999px] top-0 z-[100] rounded-sm bg-surface px-4 py-2 font-semibold shadow-lg focus:left-4 focus:top-4">Aller au contenu</a>

    <div class="grid min-h-dvh grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside aria-label="Navigation principale"
             class="fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-line bg-surface transition-[transform,visibility] duration-200
                    lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 lg:visible"
             [class]="navOuverte() ? 'translate-x-0 visible shadow-lg' : '-translate-x-full invisible'">
        <a routerLink="/pilotage" (click)="navOuverte.set(false)"
           class="flex h-16 items-center gap-3 border-b border-line px-4 no-underline">
          <img src="cnps-embleme.png" alt="" width="26" height="32" class="h-8 w-auto" />
          <span class="min-w-0">
            <span class="block text-lg leading-tight font-extrabold tracking-wide text-primary">CNPS</span>
            <span class="block truncate text-2xs font-medium text-muted">Prévention prédictive des AT</span>
          </span>
        </a>
        <nav class="flex flex-1 flex-col gap-5 overflow-auto px-3 py-4" aria-label="Rubriques">
          @for (g of navigation; track g.titre) {
            <div>
              <div class="px-2.5 pb-1.5 text-2xs font-bold tracking-wider text-subtle uppercase">{{ g.titre }}</div>
              <ul class="flex flex-col gap-0.5">
                @for (i of g.items; track i.lien) {
                  <li>
                    <a [routerLink]="i.lien" routerLinkActive="active" ariaCurrentWhenActive="page" (click)="navOuverte.set(false)"
                       class="group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-base font-medium text-muted no-underline transition-colors
                              hover:bg-surface-2 hover:text-ink [&.active]:bg-primary-subtle [&.active]:font-semibold [&.active]:text-primary">
                      <app-icon [name]="i.icone" [size]="17" />
                      <span class="flex-1">{{ i.libelle }}</span>
                      @if (i.niveau) {
                        <span class="rounded-sm border border-line px-1 text-2xs font-bold tracking-wide text-subtle uppercase
                                     group-[.active]:border-primary-soft group-[.active]:text-primary">{{ i.niveau }}</span>
                      }
                    </a>
                  </li>
                }
              </ul>
            </div>
          }
        </nav>
        <div class="border-t border-line p-3">
          <a routerLink="/systeme" (click)="navOuverte.set(false)"
             class="flex items-center gap-2 rounded-md px-2.5 py-2 text-xs text-muted no-underline hover:bg-surface-2">
            <span class="dot" [class.dot-success]="status.etat() === 'en-ligne'" [class.dot-warning]="status.etat() === 'degrade'"
                  [class.dot-danger]="status.etat() === 'hors-ligne'"></span>
            <span>{{ libelleEtat() }}</span>
          </a>
        </div>
      </aside>
      @if (navOuverte()) {
        <div class="fixed inset-0 z-30 bg-ink/35 lg:hidden" (click)="navOuverte.set(false)" aria-hidden="true"></div>
      }

      <div class="flex min-w-0 flex-col">
        <header class="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur-sm lg:px-8">
          <button class="btn btn-ghost btn-icon lg:hidden" (click)="navOuverte.set(true)" aria-label="Ouvrir le menu"
                  [attr.aria-expanded]="navOuverte()">
            <app-icon name="menu" [size]="18" />
          </button>
          <nav class="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-subtle" aria-label="Fil d'Ariane">
            <a routerLink="/pilotage" class="hidden text-muted no-underline hover:text-primary sm:inline">Accueil</a>
            @if (fil().section) {
              <span class="hidden items-center gap-1.5 sm:inline-flex"><app-icon name="chevron-right" [size]="13" />{{ fil().section }}</span>
            }
            @if (fil().titre) {
              <span class="hidden sm:inline-flex"><app-icon name="chevron-right" [size]="13" /></span>
              <span class="truncate font-semibold text-ink" aria-current="page">{{ fil().titre }}</span>
            }
          </nav>
          <div class="flex items-center gap-2">
            @if (log.operationEnCours(); as op) {
              <span class="hidden max-w-72 items-center gap-2 text-xs text-primary md:inline-flex" role="status">
                <span class="spinner size-3.5"></span><span class="truncate">{{ op }}…</span>
              </span>
            }
            <button class="btn btn-ghost btn-sm" (click)="journal.set(true)"
                    [attr.aria-label]="'Ouvrir le journal des échanges' + (log.nbErreurs() ? ', ' + log.nbErreurs() + ' erreur(s)' : '')">
              <app-icon name="activity" [size]="15" />
              <span class="hidden sm:inline">Journal</span>
              @if (log.nbErreurs()) { <span class="badge badge-danger">{{ log.nbErreurs() }}</span> }
            </button>
          </div>
          @if (log.enCours().length) { <div class="progress-line absolute inset-x-0 -bottom-px"></div> }
        </header>
        <main id="contenu" tabindex="-1" class="mx-auto w-full max-w-[1440px] flex-1 p-4 outline-none sm:p-6 lg:p-8">
          <router-outlet />
        </main>
      </div>
    </div>
    @if (journal()) { <app-request-panel (close)="journal.set(false)" /> }
    <app-toasts />
    <app-confirm-host />
  `,
})
export class App implements OnInit {
  status = inject(ApiStatus);
  log = inject(RequestLog);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  navOuverte = signal(false);
  journal = signal(false);

  navigation: NavGroupe[] = [
    { titre: 'Pilotage', items: [{ lien: '/pilotage', libelle: "Vue d'ensemble", icone: 'dashboard' }] },
    {
      titre: 'Analyses', items: [
        { lien: '/previsions', libelle: 'Prévisions des sinistres', icone: 'trend', niveau: 'Macro' },
        { lien: '/entreprises', libelle: 'Entreprises à inspecter', icone: 'building', niveau: 'Méso' },
        { lien: '/assures', libelle: "Risque d'un assuré", icone: 'user', niveau: 'Micro' },
      ],
    },
    { titre: 'Système', items: [{ lien: '/systeme', libelle: 'État du service', icone: 'server' }] },
  ];

  fil = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      startWith(null),
      map(() => {
        let r = this.route.snapshot;
        while (r.firstChild) r = r.firstChild;
        return { section: (r.data['section'] as string) ?? '', titre: (r.data['fil'] as string) ?? '' };
      }),
    ),
    { initialValue: { section: '', titre: '' } },
  );

  libelleEtat = computed(() => ({
    'verification': 'Vérification du service…',
    'en-ligne': 'Service opérationnel',
    'degrade': 'Service partiel · voir le détail',
    'hors-ligne': 'Service injoignable · voir le détail',
  })[this.status.etat()]);

  ngOnInit() { this.status.verifier(); }
}
