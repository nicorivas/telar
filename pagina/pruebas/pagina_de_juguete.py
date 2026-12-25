#!/usr/bin/env python3
"""Una página de telar con datos de juguete, en 127.0.0.1 y un puerto propio, para probar la página en un navegador de
verdad (pruebas/editar.mjs). Aísla todo como las pruebas de Python (pruebas/comun.py, `aislar_sesion`): el hogar, la
configuración, el estado y el servidor de tmux van a una carpeta temporal, que se borra al salir; la raíz es una carpeta
vacía de esa sesión, donde la prueba deja sus archivos. Nada de la persona: ni sus archivos, ni su página, ni su tmux.

    python3 pagina/pruebas/pagina_de_juguete.py [--puerto N]

Con PRUEBAS_TELAR_SESION apuntando a una carpeta `telar-pruebas-…` que existe (pruebas/comun.py), usa esa y no la borra: así
la prueba la reinicia sin perder nada (pruebas/eventos.mjs).

Imprime una línea JSON (`raiz`, `estado`, `puerto`, `llave`) y sirve hasta que lo terminen (SIGTERM o ⌃C).
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "pruebas"))
sys.path.insert(0, str(REPO / "src"))

from comun import aislar_sesion  # noqa: E402  (antes que nada de telar: que no alcance a leer lo de la persona)

LLAVE = "llave-de-juguete"


def puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    a.add_argument("--puerto", type=int, default=0)
    o = a.parse_args()
    sesion = aislar_sesion()
    raiz = sesion / "raiz"
    raiz.mkdir(exist_ok=True)
    config = sesion / "config.toml"
    config.write_text(f'raiz = "{raiz}"\n', encoding="utf-8")
    os.environ["TELAR_CONFIG"] = str(config)
    import uvicorn

    from telar import api, api_web
    from telar import config as mod_config

    cfg = mod_config.cargar()
    puerto = o.puerto or puerto_libre()
    print(json.dumps({"raiz": str(raiz), "estado": str(cfg.estado), "puerto": puerto, "llave": LLAVE}), flush=True)
    # uvicorn atiende SIGTERM y ⌃C y vuelve de `run`: así corre el atexit que borra la sesión
    uvicorn.run(api_web.crear(api.app, clave=LLAVE, config=cfg), host="127.0.0.1", port=puerto, log_level="warning")
    return 0


if __name__ == "__main__":
    sys.exit(main())
