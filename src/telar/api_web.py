"""La página de telar en el navegador, servida por `telar serve --web` (antes, el panel en Node).

Es una app aparte de la API del socket (telar.api), que monta adentro bajo `/api`, y escucha en la IP de
Tailscale. Como el panel: se entra con la llave de `~/.config/telar/panel.llave` (`?k=…` la primera vez;
después queda en una cookie HttpOnly, la misma del panel, así que entrar a uno entra a los dos), y lo que
escribe (POST, PUT, PATCH, DELETE) tiene que venir de una página de aquí: un sitio ajeno no puede fingir el
`Origin`. Sin `Origin` (curl, la CLI) manda la llave.

    GET  /                  la página (se arma pantalla por pantalla: docs/arquitectura.md)
    GET  /compartir         la misma página, abierta en «compartir» (lo que el teléfono le comparte a la app)
    GET  /ver?ruta=<ruta>   la misma página con solo el visor de ese archivo, a todo el ancho (`telar abrir`): un .html
                            dibujado o un .md, con sus comentarios; «máquina:ruta» para uno de otra máquina
    GET  /pestana/<nombre>/ la misma página con solo esa pestaña del dashboard: una app aparte para instalar en el
                            teléfono, con su manifiesto y su ícono (`…/manifest.webmanifest`, `…/icono.png`, sin llave:
                            el del módulo de la pestaña, o el de telar)
    GET  /componentes       el catálogo de componentes de la página: cada uno en sus estados, con cada tema al lado
                            (la vista de desarrollo; con la llave, como la página)
    GET  /maquinas          la página madre: tus máquinas, para elegir en cuál abrir la página
    GET  /maquinas.json     esta máquina y las del bus que sirven su página, cada una con su enlace para entrar
    GET  /alojamiento.json  los servidores tipo mainframe del bus y cómo va mi pedido de un lugar (y, si administro,
                            los de todos); POST /alojamiento/<pedir|aprobar|rechazar|quitar> los pide o decide
                            (telar.alojamiento: el secreto del bus lo pone esta máquina, nunca la página)
    GET  /entrar?…          entrar con un boleto de otra máquina (sin la llave de esta): ver `boleto`
    GET  /manifest.webmanifest, /sw.js, /icono-….png   lo que deja instalarla como app (sin llave: web/app)
    POST /unirse            sin llave: una persona nueva pide entrar al bus (telar.unirse). Solo en la máquina
                            del bus, solo desde la red de Tailscale, con quién es según Tailscale y con tope
                            por hora; no da acceso: queda pendiente hasta `telar bus aprobar`
    GET  /unirse/<id>       en qué va ese pedido, solo para la máquina que lo hizo
    GET  /estatico/…        sus archivos (src/telar/web; xterm.js en estatico/xterm)
    GET  /pagina.json       la firma de la página que sirve este proceso (`firma_pagina`): una página abierta la compara
                            con la que trae escrita y, si es otra, se pone al día (pagina/src/web/recarga.ts)
    WS   /pty?hilo=…        la terminal de un hilo de esta máquina (telar.terminal), con la llave y desde aquí;
                            &maquina=… la de un hilo de otra máquina: se reenvía al /pty de su página (la
                            dirección viene en su foto del bus), presentándose con el token del bus. Ese
                            token también abre el /pty de aquí: es lo que comparten las máquinas de una persona
    GET  /dev/cambios       solo con `--dev`: avisa (server-sent events) cuando cambian los archivos de la página
    *    /api/…             la API de esta máquina (la misma de `telar serve`), detrás de la llave
"""

from __future__ import annotations

import contextlib
import json
import os
import re
import secrets
from pathlib import Path
from urllib.parse import quote, urlsplit

from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

#: la cookie de la llave: el mismo nombre que usaba el panel en Node, para que una app ya instalada siga entrando
COOKIE = "telar_panel"
CARPETA = Path(__file__).parent / "web"
#: lo que deja instalar la página como app (y recibir lo que comparte el teléfono): el manifiesto, los
#: íconos y un service worker. Se sirven sin llave: no dicen nada de nadie, y el navegador los pide sin
#: la cookie
APP = {
    "/manifest.webmanifest": "application/manifest+json", "/sw.js": "text/javascript",
    "/apple-touch-icon.png": "image/png", "/icono-192.png": "image/png", "/icono-512.png": "image/png",
    "/icono-maskable-192.png": "image/png", "/icono-maskable-512.png": "image/png",
}
LIBRES = (*APP, "/entrar")
#: lo de una pestaña instalada como app que el navegador pide sin la cookie: su manifiesto y su ícono
PESTANA_LIBRE = re.compile(r"/pestana/[^/]+/(manifest\.webmanifest|icono\.png)")

