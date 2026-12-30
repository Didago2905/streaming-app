# R.I.T.M.O. · Contrato de consumo del catálogo multimedia V0

Referencia para clientes web, Android, Android TV y otras plataformas. «V0» identifica este documento. La API actual no incluye un prefijo de versión. Base inspeccionada: rama `main`, HEAD `845cc1a7e4631834e8125d244bea612e1c9843e9`. Verificación HTTP de solo lectura el 29 de diciembre de 2026 en `http://127.0.0.1:8000`.

## 1. Contrato actual comprobado

### GET /library

Devuelve `200 application/json` con un objeto cuyas claves son los nombres de las series. El nombre de la serie es el nombre de su carpeta y sirve como título visible. Cada valor tiene esta estructura:

| Campo | Presencia y tipo | Significado |
| --- | --- | --- |
| `cover` | Siempre, cadena o `null` | Ruta lógica de la portada de la serie. |
| `seasons` | Siempre, objeto | Claves con el nombre literal de cada carpeta de temporada. Cada valor es una lista de episodios. Una serie puede tener `seasons: {}`. |
| `seasons[temporada][i].episode` | Siempre, entero | Número extraído de la primera coincidencia de `[eE](\d{2})` en el nombre del archivo. |
| `seasons[temporada][i].path` | Siempre, cadena | Ruta lógica del episodio, de la forma `Series/<serie>/<temporada>/<archivo>`. |
| `seasons[temporada][i].dashUrl` | Opcional, cadena | URL de un manifiesto DASH asignado a esa ruta mediante un mapa fijo. Actualmente se publica para el E01 de Neon Genesis Evangelion. |

