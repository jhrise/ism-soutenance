import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'pilotage' },
  {
    path: 'pilotage', title: "Vue d'ensemble · CNPS",
    data: { section: 'Pilotage', fil: "Vue d'ensemble" },
    loadComponent: () => import('./pages/pilotage').then(m => m.Pilotage),
  },
  {
    path: 'previsions', title: 'Prévisions des sinistres · CNPS',
    data: { section: 'Analyses', fil: 'Prévisions des sinistres' },
    loadComponent: () => import('./pages/observatoire').then(m => m.Observatoire),
  },
  {
    path: 'entreprises', title: 'Entreprises à inspecter · CNPS',
    data: { section: 'Analyses', fil: 'Entreprises à inspecter' },
    loadComponent: () => import('./pages/entreprises').then(m => m.Entreprises),
  },
  {
    path: 'assures', title: "Risque d'un assuré · CNPS",
    data: { section: 'Analyses', fil: "Risque d'un assuré" },
    loadComponent: () => import('./pages/assure').then(m => m.Assure),
  },
  {
    path: 'systeme', title: 'État du service · CNPS',
    data: { section: 'Système', fil: 'État du service' },
    loadComponent: () => import('./pages/systeme').then(m => m.Systeme),
  },
  // { path: 'qualite', loadComponent: () => import('./pages/qualite').then(m => m.Qualite), title: 'Qualité des données' },
  // anciennes adresses conservées
  { path: 'observatoire', redirectTo: 'previsions' },
  { path: 'assure', redirectTo: 'assures' },
  { path: '**', redirectTo: 'pilotage' },
];
