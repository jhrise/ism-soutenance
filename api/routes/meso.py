"""Endpoints Méso : classement des entreprises à inspecter."""
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse

from api.store import store

router = APIRouter(prefix="/api", tags=["meso"])


@router.get("/entreprises")
def entreprises(top: float | None = Query(None, ge=0.1, le=100, description="part du portefeuille en %"),
                limit: int | None = Query(None, ge=1, le=2000),
                classe_effectif: str | None = None,
                statut: str | None = None,
                classe_masse_salariale: str | None = None,
                q: str | None = Query(None, max_length=64, description="recherche dans l'identifiant"),
                tri: str | None = Query(None, description="colonne de tri (ex. score_risque, accidents_avant)"),
                ordre: Literal["asc", "desc"] = "desc",
                page: int | None = Query(None, ge=1, description="active la pagination (1 = première page)"),
                taille: int = Query(50, ge=10, le=500, description="lignes par page")):
    """Entreprises classées par score de risque décroissant.
    Utiliser `top` (ex. top=1 pour le 1 % le plus à risque) ou `limit`.
    Les paramètres `q`, `tri`, `page`, `taille` sont optionnels : sans eux, la réponse est identique
    à la version initiale (toutes les lignes du périmètre)."""
    return store.entreprises(top_pct=top, limit=limit,
                             secteur_effectif=classe_effectif, statut=statut,
                             masse_salariale=classe_masse_salariale, recherche=q,
                             tri=tri, ordre=ordre, page=page, taille=taille)


@router.get("/entreprises/filtres")
def filtres():
    """Valeurs disponibles pour les filtres de la liste des entreprises."""
    return store.entreprises_filtres()


@router.get("/entreprises/export", response_class=PlainTextResponse)
def export(top: float = Query(5.0, ge=0.1, le=100),
           classe_effectif: str | None = None,
           statut: str | None = None,
           classe_masse_salariale: str | None = None,
           q: str | None = Query(None, max_length=64)):
    """Export CSV des entreprises du top `top` %, avec les mêmes filtres optionnels que la liste."""
    csv = store.entreprises_csv(top_pct=top, secteur_effectif=classe_effectif, statut=statut,
                                masse_salariale=classe_masse_salariale, recherche=q)
    return PlainTextResponse(csv, media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=entreprises_prioritaires.csv"})


@router.get("/entreprises/{entreprise_id}")
def entreprise(entreprise_id: str):
    """Fiche d'une entreprise : score, historique et contributions SHAP."""
    try:
        return store.entreprise(entreprise_id)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Entreprise inconnue : {entreprise_id}")