#: cuánto vale un boleto para entrar a otra máquina (ver `boleto`)
BOLETO_SEGUNDOS = 60


def _firma(token: str, de: str, para: str, expira: int) -> str:
    import hashlib
    import hmac

    return hmac.new(token.encode(), f"entrar|{de}|{para}|{expira}".encode(), hashlib.sha256).hexdigest()


def boleto(token: str, de: str, para: str, web: str, ahora: float | None = None) -> str:
    """La dirección para entrar a la página de otra máquina sin su llave: cada máquina tiene la suya, pero las
    de una persona comparten su secreto del bus (su clave, telar.cuentas): otra persona no puede firmarlo. El boleto lo firma esta máquina con ese token, nombra a quién va y vence en
    BOLETO_SEGUNDOS; la otra lo comprueba (`/entrar`), lo acepta una sola vez y le da su cookie."""
    import time
    from urllib.parse import urlencode

    expira = int((ahora if ahora is not None else time.time()) + BOLETO_SEGUNDOS)
    return f"{web}/entrar?{urlencode({'de': de, 'e': expira, 'f': _firma(token, de, para, expira)})}"


def ruta_llave() -> Path:
    base = os.environ.get("XDG_CONFIG_HOME")
    return (Path(base) if base else Path.home() / ".config") / "telar" / "panel.llave"


def llave() -> str:
    """La llave del panel; si no hay, se crea (solo su dueño la lee)."""
    p = ruta_llave()
    try:
        texto = p.read_text(encoding="utf-8").strip()
        if texto:
            return texto
    except OSError:
        pass
    p.parent.mkdir(parents=True, exist_ok=True)
    nueva = secrets.token_urlsafe(24)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(nueva + "\n")
    return nueva


def _lado_png(ruta: Path) -> int:
    """El lado de un PNG cuadrado (su cabecera IHDR), o 0 si no lo es: el manifiesto dice el tamaño de cada ícono."""
    try:
        with ruta.open("rb") as f:
            cabeza = f.read(24)
    except OSError:
        return 0
    if cabeza[:8] != b"\x89PNG\r\n\x1a\n" or cabeza[12:16] != b"IHDR":
        return 0
    ancho, alto = int.from_bytes(cabeza[16:20], "big"), int.from_bytes(cabeza[20:24], "big")
    return ancho if ancho == alto else 0


def _mismo_origen(request: Request) -> bool:
    origen = request.headers.get("origin")
    if not origen:
        return True  # curl, la CLI: manda la llave
    return urlsplit(origen).netloc == request.headers.get("host", "")


def _cache(ruta: str) -> str:
    """Qué puede guardar el navegador. Entre el laptop y el servidor hay ~220 ms de ida y vuelta y poco ancho:
    xterm.js (medio mega) se bajaba de nuevo en cada hilo que se abría. Lo copiado de afuera (xterm) no
    cambia entre versiones de telar: se guarda. Lo demás de la página se guarda pero se revalida (un 304
    si no cambió); los datos, nunca."""
    if ruta.startswith("/estatico/xterm/"):
        return "public, max-age=604800"
    if ruta.startswith("/estatico/"):
        return "no-cache"
    return "no-store"


#: lo que, al cambiar, recarga la página en modo desarrollo (lo rehace `npm run navegador:watch`)
VIGILADOS = ("app.js", "marco.css", "indice.html", "componentes.js", "componentes.html", "lienzo-componentes.js",
             "lienzo-componentes.css", "editor.js", "comentar-html.js")

#: lo que carga la página (indice.html y lo que pide): si cambia, una página que ya estaba abierta es de antes
PAGINA = ("indice.html", "app.js", "marco.css")


def firma_pagina(carpeta: Path = CARPETA) -> str:
    """Una firma de la página: el contenido de `PAGINA`, resumido. Desplegar es traer el código y reiniciar el servicio, y la
    versión de telar no cambia entre commits: esto sí. Por el contenido y no por la hora del archivo, que un checkout
    cambia aunque el archivo quede igual."""
    import hashlib

    h = hashlib.sha256()
    for nombre in PAGINA:
        ruta = carpeta / nombre
        h.update(nombre.encode() + b"\0" + (ruta.read_bytes() if ruta.is_file() else b"") + b"\0")
    return h.hexdigest()[:16]


#: `telar serve` se está apagando (lo pone telar.ordenes.serve): los avisos a la página terminan, para que el servidor no
#: tenga que cortarlos a la fuerza (sin esto, esperaba para siempre a que la página los cerrara)
APAGANDO = False


