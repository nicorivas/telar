"""La terminal de un hilo en el navegador: `telar mirar <hilo>` en un PTY de esta máquina, conectado a la
página por un WebSocket (`/pty` de `telar.api_web`; en la página, xterm.js).

Mirar arma una sesión propia sobre la ventana del hilo: escribir aquí es escribir en el hilo, pero
no mueve lo que ven los demás. Al cerrarse la página se cierra el PTY, `mirar` termina y tmux borra la
vista (destroy-unattached).

Un hilo de otra máquina se reenvía (`reenviar`): la página de aquí se une a la de allá, que corre su
`telar mirar`. El protocolo es el que usaba el panel en Node: del servidor salen los bytes de la terminal
como texto; de la página llega JSON, `{"d": "…"}` para teclear y `{"r": [columnas, filas]}` para cambiar el
tamaño.

El tamaño nuevo se le pone al PTY (TIOCSWINSZ), y el núcleo se lo avisa con SIGWINCH al grupo de primer plano de la
terminal de control: el cliente de tmux lo lee entonces y la ventana del hilo cambia. Por eso el hijo toma el PTY como
su terminal de control (`con_terminal`) antes de ser `mirar`: con `start_new_session` solo, abre una sesión sin
terminal (el PTY le llega heredado, y heredarlo no lo hace la suya), y el aviso no le llegaba a nadie. La ventana
quedaba del tamaño con que se abrió, y arrastrar el borde de la terminal o achicar la ventana del navegador no le
cambiaba nada a tmux hasta reconectar.
"""

from __future__ import annotations

import asyncio
import contextlib
import fcntl
import json
import os
import secrets
import signal
import struct
import sys
import termios

#: cuánto se espera el resto de un cuadro de tmux antes de mandarlo (ver `puente`)
JUNTAR = 0.008

#: los límites del tamaño que se acepta de la página
COLUMNAS = (20, 400)
FILAS = (5, 200)

#: el código con que se cierra la terminal cuando no se pudo abrir (`mirar` terminó solo, con error: el hilo no
#: existe aquí, no tiene ventana…): la página no reconecta, y muestra el motivo, que va en el cierre
NO_SE_PUDO = 4001


def motivo(texto: str) -> str:
    """Lo que dijo `mirar` al fallar, en una línea que quepa en el cierre de un WebSocket (123 bytes): la última
    línea con algo, sin colores ni el «telar: » del comienzo. Si no cabe, termina en «…», y la página la completa con lo que
    salió por la terminal (`motivoDelCierre`, pagina/src/componentes/estado-terminal.ts)."""
    import re

    limpio = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", texto).replace("\r", "")
    linea = next((x.strip() for x in reversed(limpio.split("\n")) if x.strip()), "no se pudo abrir")
    linea = linea.removeprefix("telar: ")
    while len(linea.encode("utf-8")) > 120:
        linea = linea[:-2] + "…"
    return linea


#: cuánto se guarda de lo último que salió, para decir por qué no se pudo: que quepa entera la falla más larga
COLA = 2000


class SinTerminal(Exception):
    """No se pudo abrir el PTY para `telar mirar`; dice por qué."""


def _medida(valor, limites: tuple[int, int], defecto: int) -> int:
    try:
        n = int(valor)
    except (TypeError, ValueError):
        return defecto
    return max(limites[0], min(limites[1], n))


def _tamano(fd: int, columnas: int, filas: int) -> None:
    with contextlib.suppress(OSError):
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", filas, columnas, 0, 0))


#: lo que corre el hijo antes de la orden: el PTY (su entrada) pasa a ser su terminal de control, y él es la orden
_TOMAR_TERMINAL = ("import fcntl, os, sys, termios; fcntl.ioctl(0, termios.TIOCSCTTY, 0); "
                   "os.execvp(sys.argv[1], sys.argv[1:])")


def con_terminal(orden: list[str]) -> list[str]:
    """`orden`, que al correr con el PTY de entrada y en una sesión nueva (`start_new_session`) lo toma como su terminal
    de control: los cambios de tamaño le llegan (SIGWINCH). Sin preexec_fn, que no es seguro con hilos."""
    return [sys.executable, "-c", _TOMAR_TERMINAL, *orden]


