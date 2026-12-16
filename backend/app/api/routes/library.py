from fastapi import APIRouter
from pathlib import Path
import re

router = APIRouter()

import os
from pathlib import Path

# Si existe variable de entorno MEDIA_ROOT la usamos.
# Si no, usamos la carpeta /media dentro del proyecto.
DEFAULT_MEDIA = Path(__file__).resolve().parents[4] / "media"

MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", DEFAULT_MEDIA))

SERIES_ROOT = MEDIA_ROOT / "Series"
MOVIES_ROOT = MEDIA_ROOT / "Movies"


SUPPORTED_EXTENSIONS = {".mp4"}

# Alternativa validada; el path MP4 sigue siendo la identidad del episodio.
DASH_URLS = {
    "Series/Neon Genesis Evangelion/Season 01/Neo.Genesis.Evangelion.S01E01.mp4":
        "/laboratorio-media/eva-e01-dash-b1/manifest.mpd",
}


def find_cover(directory: Path) -> str | None:
    """
    Busca un archivo de cover dentro del directorio.
    Acepta nombres tipo:
      - cover.jpg
      - cover-dark.jpeg
      - cover_01.png
    """
    if not directory.exists():
        return None

    for file in directory.iterdir():
        if not file.is_file():
            continue

        if not file.stem.lower().startswith("cover"):
            continue

        if file.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
            continue

        return file.name

    return None


@router.get("/library")
def get_library():
    library = {}

    for series_root in (SERIES_ROOT, Path(r"E:\Media") / "Series"):
        if not series_root.exists():
            continue

        for serie_dir in sorted(series_root.iterdir()):
            if not serie_dir.is_dir():
                continue

            serie_name = serie_dir.name
            cover_file = find_cover(serie_dir)
            serie = library.setdefault(serie_name, {"cover": None, "seasons": {}})
            if serie["cover"] is None and cover_file:
                serie["cover"] = f"Series/{serie_name}/{cover_file}"

            for season_dir in sorted(serie_dir.iterdir()):
                if not season_dir.is_dir():
                    continue

                episodes = serie["seasons"].get(season_dir.name, [])
                seen_paths = {episode["path"] for episode in episodes}

                for video in sorted(season_dir.iterdir()):
                    if video.suffix.lower() not in SUPPORTED_EXTENSIONS:
                        continue

                    episode_number = extract_episode_number(video.name)
                    if episode_number is None:
                        continue

                    logical_path = video.relative_to(series_root.parent).as_posix()
                    if logical_path in seen_paths:
                        continue

                    episodes.append(
                        {
                            "episode": episode_number,
                            "path": logical_path,
                            **({"dashUrl": DASH_URLS[logical_path]}
                               if logical_path in DASH_URLS else {}),
                        }
                    )
                    seen_paths.add(logical_path)

                if episodes:
                    episodes.sort(key=lambda e: (e["episode"], e["path"]))
                    serie["seasons"][season_dir.name] = episodes

    return dict(sorted(library.items()))


@router.get("/movies")
def get_movies():
    movies = {}

    for movies_root in (MOVIES_ROOT, Path(r"E:\Media") / "Movies"):
        if not movies_root.exists():
            continue

        for movie_dir in sorted(movies_root.iterdir()):
            if not movie_dir.is_dir():
                continue

            movie_name = movie_dir.name
            if movie_name in movies:
                continue

            # Buscar cover
            cover_file = find_cover(movie_dir)

            # Buscar archivo de video
            movie_file = None
            for file in movie_dir.iterdir():
                if file.suffix.lower() in SUPPORTED_EXTENSIONS:
                    movie_file = file
                    break

            if movie_file:
                movies[movie_name] = {
                    "cover": f"Movies/{movie_name}/{cover_file}" if cover_file else None,
                    "path": movie_file.relative_to(movies_root.parent).as_posix(),
                }

    return dict(sorted(movies.items()))


def extract_episode_number(filename: str) -> int | None:
    match = re.search(r"[eE](\d{2})", filename)
    return int(match.group(1)) if match else None
