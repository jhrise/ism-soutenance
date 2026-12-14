"""Endpoints Micro : score de risque d'un assuré et recommandations."""
import io

import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse

from api.schemas import ProfilAssure, ScoreAssure
from api.store import store

router = APIRouter(prefix="/api", tags=["micro"])


@router.get("/assures/modalites")
def modalites():
    """Modalités valides pour chaque champ du formulaire (dérivées du modèle)."""
    return store.micro_modalites()


@router.post("/assures/score", response_model=ScoreAssure)
def scorer(profil: ProfilAssure):
    """Score d'un assuré, décision au seuil 0,56 et recommandations."""
    return store.scorer_assure(profil.model_dump())


@router.post("/assures/score-fichier", response_class=PlainTextResponse)
async def scorer_fichier(fichier: UploadFile = File(...)):
    """Scorer un lot d'assurés fournis en CSV ; renvoie le CSV enrichi des scores."""
    contenu = await fichier.read()
    df = None
    for encodage in ("utf-8-sig", "cp1252"):
        try:
            df = pd.read_csv(io.BytesIO(contenu), sep=None, engine="python", dtype=str, encoding=encodage)
            break
        except UnicodeDecodeError:
            continue
        except Exception:
            raise HTTPException(status_code=400, detail="Fichier CSV illisible.")
    if df is None:
        raise HTTPException(status_code=400, detail="Encodage du fichier CSV non reconnu.")
    if df.empty:
        raise HTTPException(status_code=400, detail="Le fichier CSV ne contient aucune ligne.")
    out = store.scorer_fichier(df.where(df.notna(), None))
    return PlainTextResponse(out.to_csv(index=False), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=assures_scores.csv"})
