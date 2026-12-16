print("🔥 USANDO backend/app/main.py 🔥")

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from pathlib import Path
import json
import time
from uuid import uuid4

from backend.app.api.routes.library import router as library_router

app = FastAPI()

# TEMPORAL MEDIA DEBUG: observar headers; no consumir ni reconstruir el body.
@app.middleware("http")
async def debug_media_range(request, call_next):
    if request.method not in {"GET", "HEAD"} or not request.url.path.startswith("/media/"):
        return await call_next(request)

    timestamp = int(time.time() * 1000)
    started = time.perf_counter()
    response = await call_next(request)
    response_headers_ms = (time.perf_counter() - started) * 1000
    try:
        content_range = response.headers.get("content-range")
        content_length = response.headers.get("content-length")
        total = content_range.rsplit("/", 1)[-1] if content_range else None
        if not (total and total.isdigit()):
            total = content_length if response.status_code == 200 else None
        print("[MEDIA RANGE] " + json.dumps({
            "timestamp": timestamp,
            "method": request.method,
            "path": request.url.path,
            "requestRange": request.headers.get("range"),
            "status": response.status_code,
            "contentRange": content_range,
            "contentLength": content_length,
            "acceptRanges": response.headers.get("accept-ranges"),
            "fileSize": int(total) if total and total.isdigit() else None,
            "responseHeadersMs": round(response_headers_ms, 3),
        }, ensure_ascii=True), flush=True)
    except Exception:
        pass  # Un fallo diagnóstico no debe impedir devolver la respuesta.
    return response
# FIN TEMPORAL MEDIA DEBUG

# ==========================
# RUTAS BASE
# ==========================

BASE_DIR = Path(__file__).resolve().parents[2]

FRONTEND_DIR = BASE_DIR / "frontend"
STATIC_DIR = FRONTEND_DIR / "static"

# 📁 Raíz multimedia REAL
import os

DEFAULT_MEDIA = BASE_DIR / "media"
MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", DEFAULT_MEDIA))


# ==========================
# VALIDACIONES
# ==========================

for path, name in [
    (FRONTEND_DIR, "FRONTEND_DIR"),
    (STATIC_DIR, "STATIC_DIR"),
    (MEDIA_ROOT, "MEDIA_ROOT"),
]:
    if not path.exists():
        raise RuntimeError(f"{name} no existe: {path}")

# ==========================
# STATIC FILES
# ==========================

# Frontend assets
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Media (Series / Movies / etc)
primary_media = StaticFiles(directory=MEDIA_ROOT)
secondary_media = StaticFiles(directory=Path(r"E:\Media"), check_dir=False)


@app.api_route("/media/{path:path}", methods=["GET", "HEAD"], name="media")
async def serve_media(path: str, request: Request):
    try:
        return await primary_media.get_response(path, request.scope)
    except StarletteHTTPException as exc:
        if exc.status_code != 404:
            raise
    return await secondary_media.get_response(path, request.scope)

# Espécimen experimental: no expone source ni resultados del Laboratorio.
app.mount("/laboratorio-media/eva-e01-dash", StaticFiles(
    directory=BASE_DIR / "laboratorio" / "media" / "eva-e01-dash" / "presentation",
    check_dir=False,
), name="laboratorio-eva-e01")

app.mount("/laboratorio-media/eva-e01-dash-b1", StaticFiles(
    directory=BASE_DIR / "laboratorio" / "media" / "eva-e01-dash" / "presentation-b1",
    check_dir=False,
), name="laboratorio-eva-e01-b1")

app.mount("/laboratorio-media/28-days-later-dash", StaticFiles(
    directory=BASE_DIR / "laboratorio" / "media" / "28-days-later-dash" / "presentation",
    check_dir=False,
), name="laboratorio-28-days-later")

# ==========================
# FRONTEND
# ==========================


@app.get("/", response_class=HTMLResponse)
def serve_frontend():
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(
            status_code=500, detail=f"index.html no encontrado en {index_path}"
        )
    return index_path.read_text(encoding="utf-8")


@app.get("/laboratorio", response_class=HTMLResponse)
def serve_laboratorio():
    index_path = STATIC_DIR / "laboratorio" / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=500, detail="Laboratorio no encontrado")
    return index_path.read_text(encoding="utf-8")


@app.post("/api/laboratorio/snapshots", status_code=201)
def save_laboratorio_snapshot(payload: dict):
    received_at = int(time.time() * 1000)
    if not all(isinstance(payload.get(section), dict)
               for section in ("environment", "media", "codecs", "mse", "input")):
        raise HTTPException(status_code=422, detail="Snapshot inválido: faltan secciones de diagnóstico")
    try:
        contents = json.dumps({"serverTimestamp": received_at, "snapshot": payload},
                              ensure_ascii=True, indent=2, allow_nan=False)
    except (ValueError, TypeError):
        raise HTTPException(status_code=422, detail="Snapshot no serializable como JSON válido")
    results_dir = BASE_DIR / "laboratorio" / "results"
    filename = f"snapshot-{received_at}-{uuid4().hex}.json"
    try:
        results_dir.mkdir(parents=True, exist_ok=True)
        with (results_dir / filename).open("x", encoding="utf-8") as output:
            output.write(contents + "\n")
    except OSError:
        raise HTTPException(status_code=500, detail="No se pudo guardar el snapshot en el servidor")
    return {"success": True, "snapshot": filename}


# ==========================
# API
# ==========================

app.include_router(library_router)

# DEBUG CLIENT: puente genérico de diagnóstico del cliente, solo stdout.
@app.post("/api/debug/client")
def debug_client(payload: dict):
    print("[CLIENT DEBUG] " + json.dumps(payload, ensure_ascii=True), flush=True)
    return {"ok": True}
# FIN DEBUG CLIENT
