"""Medir cuánto espera una consulta chica a otra máquina por el bus, y cuánto pesa lo que sube cada máquina al espejo.

Lo que se mide es lo que ve la página: `GET /modulos/<modulo>/<verbo>?maquina=<otra>` contra el `telar serve` de esta
máquina (por su socket), que la manda por el bus al nodo de la otra. A la vez, por una conexión propia y quieta al
bus, cuenta cada put del almacén del espejo (su clave y su tamaño): lo que tapaba la conexión del nodo el 14-dic-2026
(80 KB cada pocos segundos, y la misma consulta con p99 de 40 s). Solo lee: la consulta debe ser una que solo lee.

    PYTHONPATH=src python3 scripts/medir_bus.py --maquina servidor --modulo whatsapp --verbo estado [--veces 150]

Imprime una línea por consulta (hora, código, segundos) y, al final, p50, p90, p99 y máximo, cuántas pasaron de 10 s,
y los puts del espejo por clave (cuántos, el tamaño de cada uno y el total). `--registro <archivo>` deja todo eso
también en un archivo. Corre con el Python de telar, desde la raíz del repositorio.
"""

from __future__ import annotations

import argparse
import asyncio
import http.client
import json
import socket
import statistics
import sys
import threading
import time
import urllib.parse
from pathlib import Path


class _Unix(http.client.HTTPConnection):
    def __init__(self, ruta: Path, timeout: float):
        super().__init__("telar", timeout=timeout)
        self.ruta = ruta

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(str(self.ruta))


def consultar(ruta: Path, camino: str, tope: float) -> tuple[str, float]:
    antes = time.monotonic()
    try:
        c = _Unix(ruta, tope)
        c.request("GET", camino)
        r = c.getresponse()
        r.read()
        codigo = str(r.status)
    except Exception as e:  # noqa: BLE001 - lo que falle es parte de lo medido
        codigo = type(e).__name__
    return codigo, time.monotonic() - antes


def percentil(datos: list[float], p: float) -> float:
    datos = sorted(datos)
    if not datos:
        return float("nan")
    k = (len(datos) - 1) * p
    i = int(k)
    return datos[i] if i + 1 >= len(datos) else datos[i] + (datos[i + 1] - datos[i]) * (k - i)


def espiar_espejo(config, puts: list, fin: threading.Event) -> None:
    """Cada put del almacén del espejo, por una conexión propia: (hora, clave, bytes)."""
    from telar import bus as mod_bus

    async def correr():
        nc = await mod_bus.conectar(config)
        try:
            async def cb(m):
                puts.append((time.strftime("%H:%M:%S"), m.subject.removeprefix(f"$KV.{mod_bus.ESPEJO}."), len(m.data)))

            await nc.subscribe(f"$KV.{mod_bus.ESPEJO}.>", cb=cb)
            while not fin.is_set():
                await asyncio.sleep(0.5)
        finally:
            await nc.close()

    try:
        asyncio.run(correr())
    except Exception as e:  # noqa: BLE001 - sin el espejo, se mide lo demás
        print(f"(no pude mirar el espejo: {type(e).__name__}: {e})", file=sys.stderr)


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    a.add_argument("--maquina", required=True, help="la otra máquina, como la nombra el bus")
    a.add_argument("--modulo", required=True)
    a.add_argument("--verbo", required=True, help="una consulta que solo lee (estado, por ejemplo)")
    a.add_argument("--veces", type=int, default=150)
    a.add_argument("--cada", type=float, default=3.0, help="segundos entre una consulta y la siguiente")
    a.add_argument("--tope", type=float, default=60.0, help="lo más que se espera una consulta")
    a.add_argument("--socket", type=Path, default=None, help="el de `telar serve` (de fábrica, el de siempre)")
    a.add_argument("--sin-espejo", action="store_true", help="no contar los puts del espejo")
    a.add_argument("--registro", type=Path, default=None)
    o = a.parse_args()

    from telar import config as mod_config

    config = mod_config.cargar()
    ruta = o.socket or mod_config.socket_serve()
    camino = f"/modulos/{urllib.parse.quote(o.modulo)}/{urllib.parse.quote(o.verbo)}?" + urllib.parse.urlencode(
        {"maquina": o.maquina})
    lineas: list[str] = []

    def decir(texto: str) -> None:
        print(texto, flush=True)
        lineas.append(texto)

    puts: list = []
    fin = threading.Event()
    espia = None
    if not o.sin_espejo:
        espia = threading.Thread(target=espiar_espejo, args=(config, puts, fin), daemon=True)
        espia.start()

    tiempos, malas = [], 0
    try:
        for _ in range(o.veces):
            codigo, duro = consultar(ruta, camino, o.tope)
            tiempos.append(duro)
            malas += codigo != "200"
            decir(f"{time.strftime('%H:%M:%S')} {codigo} {duro:.3f}")
            time.sleep(max(0.0, o.cada - duro))
    except KeyboardInterrupt:
        decir("(cortada a mano)")
    fin.set()
    if espia is not None:
        espia.join(5)

    if tiempos:
        decir(f"\n{o.modulo} {o.verbo} en {o.maquina}, {len(tiempos)} consultas ({malas} sin 200): "
              f"p50 {percentil(tiempos, .5):.2f} s, p90 {percentil(tiempos, .9):.2f} s, "
              f"p99 {percentil(tiempos, .99):.2f} s, máx. {max(tiempos):.2f} s; "
              f"{sum(t > 10 for t in tiempos)} pasaron de 10 s; media {statistics.mean(tiempos):.2f} s")
    por_clave: dict[str, list[int]] = {}
    for _, clave, n in puts:
        por_clave.setdefault(clave, []).append(n)
    for clave, tam in sorted(por_clave.items()):
        decir(f"espejo {clave}: {len(tam)} puts, mediana {statistics.median(tam) / 1024:.1f} KB, "
              f"máx. {max(tam) / 1024:.1f} KB, {sum(tam) / 1024:.0f} KB en total")
    if not o.sin_espejo and not puts:
        decir("espejo: ningún put mientras se midió")
    if o.registro:
        o.registro.write_text("\n".join(lineas) + "\n" + json.dumps({"puts": puts}) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