async def _cambios():
    """Un evento cada vez que cambia un archivo de la página; un latido cada 15 s para que nadie corte."""
    import asyncio

    def firma():
        return tuple((CARPETA / n).stat().st_mtime_ns if (CARPETA / n).exists() else 0 for n in VIGILADOS)

    antes, quieto = firma(), 0.0
    yield ": hola\n\n"
    while not APAGANDO:
        await asyncio.sleep(0.3)
        quieto += 0.3
        ahora = firma()
        if ahora != antes:
            antes, quieto = ahora, 0.0
            yield "data: cambio\n\n"
        elif quieto >= 15:
            quieto = 0.0
            yield ": latido\n\n"


async def _avisos(config):
    """El número nuevo de cada colección que cambia (telar.cambios), apenas cambia: `tareas:812:9f2c41ab`, y
    `tareas@puerto:40:…` lo que numeró otra máquina. La página sabe hasta dónde leyó de cada una, y pide lo que le falta con
    `GET /cambios?desde=`. Al conectarse van los de todas: lo que cambió mientras no había conexión (telar se reinició, el
    laptop durmió) no se pierde. Se mira cada medio segundo, que es leer la hora de un archivo por colección. Cada 15 s sin
    nada, "": un latido. Mientras dure, telar.vigilancia numera también lo que nadie escribe (una ventana de tmux que se
    cierra sola)."""
    import asyncio

    from telar import cambios, vigilancia

    antes: dict = {}
    quieto = 0.0
    with vigilancia.mirando():
        while not APAGANDO:
            ahora = cambios.numeros(config)
            for coleccion, marca in ahora.items():
                if marca != antes.get(coleccion):
                    quieto = 0.0
                    yield f"{coleccion}:{marca}"
            antes = ahora
            if quieto >= 15:
                quieto = 0.0
                yield ""
            await asyncio.sleep(0.5)
            quieto += 0.5


async def _eventos(config):
    """Los avisos por `GET /eventos` (SSE). Cada uno ocupa una de las seis conexiones HTTP/1.1 del navegador: la página
    usa el WebSocket (`_eventos_ws`), y esto queda para una que se abrió con un telar de antes, hasta que se recargue."""
    from contextlib import aclosing

    yield "retry: 3000\n\n"
    async with aclosing(_avisos(config)) as avisos:
        async for aviso in avisos:
            yield f"data: {aviso}\n\n" if aviso else ": latido\n\n"


async def _eventos_ws(ws: WebSocket, config) -> None:
    """Los avisos por el WebSocket `/eventos` (ya aceptado), uno por mensaje, hasta que la página se vaya o telar se
    apague. Un WebSocket no cuenta entre las seis conexiones HTTP/1.1 que un navegador abre a la misma dirección: con
    seis pestañas oyendo por SSE, ningún otro pedido salía (21-dic-2026)."""
    from contextlib import aclosing

    import anyio
    from starlette.websockets import WebSocketDisconnect

    async with anyio.create_task_group() as juntas:
        async def mandar() -> None:
            # que la página se vaya mientras se le manda no es una falla
            with contextlib.suppress(WebSocketDisconnect, RuntimeError):
                async with aclosing(_avisos(config)) as avisos:
                    async for aviso in avisos:
                        if aviso:  # el latido no hace falta: uvicorn le pregunta a la conexión si sigue viva
                            await ws.send_text(aviso)
                await ws.close(code=1012)  # telar se reinicia: la página vuelve sola
            juntas.cancel_scope.cancel()

        juntas.start_soon(mandar)
        while (await ws.receive())["type"] != "websocket.disconnect":
            pass
        juntas.cancel_scope.cancel()


def _token_del_bus(config) -> str:
    """El secreto que comparten las máquinas de una persona (`[bus] token`); "" sin bus."""
    if config is None:
        return ""
    try:
        from telar import bus as mod_bus

        return mod_bus._token(config) if mod_bus.hay_bus(config) else ""
    except Exception:  # noqa: BLE001 - sin token, solo entra el navegador
        return ""


async def _anotar_visto(config, hilo: str) -> None:
    """Que el hilo está a la vista en la página (estado.anotar_visto); si no se puede, la terminal sigue igual."""
    if config is None or not hilo:
        return
    import asyncio

    from telar import estado as mod_estado

    def anotar() -> None:
        est = mod_estado.abrir(config)
        est.anotar_visto(hilo)

    try:
        await asyncio.to_thread(anotar)
    except Exception:  # noqa: BLE001 - anotar lo visto nunca corta una terminal
        pass