def _entorno() -> dict[str, str]:
    from telar.mux import tmux

    env = tmux.entorno_para_abrir()
    env["TERM"] = "xterm-256color"
    env.setdefault("LANG", os.environ.get("LANG") or "es_CL.UTF-8")
    return env


async def abrir(hilo: str, columnas: int, filas: int):
    """`telar mirar` en un PTY nuevo, del tamaño pedido: (proceso, fd del lado de telar). Sin
    PTY, `SinTerminal`."""
    try:
        # os y no pty: el de pty se queda con el error y dice siempre «out of pty devices»
        principal, secundario = os.openpty()
    except OSError as e:
        from telar import pseudoterminales

        raise SinTerminal(await asyncio.to_thread(pseudoterminales.falla, e)
                          or f"no pude abrir una terminal en esta máquina: {e.strerror}") from e
    _tamano(principal, columnas, filas)
    vista = f"ver-web-{secrets.token_hex(3)}"
    try:
        proceso = await asyncio.create_subprocess_exec(
            # --enlaces: xterm.js entiende los hipervínculos (OSC 8) y la página los abre (web/rutas-agente.ts)
            *con_terminal([sys.executable, "-m", "telar", "mirar", hilo, "--vista", vista, "--enlaces"]),
            stdin=secundario, stdout=secundario, stderr=secundario,
            start_new_session=True, cwd=os.path.expanduser("~"), env=_entorno())
    except BaseException:
        os.close(principal)
        raise
    finally:
        os.close(secundario)
    os.set_blocking(principal, False)
    return proceso, principal


def _terminar(proceso) -> None:
    """Cierra la terminal entera (mirar y lo que haya abierto): su grupo de procesos, como al colgar."""
    if proceso.returncode is not None:
        return
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(proceso.pid, signal.SIGHUP)


