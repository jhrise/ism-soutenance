import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/**
 * Largeur réelle de l'élément hôte d'un graphique, en pixels CSS.
 * Le graphique est dessiné à cette largeur : textes et traits gardent leur taille sur tous les écrans.
 */
export function largeurHote(min = 300, initiale = 900): Signal<number> {
  const el = inject(ElementRef<HTMLElement>);
  const largeur = signal(initiale);
  const destroy = inject(DestroyRef);
  afterNextRender(() => {
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(min, Math.round(e.contentRect.width));
      if (w !== largeur()) largeur.set(w);
    });
    ro.observe(el.nativeElement);
    destroy.onDestroy(() => ro.disconnect());
  });
  return largeur.asReadonly();
}