Busca dos niveles de carpetas bajo `Series`. Solo incluye extensiones `.mp4` sin distinguir mayúsculas y nombres con número de episodio reconocible. Una carpeta de temporada sin episodios válidos no genera una clave. Las series se emiten ordenadas por nombre y los episodios por el par `(episode, path)`. Las claves JSON de temporadas no deben tratarse como un orden semántico. [Implementación](../backend/app/api/routes/library.py#L55) · [Extracción del número](../backend/app/api/routes/library.py#L144)

### GET /movies

Devuelve `200 application/json` con un objeto cuyas claves son los nombres de las películas, tomados de sus carpetas y utilizables como título visible.

| Campo | Presencia y tipo | Significado |
| --- | --- | --- |
| `cover` | Siempre, cadena o `null` | Ruta lógica de la portada de la película. |
| `path` | Siempre, cadena | Ruta lógica del MP4 elegido, de la forma `Movies/<película>/<archivo>`. |

Busca carpetas directamente bajo `Movies`. Una carpeta se publica si contiene una entrada con sufijo `.mp4` sin distinguir mayúsculas. Si hay varias, se elige la primera de la enumeración del filesystem, sin criterio de preferencia entre versiones. El objeto se emite ordenado por nombre. Actualmente las películas carecen de `dashUrl`.

En ambos catálogos, la portada es el primer archivo cuyo nombre base empieza por `cover` y cuya extensión es JPG, JPEG o PNG, sin distinguir mayúsculas. Un catálogo sin entradas devuelve `{}`. En el servidor consultado, ambos catálogos aceptaron GET y devolvieron `405` a HEAD. [Películas](../backend/app/api/routes/library.py#L109) · [Portadas](../backend/app/api/routes/library.py#L29)

### Raíces, prioridad y disponibilidad

- El arranque habitual de Windows configura `MEDIA_ROOT=D:\Media`. El código toma la raíz primaria de `MEDIA_ROOT`, con la carpeta `media` del repositorio como valor por defecto. La raíz primaria debe existir y ser un directorio para arrancar. En Compose se monta `D:/Media` como `/app/media` y se suministra ese valor a `MEDIA_ROOT`. La raíz secundaria de Windows está escrita como `E:\Media` y el Compose actual carece de un montaje equivalente. El contrato HTTP es el mismo sin que el cliente tenga que conocer esa configuración.
- La raíz secundaria es opcional. Los escaneos omiten los subdirectorios `Series` o `Movies` ausentes. Las series se fusionan por nombre literal, las temporadas por nombre literal y los episodios por `path` exacto. Ante un duplicado exacto prevalece la entrada primaria. Dos archivos distintos con el mismo número de episodio se conservan. La portada primaria tiene prioridad cuando existe una portada elegible; la secundaria puede completar el valor `null`.
- En películas, la primera entrada publicada para un nombre de carpeta gana. Si la primaria aporta un MP4 elegible, se conserva toda su entrada, incluida su portada o `null`. Una carpeta primaria sin MP4 elegible permite publicar la película secundaria con ese nombre.
- Los catálogos se construyen al solicitarse. Una unidad o un archivo puede cambiar entre la consulta y la reproducción. Los escaneos filtran candidatos por sufijo y, en series, por nombre. La presencia en el catálogo no acredita que el archivo sea servible, esté íntegro o sea decodificable. Un error de servidor debe distinguirse de una respuesta válida vacía.

[Arranque Windows](../iniciar_streaming.bat) · [Compose](../docker-compose.yml) · [Raíces del catálogo](../backend/app/api/routes/library.py#L10) · [Arranque y resolución de medios](../backend/app/main.py#L61)

### GET y HEAD /media/{path}

Sirve la ruta relativa solicitada desde la raíz primaria. Solo un `404` de esa búsqueda activa la secundaria. Si ambas fallan con `404`, el cliente recibe `404`. Otros estados de la primaria se propagan. Esto permite pedir el mismo `path` aunque el archivo cambie de unidad. Si ambas contienen ese `path`, la primaria suministra los bytes.

| Petición | Comportamiento comprobado |
| --- | --- |
| GET sin Range | `200` con respuesta de archivo. Se comprobaron cabeceras sin leer el cuerpo completo. |
| HEAD | `200` sin cuerpo para los MP4 y las portadas de los ejemplos. En los MP4 se observaron `Content-Length`, `Content-Type: video/mp4` y `Accept-Ranges: bytes`. |
| GET con `Range: bytes=0-15` | `206`, `Content-Range: bytes 0-15/<tamaño>` y cuerpo de 16 bytes. Sirve para lecturas parciales y permite al reproductor solicitar otros rangos para seek. |
| GET con inicio fuera del archivo o con rango mal formado | Se observaron `416` y `400`, respectivamente. |
| HEAD para archivo inexistente | `404`. |
| Método distinto de GET o HEAD | OPTIONS devolvió `405` con `Allow: GET, HEAD`. |

En el MP4 del caso A, de 2.701.336.275 bytes, `Range: bytes=2701336275-` devuelve `416` porque empieza justo después del último byte. `Range: bytes=2701336270-2701336280` devuelve `206` con los cinco bytes disponibles y `Content-Range: bytes 2701336270-2701336274/2701336275`. La ruta `/media` delega en `StaticFiles` y su `FileResponse` de Starlette. Para un rango como el del ejemplo, `FileResponse` recorta el límite final al último byte si la posición inicial es válida. [Delegación a `StaticFiles`](../backend/app/main.py#L89)

`/media` distribuye también portadas y puede servir otros archivos bajo las raíces. El catálogo solo descubre el formato indicado arriba. El router activo no monta un catálogo `/videos` ni el router `/stream`. `/postings` pertenece al punto de entrada antiguo y devolvió `404` en el servidor consultado. [Ruta activa](../backend/app/main.py#L85) · [Router incluido](../backend/app/main.py#L163) · [Punto de entrada antiguo](../backend/main.py)

## 2. Reglas de consumo para clientes

`127.0.0.1` es la dirección de loopback del dispositivo que realiza la petición. En los ejemplos identifica la máquina donde se verificó Streaming App. Un cliente Android o Android TV debe configurar un origen alcanzable de Streaming App (esquema, host y puerto cuando corresponda) y verificar la conectividad desde ese dispositivo. El origen indica dónde enviar la petición. La identidad lógica sigue siendo el `path` del catálogo. Las rutas actuales de catálogo y distribución permiten acceso sin credenciales. V0 no define autenticación, descubrimiento remoto ni sincronización de progreso.

1. Configurar el origen del servidor y consultar `/library` y `/movies`. Derivar el tipo `episode` o `movie` del catálogo y de la posición de la entrada en su estructura. La API carece de campo `type`. Derivar los títulos de serie y película de sus claves, la temporada de su clave literal y una etiqueta de episodio del número y la temporada. La API carece de título editorial de episodio y de un número de temporada explícito.
2. Usar `path` tal como llega en el JSON como identidad lógica de la película o el episodio y como clave de correlación para el progreso del cliente. Conservar mayúsculas, espacios y caracteres Unicode. El navegador actual usa ese valor en `content-<path>`. La selección del motor, la URL de reproducción y la unidad física quedan fuera de la identidad.
3. Para MP4 o portada, anteponer `/media/` y codificar cada segmento de la ruta una sola vez mediante UTF-8 y percent-encoding. Conservar cada `/` como separador. Por ejemplo, en JavaScript, `"/media/" + path.split("/").map(encodeURIComponent).join("/")`. Esto protege espacios, Unicode y caracteres reservados como `#`, `?` y `%`. Resolver la URL resultante contra el origen configurado. Con `cover: null`, usar el estado de portada ausente del cliente.
4. Para DASH, tratar `dashUrl` como URL suministrada por el catálogo. Actualmente es una ruta HTTP relativa a la raíz del origen. Resolverla contra ese origen, sin anteponer `/media/`. El motor DASH debe resolver los recursos relativos al manifiesto según el MPD. Identificar el manifiesto por el campo `dashUrl`, pues en el servidor probado se sirvió como `text/plain; charset=utf-8`. El frontend explícitamente indica `application/dash+xml` a Shaka, intenta DASH cuando se anuncia y conserva MP4 como fallback de carga. Un cliente sin soporte DASH puede usar directamente el MP4.
5. Separar capacidad del motor, disponibilidad observada y procedencia. Si una fuente falla, conservar el mismo `path` de identidad y evaluar la alternativa anunciada. Un `404`, un error de red o la ausencia temporal en el catálogo no justifican por sí solos borrar el progreso. No deducir que una fuente es el original por ser MP4, por su nombre o por su prioridad física. Preferir el original cuando exista y haya evidencia de procedencia. V0 carece de una señal para tomar esa decisión automáticamente.
6. Consumir la API HTTP y sus URLs sin acceder al filesystem ni depender de ATLAS o Native Player Lab. El manifiesto existente se sirve por una ruta de Streaming App bajo `/laboratorio-media/`. Esa ruta forma parte de la alternativa puntual anunciada y no requiere integrar la interfaz del Laboratorio.

[Carga de catálogos web](../frontend/static/app.js#L572) · [Identidad local](../frontend/static/app.js#L25) · [Carga DASH y fallback](../frontend/static/app.js#L298) · [Selección de episodio](../frontend/static/app.js#L1089)

## 3. Ejemplos reales verificados

### A. Película MP4

Fragmento real de `GET /movies`. Se omitieron las demás películas y se conservó completa la entrada seleccionada.

```json
{
  "El increíble castillo vagabundo": {
    "cover": "Movies/El increíble castillo vagabundo/cover-eicv.jpg",
    "path": "Movies/El increíble castillo vagabundo/El increíble castillo vagabundo.mp4"
  }
}
```

El tipo se deriva de `/movies`, el título de la clave del objeto y la identidad del `path`. La URL de reproducción en el origen verificado es:

```text
http://127.0.0.1:8000/media/Movies/El%20incre%C3%ADble%20castillo%20vagabundo/El%20incre%C3%ADble%20castillo%20vagabundo.mp4
```

HEAD y GET sin rango dieron `200`. GET con `Range: bytes=0-15` dio `206`, con `Content-Range: bytes 0-15/2701336275` y 16 bytes. HEAD de la portada dio `200 image/jpeg`. El cliente no necesita conocer en qué unidad está el archivo.

### B. Neon Genesis Evangelion, episodio E01

Fragmento real de `GET /library`. Se omitieron las demás series y los otros 25 episodios de `Season 01`. Se conservaron todos los campos del episodio y la portada de la serie.

```json
{
  "Neon Genesis Evangelion": {
    "cover": "Series/Neon Genesis Evangelion/cover-eva.jpeg",
    "seasons": {
      "Season 01": [
        {
          "episode": 1,
          "path": "Series/Neon Genesis Evangelion/Season 01/Neo.Genesis.Evangelion.S01E01.mp4",
          "dashUrl": "/laboratorio-media/eva-e01-dash-b1/manifest.mpd"
        }
      ]
    }
  }
}
```

| Fuente | URL en el origen comprobado | Evidencia |
| --- | --- | --- |
| MP4 | `http://127.0.0.1:8000/media/Series/Neon%20Genesis%20Evangelion/Season%2001/Neo.Genesis.Evangelion.S01E01.mp4` | HEAD `200`; GET con rango `206`, `Content-Range: bytes 0-15/400307897`, 16 bytes. |
| DASH | `http://127.0.0.1:8000/laboratorio-media/eva-e01-dash-b1/manifest.mpd` | GET `200`; XML MPD estático. HEAD `200` para los cuatro segmentos de inicialización de audio y vídeo y el primer segmento de vídeo. |

HEAD de la portada dio `200 image/jpeg`. Para ambas fuentes, la identidad es exactamente `Series/Neon Genesis Evangelion/Season 01/Neo.Genesis.Evangelion.S01E01.mp4`. Se verificó en el contrato publicado y en el flujo web: `currentVideoId` recibe `video.id`, que procede de `ep.path`, y el cargador recibe por separado las dos fuentes. Las consultas HTTP comprobaron acceso, sin realizar una sesión de reproducción ni verificar todos los segmentos. [Mapeo de fuentes](../backend/app/api/routes/library.py#L20) · [Carga de episodio](../frontend/static/app.js#L1089) · [Montaje DASH](../backend/app/main.py#L104)

## 4. Limitaciones conocidas

- Cambiar el nombre de la carpeta, temporada o archivo cambia el identificador lógico. Moverlo entre raíces manteniendo la misma ruta conserva el identificador. Reemplazar los bytes bajo esa misma ruta también lo conserva, por lo que identidad lógica y equivalencia de archivos son conceptos distintos.
- Solo se descubren MP4. La extensión no describe los códecs, pistas disponibles, subtítulos o compatibilidad del motor. El mapa DASH es estático y no valida el manifiesto ni sus segmentos al emitir el catálogo. Tampoco informa de otras presentaciones experimentales no anunciadas.
- No hay duración, sinopsis, año, idioma, códecs, pistas, checksum, procedencia u originalidad en el JSON aprobado por el código actual. La portada puede faltar. Un nombre o número repetido no es una identidad fiable.
- Las pruebas de red se hicieron sobre el servidor local existente. La prioridad de raíces y la semántica de deduplicación se comprobaron por inspección. No se desconectaron unidades ni se modificó el catálogo para inducir colisiones.

## 5. Propuestas futuras no implementadas

Queda por decidir cómo ampliar el catálogo a formatos distintos de MP4, describir metadatos y procedencia verificable, y anunciar la disponibilidad y compatibilidad de alternativas. Cualquier ampliación debe conservar la interpretación y las URLs que usa la web actual. Este contrato mantiene `path` como identidad y no asigna nuevos identificadores.

El documento vive en `README/` junto al README existente, la ubicación de documentación Markdown versionada del repositorio.