def crear(api_app, clave: str | None = None, dev: bool = False, config=None, puerta: bool = False) -> FastAPI:
    """La página. `config` (la de `telar serve`) da el token del bus y las fotos de las otras máquinas: sin
    ella, las terminales son solo de esta. `puerta`: la que se sirve detrás de la puerta del servidor
    (telar.puerta, `telar serve --web-socket`), que ya sabe quién es: no se pide la llave, porque a su socket solo
    llegan la puerta y la persona misma (lo cuida su carpeta). Lo demás (el origen al escribir) se mira igual."""
    clave = clave or llave()
    token = _token_del_bus(config)
    # la de cuando arrancó: un despliegue trae el código y reinicia, y una página está al día si es la que este proceso
    # empezó sirviendo. Entre el pull y el reinicio los archivos ya cambiaron, pero el Python que contesta es el de
    # antes: avisar entonces llevaría a una página nueva contra una API vieja. Lo que cambia sin reiniciar (`--dev`,
    # npm run navegador:watch) lo recarga /dev/cambios
    firma = firma_pagina()
    def nombre_aqui() -> str:
        """El nombre de esta máquina (en el bus, o su hostname); "" sin configuración."""
        if config is None:
            return ""
        try:
            from telar import bus as mod_bus

            return mod_bus.maquina(config)
        except Exception:  # noqa: BLE001 - sin nombre, no hay boletos
            return ""

    usados: dict[str, int] = {}  # los boletos ya usados, hasta que vencen: cada uno sirve una vez
    app = FastAPI(title="telar web", docs_url=None, redoc_url=None, openapi_url=None)
    # comprimido: el JS de la página y de xterm baja a un cuarto, y el JSON de la API también
    from starlette.middleware.gzip import GZipMiddleware

    app.add_middleware(GZipMiddleware, minimum_size=1024)

    @app.middleware("http")
    async def con_llave(request: Request, siguiente):
        ruta = request.url.path
        if ruta in LIBRES or ruta == "/unirse" or ruta.startswith("/unirse/") or ruta.startswith("/api/terminal/fondo/") \
                or ruta.startswith("/api/archivos/carpeta/") or PESTANA_LIBRE.fullmatch(ruta):
            # (el fondo de la terminal que es un módulo: sus archivos, pedidos desde un iframe aislado, sin cookie; y
            # lo que carga un .html dibujado, que lo autoriza el boleto de su dirección: telar.api, `/archivos/carpeta`)
            # la puerta para pedir entrar al bus (telar.unirse) no lleva llave: se cuida sola
            return await siguiente(request)
        dada = request.query_params.get("k", "")
        if not puerta and dada and secrets.compare_digest(dada, clave):
            # la llave en la dirección se cambia por una cookie, y la dirección queda limpia: sin la llave, con lo
            # demás que traía (`?abrir=hilo:…`)
            from urllib.parse import urlencode

            resto = urlencode([(k, v) for k, v in request.query_params.multi_items() if k != "k"])
            r = RedirectResponse(ruta + (f"?{resto}" if resto else ""), status_code=302)
            r.set_cookie(COOKIE, clave, httponly=True, samesite="lax", max_age=31536000, path="/")
            return r
        if not puerta and not secrets.compare_digest(request.cookies.get(COOKIE, ""), clave):
            return PlainTextResponse(
                "telar: falta la llave. Ábrela una vez con ?k=<llave> al final de la dirección: es la de "
                "~/.config/telar/panel.llave en esta máquina (la misma del panel). Después queda en una cookie.",
                status_code=403)
        if request.method not in ("GET", "HEAD", "OPTIONS") and not _mismo_origen(request):
            return JSONResponse({"detail": "desde otra página, no"}, status_code=403)
        r = await siguiente(request)
        r.headers.setdefault("Cache-Control", _cache(ruta))
        r.headers.setdefault("X-Content-Type-Options", "nosniff")
        return r

    @app.get("/entrar")
    def entrar(de: str = "", e: int = 0, f: str = ""):
        import hmac
        import time

        ahora, aqui = int(time.time()), nombre_aqui()
        for k in [k for k, v in usados.items() if v < ahora]:
            del usados[k]
        valido = (bool(token) and bool(aqui) and ahora <= e <= ahora + BOLETO_SEGUNDOS + 5 and f not in usados
                  and hmac.compare_digest(f, _firma(token, de, aqui, e)))
        if not valido:
            return PlainTextResponse("telar: ese enlace para entrar no vale (venció, ya se usó, o no es de una de tus "
                                     "máquinas). Vuelve a «máquinas» y elige de nuevo.", status_code=403)
        usados[f] = e
        r = RedirectResponse("/", status_code=302)
        r.set_cookie(COOKIE, clave, httponly=True, samesite="lax", max_age=31536000, path="/")
        return r

    tope_unirse = None

    def ip_de(request) -> str:
        """Quién pide: la dirección de la conexión o, detrás de la puerta del servidor (que solo llega por su socket),
        la que puso `tailscale serve` (telar.puerta.cliente)."""
        if puerta:
            from telar import puerta as mod_puerta

            return mod_puerta.cliente({k.lower(): v for k, v in request.headers.items()})
        return request.client.host if request.client else ""

    @app.get("/unirse/servidor")
    def unirse_servidor(request: Request):
        """Quién es este servidor, para quien lo agrega a mano en «máquinas» antes de pedir entrar (telar.servidores):
        su nombre, su bus, quién lo administra y si aloja a otras personas. Sin llave, solo desde la red de Tailscale,
        y solo en la máquina del bus."""
        from telar import unirse

        if not unirse.administra_aqui() or not unirse.de_tailscale(ip_de(request)):
            return JSONResponse({"detail": "no"}, status_code=404)
        return JSONResponse(unirse.ficha_del_servidor(config))

    @app.post("/unirse")
    async def unirse_pedir(request: Request):
        """Un pedido de entrada al bus (telar.unirse): sin llave, pero solo desde la red de Tailscale, con quién
        es según Tailscale y con tope por hora. No da acceso: queda pendiente hasta que se aprueba."""
        import asyncio

        from telar import unirse

        nonlocal tope_unirse
        ip = ip_de(request)
        if not unirse.administra_aqui():
            return JSONResponse({"detail": "esta máquina no tiene las cuentas del bus"}, status_code=404)
        if not unirse.de_tailscale(ip):
            return JSONResponse({"detail": "solo desde la red de Tailscale"}, status_code=403)
        if await asyncio.to_thread(unirse.de_esta_maquina, ip):
            return JSONResponse({"detail": "por aquí el pedido llega desde el servidor mismo, y no se sabe de quién es: pide "
                                           "entrar desde tu máquina, por su dirección con puerto (http://<servidor>:8780)"},
                                status_code=403)
        tope_unirse = tope_unirse or unirse.Tope()
        if not tope_unirse.pasa(ip):
            return JSONResponse({"detail": "demasiados pedidos desde esta máquina: prueba en una hora"}, status_code=429)
        cuerpo = await request.body()
        if len(cuerpo) > 4096:
            return JSONResponse({"detail": "el pedido es demasiado largo"}, status_code=413)
        try:
            datos = json.loads(cuerpo or b"{}")
            if not isinstance(datos, dict):
                raise ValueError("no es un objeto")
            quien = await asyncio.to_thread(unirse.quien_es, ip)
            r = await asyncio.to_thread(unirse.recibir, datos, ip, quien)
        except ValueError:
            return JSONResponse({"detail": "el pedido no es JSON"}, status_code=422)
        except unirse.YaTieneCuenta as e:
            return JSONResponse({"detail": str(e)}, status_code=409)
        except Exception as e:  # noqa: BLE001 - ErrorDeUnirse y ErrorDeCuentas: lo que falta, para quien pide
            return JSONResponse({"detail": str(e)}, status_code=422)
        if config is not None:
            # que quien administra se entere: un aviso en la pantalla de sus otras máquinas (si no llega, el pedido
            # igual queda en `telar bus pedidos`)
            texto = (f"{datos.get('persona')} pide entrar al bus ({quien['cuenta']}, desde {quien['maquina']}): "
                     f"⚙ personas en la página, o telar bus aprobar {r['id']}")

            def avisar() -> None:
                from telar import entrega

                try:
                    entrega.aviso(config, texto, titulo="telar: alguien pide entrar")
                except Exception:  # noqa: BLE001
                    pass

            asyncio.get_running_loop().run_in_executor(None, avisar)
        return JSONResponse(r)

    @app.get("/unirse/{pid}")
    def unirse_estado(pid: str, request: Request):
        """En qué va un pedido de entrada, solo para la máquina que lo hizo."""
        from telar import unirse

        ip = ip_de(request)
        if not unirse.administra_aqui() or not unirse.de_tailscale(ip):
            return JSONResponse({"detail": "no"}, status_code=404)
        try:
            return JSONResponse(unirse.estado(pid, ip))
        except unirse.ErrorDeUnirse as e:
            return JSONResponse({"detail": str(e)}, status_code=404)

    @app.get("/maquinas")
    def maquinas():
        return FileResponse(CARPETA / "maquinas.html", media_type="text/html; charset=utf-8")

    @app.get("/maquinas.json")
    def maquinas_json():
        """Esta máquina y las otras de la persona que sirven su página (su foto del bus trae la dirección), con
        un boleto nuevo para entrar a cada una. Las fotos viejas salen como fuera de línea, sin enlace."""
        aqui = nombre_aqui()
        lista = [{"nombre": aqui or "esta", "aqui": True, "en_linea": True, "edad": 0, "url": "/"}]
        if config is not None:
            from telar import espejo

            for x in espejo.leer_todos(config):
                if x.get("nombre") == aqui or x.get("error"):
                    continue
                web = x.get("web") or ""
                lista.append({
                    "nombre": x["nombre"], "aqui": False, "en_linea": x["en_linea"], "edad": x["edad"],
                    "hilos": sum(1 for h in x.get("hilos", []) if h.get("vivo")), "version": x.get("telar", ""),
                    "url": boleto(token, aqui, x["nombre"], web) if web and token and x["en_linea"] else "",
                })
        return {"aqui": aqui, "maquinas": lista}

    @app.get("/alojamiento.json")
    async def alojamiento_json():
        """Los servidores mainframe que el bus ofrece (el servicio `alojar.<dueño>`) y mi lugar en cada uno. Si nadie
        atiende, o no hay bus, la lista va vacía: no es un error."""
        import asyncio

        from telar import alojamiento

        if config is None or not getattr(config.bus, "url", ""):
            return {"servidores": []}
        try:
            r = await asyncio.to_thread(alojamiento.pedir, config, {"accion": "estado"})
        except alojamiento.ErrorDeAlojamiento as e:
            if e.codigo in (403, 404, 502):
                return {"servidores": [], "nota": str(e)}
            return JSONResponse({"detail": str(e)}, status_code=e.codigo)
        return {"servidores": [{"nombre": r.get("servidor") or r.get("dueno", ""), "dueno": r.get("dueno", ""), "quien": r.get("quien", ""),
                                "administra": bool(r.get("administra")), "alojamientos": r.get("alojamientos", [])}]}

    @app.get("/servidores.json")
    async def servidores_json():
        """Los servidores agregados a mano (telar.servidores), con en qué va el pedido para entrar a cada uno, y el
        nombre que se le propone a quien pide (el suyo en el bus, o el de su usuario)."""
        import asyncio

        from telar import servidores, unirse

        lista = await asyncio.to_thread(servidores.lista, config)
        persona = str(getattr(getattr(config, "bus", None), "persona", "") or "") if config is not None else ""
        return {"servidores": lista, "persona": persona or unirse.persona_por_defecto()}

    @app.post("/servidores/{accion}")
    async def servidores_accion(accion: str, request: Request):
        """Agregar un servidor por su dirección (se le pregunta quién es), pedir entrar a su bus u olvidarlo."""
        import asyncio

        from telar import servidores

        if config is None or accion not in ("agregar", "entrar", "quitar"):
            return JSONResponse({"detail": "no"}, status_code=404)
        cuerpo = await request.body()
        if len(cuerpo) > 4096:
            return JSONResponse({"detail": "el pedido es demasiado largo"}, status_code=413)
        try:
            datos = json.loads(cuerpo or b"{}")
            if not isinstance(datos, dict):
                raise ValueError("no es un objeto")
            if accion == "agregar":
                s = await asyncio.to_thread(servidores.agregar, config, str(datos.get("direccion") or ""))
                return {"hecho": f"{s['nombre']}: un servidor de telar, de {s['administra'] or '?'}", "servidor": s}
            if accion == "quitar":
                servidores.quitar(str(datos.get("url") or ""))
                return {"hecho": "olvidado (en el servidor no cambia nada)"}
            s = await asyncio.to_thread(servidores.entrar, config, str(datos.get("url") or ""), str(datos.get("persona") or ""))
            return {"hecho": f"pidiendo entrar a {s.get('nombre')}: tu telar se reinicia un momento", "servidor": s}
        except ValueError as e:
            return JSONResponse({"detail": str(e)}, status_code=422)
        except servidores.ErrorDeServidores as e:
            return JSONResponse({"detail": str(e)}, status_code=e.codigo)

    @app.post("/alojamiento/{accion}")
    async def alojamiento_accion(accion: str, request: Request):
        import asyncio

        from telar import alojamiento

        if config is None or accion not in ("pedir", "aprobar", "rechazar", "quitar"):
            return JSONResponse({"detail": "no"}, status_code=404)
        cuerpo = await request.body()
        if len(cuerpo) > 4096:
            return JSONResponse({"detail": "el pedido es demasiado largo"}, status_code=413)
        try:
            datos = json.loads(cuerpo or b"{}")
            if not isinstance(datos, dict):
                raise ValueError("no es un objeto")
            pedido = {"accion": accion, "persona": str(datos.get("persona") or "")}
            if accion == "pedir":
                # el secreto sale de esta máquina, no de la página
                pedido.update(await asyncio.to_thread(alojamiento.datos_de_pedir, config, str(datos.get("llave") or "")))
            r = await asyncio.to_thread(alojamiento.pedir, config, pedido)
        except ValueError as e:
            return JSONResponse({"detail": str(e)}, status_code=422)
        except alojamiento.ErrorDeAlojamiento as e:
            return JSONResponse({"detail": str(e)}, status_code=e.codigo)
        return r

    def indice(base: str = "") -> HTMLResponse:
        """indice.html con la firma de la página escrita (`<meta name="telar-pagina">`, la lee web/recarga.ts) y, con
        --dev, `<meta name="telar-dev">`; con `base`, la de una pestaña sola: su manifiesto y su ícono."""
        html = (CARPETA / "indice.html").read_text(encoding="utf-8")
        html = html.replace('<meta name="telar-pagina" content="">', f'<meta name="telar-pagina" content="{firma}">', 1)
        # con --dev, la página escucha /dev/cambios para recargarse sola; sin él no lo pide (sería un 404 en cada carga)
        if dev:
            html = html.replace('<meta name="telar-dev" content="">', '<meta name="telar-dev" content="si">', 1)
        if base:
            html = html.replace('href="/manifest.webmanifest"', f'href="{base}manifest.webmanifest"', 1)
            html = html.replace('href="/apple-touch-icon.png"', f'href="{base}icono.png"', 1)
        return HTMLResponse(html)

    @app.get("/")
    @app.get("/compartir")
    @app.get("/ver")
    def pagina():
        # /ver?ruta=<ruta>: la misma página, con solo el visor de ese archivo (a todo el ancho, en su propia pestaña del
        # navegador: lo que abre `telar abrir`); app.js mira la dirección
        # /compartir es la misma página: app.js mira la dirección y abre «compartir» con lo que llegó
        return indice()

    @app.get("/pagina.json")
    def pagina_json():
        return {"firma": firma}

    @app.get("/componentes")
    def componentes():
        # el catálogo de componentes (pagina/src/componentes/catalogo.ts): cada uno en sus estados, con cada tema al lado
        return FileResponse(CARPETA / "componentes.html", media_type="text/html; charset=utf-8")

    # una pestaña del dashboard como app aparte: la misma página, que al ver la dirección se queda en esa pestaña (sin
    # la cabecera ni la lista de hilos), con un manifiesto propio. En el teléfono se instala junto a telar, con el
    # nombre de la pestaña y el ícono de su módulo. La dirección vale con el nombre del módulo o con el de su pestaña, y la
    # app se llama como la pestaña se ve. Un nombre que también es el de una de fábrica (/pestana/decisiones/) es la de
    # fábrica; la del módulo, por el nombre del módulo
    def _de_modulo(nombre: str):
        """(el módulo, su pestaña) de ese nombre; (None, None) si no es de un módulo."""
        from telar import modos as mod_modos

        if nombre in {*mod_modos.NOMBRES_FIJAS, *mod_modos.NOMBRES_FIJAS.values()}:
            return None, None
        return next(((m, x.cosa) for m in getattr(config, "modulos", ()) or () for x in m.vistas
                     if x.vista.aparece == "pestana" and x.cosa is not None and nombre in (x.cosa.clave, x.cosa.nombre)),
                    (None, None))

    def _icono_de(nombre: str) -> Path | None:
        m, _ = _de_modulo(nombre)
        return Path(m.icono) if m and m.icono and Path(m.icono).is_file() else None

    @app.get("/pestana/{nombre}")
    def pestana_sin_barra(nombre: str):
        return RedirectResponse(f"/pestana/{quote(nombre)}/", status_code=302)

    @app.get("/pestana/{nombre}/")
    def pagina_de_pestana(nombre: str):
        return indice(f"/pestana/{quote(nombre)}/")

    @app.get("/pestana/{nombre}/manifest.webmanifest")
    def manifiesto_de_pestana(nombre: str):
        base = f"/pestana/{quote(nombre)}/"
        propio = _icono_de(nombre)
        lado = _lado_png(propio) if propio else 0
        _, pestana = _de_modulo(nombre)
        visible = pestana.nombre if pestana is not None else nombre
        iconos = ([{"src": f"{base}icono.png", "sizes": f"{lado}x{lado}", "type": "image/png", "purpose": "any"},
                   {"src": f"{base}icono.png", "sizes": f"{lado}x{lado}", "type": "image/png", "purpose": "maskable"}]
                  if lado else json.loads((CARPETA / "app" / "manifest.webmanifest").read_text(encoding="utf-8"))["icons"])
        return JSONResponse({
            "id": base, "name": visible, "short_name": visible, "start_url": base, "scope": base, "display": "standalone",
            "background_color": "#1e1e2e", "theme_color": "#1e1e2e", "icons": iconos,
        }, media_type="application/manifest+json")

    @app.get("/pestana/{nombre}/icono.png")
    def icono_de_pestana(nombre: str):
        return FileResponse(_icono_de(nombre) or CARPETA / "app" / "icono-512.png", media_type="image/png")

    def _de_la_app(ruta: str, tipo: str):
        return lambda: FileResponse(CARPETA / "app" / ruta.lstrip("/"), media_type=tipo)

    for ruta, tipo in APP.items():
        app.add_api_route(ruta, _de_la_app(ruta, tipo), methods=["GET"], include_in_schema=False)

    def de_la_pagina(ws: WebSocket) -> bool:
        """Si un WebSocket lo abrió la página: con la llave, y desde este origen. Un WebSocket escribe en un hilo, así que
        el `Origin` es obligatorio (un navegador siempre lo manda)."""
        origen = ws.headers.get("origin", "")
        return ((puerta or secrets.compare_digest(ws.cookies.get(COOKIE, ""), clave)) and bool(origen)
                and urlsplit(origen).netloc == ws.headers.get("host", ""))

    @app.websocket("/pty")
    async def terminal(ws: WebSocket, hilo: str = "", cols: int = 100, rows: int = 30, maquina: str = ""):
        # el middleware de arriba no ve los WebSocket: la llave y el origen se miran aquí. Otra máquina de la persona (su
        # página, reenviando) entra con el token del bus, que un navegador no puede poner en un WebSocket
        navegador = de_la_pagina(ws)
        otra_maquina = bool(token) and secrets.compare_digest(ws.headers.get("authorization", ""), f"Bearer {token}")
        if not (navegador or otra_maquina) or not hilo:
            await ws.close(code=1008)
            return
        from telar import terminal as mod_terminal

        aqui = ""
        if maquina and config is not None:
            from telar import bus as mod_bus

            aqui = mod_bus.maquina(config)
        if maquina and maquina != aqui:
            # solo desde el navegador: una máquina no le reenvía a una tercera
            if not navegador:
                await ws.close(code=1008)
                return
            from telar import espejo

            await ws.accept()
            web = espejo.web_de(config, maquina) if config is not None else ""
            if not web and config is not None:
                # fuera de línea (telar.alcance): no es su servicio, es que no está; lo que sí se puede, dicho
                from telar import alcance

                a = alcance.de(config, maquina)
                if a.fuera:
                    with contextlib.suppress(RuntimeError):
                        await ws.close(code=mod_terminal.NO_SE_PUDO, reason=mod_terminal.motivo(
                            f"{a.frase()}: su terminal vuelve con ella; despertarlo o escribirle queda en cola"))
                    return
            await mod_terminal.reenviar(ws, web, hilo, maquina, cols, rows, token)
            return
        await ws.accept()
        # tenerlo en la página es verlo: lo que terminó deja de estar «sin ver», al abrirlo y al dejarlo (lo que
        # termine mientras se mira, también)
        await _anotar_visto(config, hilo)
        try:
            await mod_terminal.puente(ws, hilo, cols, rows)
        finally:
            await _anotar_visto(config, hilo)

    @app.get("/eventos")
    def eventos():
        """Avisos a la página de que algo cambió en telar (`_eventos`); sin configuración, nada que mirar."""
        if config is None:
            return PlainTextResponse("telar: sin configuración no hay qué avisar", status_code=404)
        return StreamingResponse(_eventos(config), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})

    @app.websocket("/eventos")
    async def eventos_ws(ws: WebSocket):
        """Los mismos avisos, por un WebSocket (`_eventos_ws`): lo que usa la página."""
        if config is None or not de_la_pagina(ws):
            await ws.close(code=1008)
            return
        await ws.accept()
        await _eventos_ws(ws, config)

    if dev:
        @app.get("/dev/cambios")
        def cambios():
            return StreamingResponse(_cambios(), media_type="text/event-stream")

    app.mount("/estatico", StaticFiles(directory=CARPETA), name="estatico")
    app.mount("/api", api_app)
    return app