async def puente(ws, hilo: str, columnas, filas) -> None:
    """Une el WebSocket (ya aceptado) con `telar mirar <hilo>` hasta que uno de los dos se cierre."""
    from starlette.websockets import WebSocketDisconnect

    try:
        proceso, fd = await abrir(hilo, _medida(columnas, COLUMNAS, 100), _medida(filas, FILAS, 30))
    except SinTerminal as e:
        # como lo diría `mirar`: entero en la terminal y su comienzo en el cierre (la página arma con los dos el motivo)
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            await ws.send_text(f"telar: {e}\r\n")
            await ws.close(code=NO_SE_PUDO, reason=motivo(str(e)))
        return
    bucle = asyncio.get_running_loop()
    salida: asyncio.Queue[bytes | None] = asyncio.Queue()

    def legible() -> None:
        try:
            datos = os.read(fd, 65536)
        except BlockingIOError:
            return
        except OSError:
            datos = b""  # EIO: el proceso cerró la terminal
        if not datos:
            bucle.remove_reader(fd)
            salida.put_nowait(None)
            return
        salida.put_nowait(datos)

    bucle.add_reader(fd, legible)
    # lo último que salió (para decir por qué, si `mirar` termina solo) y si terminó solo
    visto = {"cola": "", "solo": False}

    async def hacia_la_pagina() -> None:
        # un decodificador incremental: una letra de varios bytes puede venir partida entre dos lecturas
        import codecs

        texto = codecs.getincrementaldecoder("utf-8")("replace")
        fin = False
        while not fin and (datos := await salida.get()) is not None:
            # un cuadro de tmux sale en varias lecturas: se juntan las que llegan en JUNTAR segundos, para que
            # el navegador lo dibuje entero (si dibuja entre dos pedazos, el cursor, que el cuadro esconde al
            # empezar y muestra al terminar, parpadea)
            partes, limite = [datos], bucle.time() + JUNTAR
            while (falta := limite - bucle.time()) > 0:
                try:
                    siguiente = await asyncio.wait_for(salida.get(), falta)
                except asyncio.TimeoutError:
                    break
                if siguiente is None:
                    fin = True
                    break
                partes.append(siguiente)
            trozo = texto.decode(b"".join(partes))
            visto["cola"] = (visto["cola"] + trozo)[-COLA:]
            await ws.send_text(trozo)
        visto["solo"] = True

    async def desde_la_pagina() -> None:
        with contextlib.suppress(WebSocketDisconnect):
            while True:
                try:
                    m = json.loads(await ws.receive_text())
                except ValueError:
                    continue
                if not isinstance(m, dict):
                    continue
                if isinstance(m.get("d"), str):
                    datos = m["d"].encode("utf-8")
                    while datos:
                        try:
                            datos = datos[os.write(fd, datos):]
                        except BlockingIOError:
                            await asyncio.sleep(0.01)
                        except OSError:
                            return
                r = m.get("r")
                if isinstance(r, list) and len(r) == 2:
                    _tamano(fd, _medida(r[0], COLUMNAS, 100), _medida(r[1], FILAS, 30))

    tareas = [asyncio.create_task(hacia_la_pagina()), asyncio.create_task(desde_la_pagina())]
    try:
        await asyncio.wait(tareas, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for t in tareas:
            t.cancel()
        with contextlib.suppress(ValueError, OSError):
            bucle.remove_reader(fd)
        _terminar(proceso)
        with contextlib.suppress(OSError):
            os.close(fd)
        with contextlib.suppress(asyncio.TimeoutError, ProcessLookupError):
            await asyncio.wait_for(proceso.wait(), 5)
        if proceso.returncode is None:
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.killpg(proceso.pid, signal.SIGKILL)
        # `mirar` terminó solo y con error: no es un corte, no tiene sentido reconectar
        fallo = visto["solo"] and proceso.returncode not in (0, None)
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            if fallo:
                await ws.close(code=NO_SE_PUDO, reason=motivo(visto["cola"]))
            else:
                await ws.close()


async def reenviar(ws, web: str, hilo: str, maquina: str, columnas, filas, token: str) -> None:
    """La terminal de un hilo de otra máquina: este WebSocket (ya aceptado) se une al `/pty` de la página de
    esa máquina (`web`, de su foto del bus), que entra con el token del bus. Los mensajes pasan tal cual,
    en los dos sentidos, hasta que uno de los dos se cierre."""
    from urllib.parse import urlencode

    from starlette.websockets import WebSocketDisconnect

    async def decir(texto: str) -> None:
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            await ws.close(code=NO_SE_PUDO, reason=motivo(texto))

    if not web:
        # sin página que ofrezca: su telar no corre allá (su servicio cayó), o corre sin página. Abrirlo como
        # conversación no lo arregla; lo que lo arregla es su servicio
        await decir(f"«{maquina}» no da su página: su telar serve no está corriendo allá, o corre sin --web. Revisa su"
                    " servicio (systemctl --user status telar-serve); mientras, la conversación se lee igual")
        return
    if not token:
        await decir("sin el token del bus no puedo pedirle la terminal a otra máquina")
        return
    try:
        import websockets
    except ImportError:
        await decir("falta websockets (el extra serve de telar)")
        return
    consulta = urlencode({"hilo": hilo, "cols": _medida(columnas, COLUMNAS, 100), "rows": _medida(filas, FILAS, 30)})
    destino = f"{web.replace('http', 'ws', 1)}/pty?{consulta}"
    try:
        alla = await websockets.connect(destino, additional_headers={"Authorization": f"Bearer {token}"},
                                        open_timeout=10, max_size=None)
    except Exception as e:  # noqa: BLE001 - se le dice a quien mira
        await decir(f"no pude abrir la terminal en {maquina}: {type(e).__name__}")
        return

    async def hacia_alla() -> None:
        with contextlib.suppress(WebSocketDisconnect):
            while True:
                await alla.send(await ws.receive_text())

    async def desde_alla() -> None:
        async for m in alla:
            await ws.send_text(m if isinstance(m, str) else m.decode("utf-8", "replace"))

    tareas = [asyncio.create_task(hacia_alla()), asyncio.create_task(desde_alla())]
    try:
        await asyncio.wait(tareas, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for t in tareas:
            t.cancel()
        with contextlib.suppress(Exception):
            await alla.close()
        # lo que no se pudo abrir allá se dice igual aquí: su código y su motivo pasan tal cual
        codigo = getattr(alla, "close_code", None)
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            if codigo == NO_SE_PUDO:
                await ws.close(code=codigo, reason=getattr(alla, "close_reason", "") or "")
            else:
                await ws.close()
